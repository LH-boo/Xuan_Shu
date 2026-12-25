import type { Agent, ChatMessage, Conversation, McpCallLog, McpServer, MemoryEntry, Provider, Skill, Task } from '@/types'
import type { StreamCallbacks, StreamChatBody } from './chat'
import { handover, transitExample } from '@/examples'

const now = () => new Date().toISOString()
const dates = { created_at: now(), updated_at: now() }
let sequence = 100
const nextId = () => ++sequence
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export const guest = { ...dates, id: 1, username: '访客', email: 'guest@example.invalid', role: '访客', status: 1 }
const model = { id: 1, provider_id: 1, model_name: 'qwen3-8b', display_name: 'Qwen3-8B', model_type: 'chat', context_length: 32768, default_temperature: 0.7, enabled: true }
const providers: Provider[] = [{ ...dates, id: 1, name: '示例网关', base_url: 'https://example.invalid/v1', protocol: 'openai', api_key_masked: '••••demo', enabled: true,
  models: [model, { ...model, id: 2, model_name: 'deepseek-chat', display_name: 'DeepSeek Chat' }] }]
const agents: Agent[] = [
  { ...dates, id: 1, name: '库存助手', description: '按商品编码查询余量并给出补货建议。', system_prompt: '先核对商品编码，再查询库存。', enabled: true, model_id: 1, skill_ids: [1], tool_ids: [1] },
  { ...dates, id: 2, name: '交接记录员', description: '查询在途订单，结合交接偏好整理待办。', system_prompt: '查询在途订单，并列出下一班需跟进的事项。', enabled: true, model_id: 2, skill_ids: [2], tool_ids: [2] },
]
const skills: Skill[] = [
  { ...dates, id: 1, name: '库存分析', description: '比较余量与补货线', content: '建议补货量为补货线减去可用库存，最小为零。', enabled: true },
  { ...dates, id: 2, name: '交接摘要', description: '提取待办事项', content: '优先列出库存异常，标明数量和跟进动作。', enabled: true },
]
const memory: MemoryEntry[] = [{ ...dates, id: 1, title: '华东仓补货规则', content: 'HX-1001 的补货线为 10 件。采购前先核对在途订单。', tags: ['库存', '华东仓'] }]
memory.push({ ...dates, id: 2, ...handover })
const tool = { id: 1, name: 'get_stock', description: '查询库存，示例编码 HX-1001 或 HX-2002', enabled: true, input_schema: { type: 'object', properties: { sku: { type: 'string' } } } }
const transit = {
  id: 2, name: 'get_in_transit', enabled: true,
  description: '查询在途订单 · HX-1001 有待收货订单，HX-2002 暂无在途订单',
  input_schema: { ...tool.input_schema, required: ['sku'] },
}
const servers: McpServer[] = [{ ...dates, id: 1, name: '华东仓库存服务', transport: 'http', url: 'https://example.invalid/mcp', command: '', args: [], enabled: true, status: 'connected', last_error: '', tools: [tool] }]
servers.push({
  ...dates, ...transitExample, args: transitExample.args.split(' '), id: 2,
  transport: 'stdio', url: '', enabled: true, status: 'connected', last_error: '', tools: [transit],
})
const logs: McpCallLog[] = []
function inTransit(server_id: number, args: Record<string, unknown>) {
  const sku = typeof args.sku === 'string' ? args.sku.trim().toUpperCase() : ''
  const error = ['HX-1001', 'HX-2002'].includes(sku) ? '' : '请输入 HX-1001 或 HX-2002'
  logs.unshift({ id: nextId(), server_id, tool_name: transit.name, arguments: { sku }, status: error ? 'failed' : 'success', error, duration_ms: 42, created_at: now() })
  const orders = sku === 'HX-1001' ? [{ order: 'PO-0318', quantity: 4, eta: '次日 10:00' }] : []
  return { sku, orders, error }
}
function stock(server_id: number, args: Record<string, unknown>) {
  const sku = String(args.sku ?? 'HX-1001').toUpperCase()
  const available = sku === 'HX-1001' ? 3 : sku === 'HX-2002' ? 18 : null
  const error = available === null ? '示例仓库中没有该商品' : ''
  logs.unshift({ id: nextId(), server_id, tool_name: tool.name, arguments: { sku }, status: error ? 'failed' : 'success', error, duration_ms: 42, created_at: now() })
  return { sku, available, threshold: 10, error }
}
function answer(input: string, agentId?: number | null) {
  const agent = agents.find(a => a.id === agentId)
  const lookup = (name: string) => servers.find(s => s.enabled &&
    s.tools.some(t => t.name === name && t.enabled && agent?.tool_ids.includes(t.id)))
  const server = lookup(tool.name)
  const shipping = lookup(transit.name)
  if (/在途|交接|到货/.test(input) || (!server && (shipping || agentId === 2))) {
    if (!shipping) return '请为当前 Agent 绑定并启用 get_in_transit，或选择交接记录员。'
    const { sku, orders, error } = inTransit(shipping.id, { sku: input.match(/HX-\d+/i)?.[0] })
    if (error) return error
    const order = orders[0]
    const status = order ? `订单 ${order.order} 共 ${order.quantity} 件，预计${order.eta} 到货。` : '暂无在途订单。'
    const note = memory.find(m => m.tags.includes('交接'))
    return `${sku} · ${status}` + (note ? `\n记忆「${note.title}」：${note.content}` : '')
  }
  if (!server) return '这是模拟对话。选择绑定了 get_stock 的库存助手，输入 HX-1001 或 HX-2002 即可查询。'
  const { sku, available, error } = stock(server.id, { sku: input.match(/HX-\d+/i)?.[0] })
  if (available === null) return error
  return sku + ' 可用库存 ' + available + ' 件，补货线 10 件。' + (available < 10 ? '建议补充 ' + (10 - available) + ' 件。' : '无需补货。')
}
const question = '查询 HX-1001 的可用库存，建议补货多少？'
const reply = answer(question, 1)
const usage = { prompt_tokens: 128, completion_tokens: 36, total_tokens: 164 }
const conversations: Conversation[] = [{ ...dates, id: 1, title: '华东仓补货建议', model_id: 1, agent_id: 1 }]
const history = new Map<number, ChatMessage[]>([[1, [
  { ...dates, id: 1, role: 'user', content: question },
  { ...dates, id: 2, role: 'assistant', content: reply, token_usage: usage },
]]])
const tasks: Task[] = [{ ...dates, id: 1, title: '华东仓库存巡检', input: question, agent_id: 1, status: 'completed', result: reply, error: '', started_at: dates.created_at, finished_at: dates.created_at }]
const files = new Map([
  ['README.md', '# 华东仓巡检\n\n打开 data/stock.csv 查看库存快照。\n运行 python check.py 查看建议补货量。'],
  ['data/stock.csv', 'sku,available,threshold\nHX-1001,3,10\nHX-2002,18,10'],
  ['check.py', 'import csv\n\nwith open("data/stock.csv") as source:\n    for row in csv.DictReader(source):\n        print(row["sku"], max(0, int(row["threshold"]) - int(row["available"])))'],
])
function workspace(path: string, file: boolean) {
  const size = (content: string) => new TextEncoder().encode(content).length
  if (file) {
    const content = files.get(path)
    if (!content) throw new Error('找不到示例文件')
    return { path, content, size: size(content) }
  }
  const entries = path ? [] : [{ path: 'data', name: 'data', type: 'dir', size: 0 }]
  for (const [key, content] of files) {
    const parts = key.split('/')
    const name = parts.pop()!
    if (parts.join('/') === path) entries.push({ name, path: key, type: 'file', size: size(content) })
  }
  return { path, entries }
}
function stats() {
  const count = (status: string) => tasks.filter(t => t.status === status).length
  return {
    providers: providers.length, models: providers.flatMap(p => p.models).length,
    agents: agents.length, skills: skills.length, memories: memory.length,
    mcp_servers: servers.length, mcp_tools: servers.flatMap(s => s.tools).length,
    conversations: conversations.length, messages: [...history.values()].flat().length,
    pending_tasks: count('pending'), running_tasks: count('running'),
    completed_tasks: count('completed'), failed_tasks: count('failed'),
  }
}

export function previewRequest(path: string, init: RequestInit) {
  const { pathname, searchParams } = new URL(path, 'https://example.invalid')
  const method = init.method ?? 'GET'
  const body = JSON.parse(String(init.body ?? '{}'))
  const models = providers.flatMap(p => p.models)
  switch (pathname) {
    case '/chat/conversations': {
      const term = (searchParams.get('keyword') ?? '').trim().toLowerCase()
      const offset = Number(searchParams.get('offset') ?? 0)
      return conversations.filter(c => c.title.toLowerCase().includes(term) ||
        history.get(c.id)?.some(m => m.content.toLowerCase().includes(term)))
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated_at.localeCompare(a.updated_at))
        .slice(offset, offset + 51)
    }
    case '/dashboard/stats': return stats()
    case '/users/me': return method === 'PATCH' ? Object.assign(guest, body) : guest
    case '/models/available': return models.filter(m => m.enabled)
    case '/models/test': return { ok: true, latency_ms: 42 }
    case '/mcp/logs': return logs.slice(0, 50)
    case '/workspace/tree':
    case '/workspace/file': return workspace(searchParams.get('path') ?? '', pathname.endsWith('/file'))
    case '/memory': {
      const q = searchParams.get('keyword')?.toLowerCase()
      if (q) return memory.filter(m => [m.title, m.content, ...m.tags].join(' ').toLowerCase().includes(q))
    }
  }

  const collections: Record<string, { id: number }[]> = {
    '/agents': agents, '/skills': skills, '/memory': memory, '/models': providers,
    '/mcp/servers': servers, '/chat/conversations': conversations, '/tasks': tasks,
  }
  const [, base, rawId, action] = pathname.match(/^(.*?)(?:\/(\d+)(?:\/(.*))?)?$/)!
  const rows = collections[base]
  if (!rows) throw new Error('演示中不支持此操作')
  if (!rawId && method === 'GET') return rows
  if (!rawId && method === 'POST') {
    const id = nextId()
    const row = { enabled: true, ...body, id, created_at: now(), updated_at: now() }
    if (base === '/models') {
      delete row.api_key
      row.api_key_masked = '••••demo'
      row.models = body.models.map((m: Partial<typeof model>) => ({ ...model, ...m, id: nextId(), provider_id: id }))
    }
    if (base === '/mcp/servers') Object.assign(row, { tools: [], status: 'disconnected', last_error: '' })
    if (base === '/tasks') {
      Object.assign(row, { status: 'running', title: body.title || body.input.slice(0, 28), started_at: now(), finished_at: null, error: '', result: '' })
      setTimeout(() => {
        if (tasks.includes(row)) Object.assign(row, { status: 'completed', result: answer(row.input, row.agent_id), finished_at: now() })
      }, 1500)
    }
    rows.unshift(row)
    return row
  }
  const id = Number(rawId)
  const item = rows.find(row => row.id === id)
  if (!item) throw new Error('示例记录不存在')
  if (base === '/chat/conversations' && action === 'messages') {
    const before = Number(searchParams.get('before') ?? Infinity)
    return history.get(id)?.filter(m => m.id < before).slice(-200) ?? []
  }
  if (base === '/mcp/servers' && action) {
    const server = servers.find(s => s.id === id)!
    if (action === 'sync') {
      server.status = 'connected'
      if (!server.tools.length) {
        const sample = server.transport === 'stdio' && server.args.join(' ') === transitExample.args ? transit : tool
        server.tools.push({ ...sample, id: nextId(), enabled: true })
      }
      return server
    }
    const target = server.tools.find(t => t.name === decodeURIComponent(action.split('/')[1]))
    if (!target) throw new Error('未找到工具')
    if (method === 'PATCH') return Object.assign(target, body)
    if (!target.enabled || !server.enabled) throw new Error('请先启用服务和工具')
    const result = target.name === transit.name ? inTransit(id, body.arguments) : stock(id, body.arguments)
    if (result.error) throw new Error(result.error)
    return { ok: true, duration_ms: 42, result }
  }
  if (method === 'DELETE') {
    rows.splice(rows.indexOf(item), 1)
    if (base === '/chat/conversations') history.delete(id)
    if (base === '/agents') conversations.forEach(c => { if (c.agent_id === id) c.agent_id = null })
    if (base === '/models') agents.forEach(a => { if (!providers.some(p => p.models.some(m => m.id === a.model_id))) a.model_id = null })
    for (const a of agents) {
      a.skill_ids = a.skill_ids.filter(key => skills.some(s => s.id === key))
      a.tool_ids = a.tool_ids.filter(key => servers.some(s => s.tools.some(t => t.id === key)))
    }
    return
  }
  if (method === 'PATCH') Object.assign(item, body, { updated_at: now() })
  return item
}

export async function previewChat(body: StreamChatBody, callbacks: StreamCallbacks) {
  const id = body.conversation_id ?? nextId()
  if (!history.has(id)) {
    conversations.unshift({ id, title: body.content.slice(0, 24), model_id: body.model_id ?? null, agent_id: body.agent_id ?? null, created_at: now(), updated_at: now() })
    history.set(id, [])
  }
  const messages = history.get(id)!
  callbacks.onMeta?.({ conversation_id: id })
  if (messages.length >= 6) callbacks.onCompression?.({ count: messages.length - 4, mode: 'local' })
  messages.push({ id: nextId(), role: 'user', content: body.content, created_at: now() })
  const content = answer(body.content, body.agent_id)
  for (let i = 0; i < content.length; i += 3) {
    await pause(55)
    callbacks.onDelta?.({ content: content.slice(i, i + 3) })
  }
  const message_id = nextId()
  messages.push({ id: message_id, role: 'assistant', content, created_at: now(), token_usage: usage })
  callbacks.onUsage?.(usage)
  callbacks.onDone?.({ message_id })
}

export async function replayTask(id: number, emit: (type: string, data: Record<string, unknown>) => void, signal: AbortSignal) {
  const task = tasks.find(t => t.id === id)
  if (!task) return
  emit('status', { message: '已接收任务', created_at: task.created_at })
  emit('status', { message: '正在执行 · ' + task.input, created_at: task.started_at })
  while (task.status === 'running' && !signal.aborted && tasks.includes(task)) await pause(150)
  if (signal.aborted || !tasks.includes(task)) return
  emit('answer', { message: task.result, created_at: task.finished_at })
  emit('done', { ...task })
}
