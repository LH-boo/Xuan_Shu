import { useCallback, useEffect, useState } from 'react'
import { Loader2, Pencil, Play, Plug, Plus, RefreshCw, Trash2 } from 'lucide-react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import type { McpCallLog, McpCallResult, McpServer, McpTool } from '@/types'
import { formatOrders, SaveMemory } from '@/components/LocalContext'
import { transitExample } from '@/examples'

interface ServerFormValues {
  id: number | null
  name: string
  transport: 'http' | 'stdio'
  url: string
  command: string
  args: string
  enabled: boolean
}

const emptyForm: ServerFormValues = {
  id: null,
  name: '',
  transport: 'http',
  url: '',
  command: '',
  args: '',
  enabled: true,
}

const STATUS_META: Record<string, { label: string; tone: 'jade' | 'gold' | 'vermilion' | 'neutral' }> = {
  connected: { label: '已连接', tone: 'jade' },
  error: { label: '连接异常', tone: 'vermilion' },
}

function formatTime(value?: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: '未同步', tone: 'neutral' as const }
}

export default function McpPage() {
  const [servers, setServers] = useState<McpServer[]>([])
  const [logs, setLogs] = useState<McpCallLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<ServerFormValues>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

  const [callTarget, setCallTarget] = useState<{ serverId: number; tool: McpTool } | null>(null)
  const [callArgs, setCallArgs] = useState('{}')
  const [callResult, setCallResult] = useState<{ ok: boolean; text: string; orders?: string } | null>(null)
  const [calling, setCalling] = useState(false)
  const [connecting, setConnecting] = useState(false)

  async function connectLocal() {
    setConnecting(true)
    setError(null)
    setNotice(null)
    try {
      let server = servers.find(s => s.transport === 'stdio' && s.command === transitExample.command &&
        s.args.join(' ') === transitExample.args)
      if (!server) {
        server = await api.post<McpServer>('/mcp/servers', {
          ...transitExample, transport: 'stdio', args: transitExample.args.split(' '), enabled: true,
        })
      }
      if (!server.enabled) await api.patch(`/mcp/servers/${server.id}`, { enabled: true })
      const synced = await api.post<McpServer>(`/mcp/servers/${server.id}/sync`)
      const tool = synced.tools.find(t => t.name === 'get_in_transit')
      if (!tool) throw new Error('服务未返回 get_in_transit，请检查本地脚本。')
      await load()
      if (!tool.enabled) {
        setNotice('本地服务已连接。请先启用 get_in_transit 工具。')
        return
      }
      openCall(synced, tool)
      setNotice('已连接本地服务。下方已填入 HX-1001，点击「执行」查询本地订单。')
    } catch (err) {
      await load()
      setError((err as Error).message)
    } finally {
      setConnecting(false)
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [serverList, logList] = await Promise.all([
        api.get<McpServer[]>('/mcp/servers'),
        api.get<McpCallLog[]>('/mcp/logs?limit=50').catch(() => []),
      ])
      setServers(serverList)
      setLogs(logList)
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function openCreate() {
    setForm(emptyForm)
    setShowForm(true)
    setNotice(null)
  }

  function openEdit(server: McpServer) {
    setForm({
      id: server.id,
      name: server.name,
      transport: server.transport === 'stdio' ? 'stdio' : 'http',
      url: server.url,
      command: server.command,
      args: server.args.join(' '),
      enabled: server.enabled,
    })
    setShowForm(true)
    setNotice(null)
  }

  async function saveServer() {
    if (!form.name.trim()) {
      setError('请填写 Server 名称')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const body = {
        name: form.name.trim(),
        transport: form.transport,
        url: form.url.trim(),
        command: form.command.trim(),
        args: form.args.split(/\s+/).filter(Boolean),
        enabled: form.enabled,
      }
      if (form.id === null) {
        await api.post<McpServer>('/mcp/servers', body)
        setNotice('Server 已创建，点击「同步工具」拉取工具清单。')
      } else {
        await api.patch<McpServer>(`/mcp/servers/${form.id}`, body)
        setNotice('Server 配置已更新。')
      }
      setForm(emptyForm)
      setShowForm(false)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleServer(server: McpServer) {
    setBusyId(server.id)
    setError(null)
    try {
      const updated = await api.patch<McpServer>(`/mcp/servers/${server.id}`, {
        enabled: !server.enabled,
      })
      setServers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function syncServer(server: McpServer) {
    setBusyId(server.id)
    setError(null)
    setNotice(null)
    try {
      const updated = await api.post<McpServer>(`/mcp/servers/${server.id}/sync`)
      setServers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      setNotice(`已同步「${updated.name}」的 ${updated.tools.length} 个工具。`)
    } catch (err) {
      const message = (err as Error).message
      await load()
      setError(message)
    } finally {
      setBusyId(null)
    }
  }

  async function removeServer(server: McpServer) {
    if (!window.confirm(`确认删除 MCP Server「${server.name}」？工具与调用日志将一并移除。`)) return
    setBusyId(server.id)
    setError(null)
    try {
      await api.delete<void>(`/mcp/servers/${server.id}`)
      setServers((prev) => prev.filter((item) => item.id !== server.id))
      if (callTarget?.serverId === server.id) setCallTarget(null)
      void load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function toggleTool(server: McpServer, tool: McpTool) {
    setBusyId(server.id)
    setError(null)
    try {
      const updated = await api.patch<McpTool>(
        `/mcp/servers/${server.id}/tools/${encodeURIComponent(tool.name)}`,
        { enabled: !tool.enabled },
      )
      setServers((prev) =>
        prev.map((item) =>
          item.id === server.id
            ? { ...item, tools: item.tools.map((t) => (t.id === updated.id ? updated : t)) }
            : item,
        ),
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  function openCall(server: McpServer, tool: McpTool) {
    setCallTarget({ serverId: server.id, tool })
    setCallArgs(tool.name === 'get_in_transit' ? JSON.stringify({ sku: 'HX-1001' }, null, 2) : '{}')
    setCallResult(null)
    setError(null)
  }

  async function runCall() {
    if (!callTarget) return
    let args: Record<string, unknown>
    try {
      const parsed = JSON.parse(callArgs || '{}')
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('参数需为 JSON 对象')
      }
      args = parsed as Record<string, unknown>
    } catch (err) {
      setCallResult({ ok: false, text: `参数解析失败：${(err as Error).message}` })
      return
    }

    setCalling(true)
    setCallResult(null)
    try {
      const result = await api.post<McpCallResult>(
        `/mcp/servers/${callTarget.serverId}/tools/${encodeURIComponent(callTarget.tool.name)}/call`,
        { arguments: args },
      )
      const server = servers.find(s => s.id === callTarget.serverId)
      const isLocal = import.meta.env.MODE !== 'preview' && server?.transport === 'stdio' &&
        server.command === transitExample.command && server.args.join(' ') === transitExample.args &&
        callTarget.tool.name === 'get_in_transit'
      setCallResult({
        ok: result.ok,
        orders: isLocal ? formatOrders(result) : undefined,
        text: `${result.duration_ms} ms\n${JSON.stringify(result.result, null, 2)}`,
      })
    } catch (err) {
      setCallResult({ ok: false, text: (err as Error).message })
    } finally {
      setCalling(false)
      void load()
    }
  }

  const serverName = (id: number) => servers.find((item) => item.id === id)?.name ?? `#${id}`

  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP 工具中心"
        subtitle="连接 MCP Server、发现工具并经后端代理调用，调用记录可追溯"
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={() => void load()}>
              <RefreshCw size={15} /> 刷新
            </button>
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> 新建 Server
            </button>
          </>
        }
      />

      {import.meta.env.MODE !== 'preview' && (
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm text-parchment">本地工具 · 华东仓在途订单</h2>
            <p className="mt-2 text-xs text-slateblue">get_in_transit 按商品编码读取本机 transit_orders.csv，无需模型或 API Key。</p>
          </div>
          <button className="btn-primary" onClick={connectLocal} disabled={connecting || loading || saving || calling}>
            <Plug size={15} /> {connecting ? '正在连接…' : '连接本地工具'}
          </button>
        </section>
      )}
      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded border border-jade/30 bg-jade/10 px-3 py-2 text-xs text-jade-soft">
          {notice}
        </p>
      )}

      {showForm && (
        <div className="panel px-5 py-4">
          <p className="text-sm text-parchment">
            {form.id === null ? '新建 MCP Server' : `编辑「${form.name}」`}
          </p>
          {form.id === null && (
            <button type="button" className="btn-ghost mt-3 text-xs"
              onClick={() => setForm({ ...emptyForm, ...transitExample, transport: 'stdio' })}>
              填入示例 · 查询在途订单
            </button>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="mcp-name">
                名称
              </label>
              <input
                id="mcp-name"
                className="field"
                placeholder="例如 filesystem"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="mcp-transport">
                传输方式
              </label>
              <select
                id="mcp-transport"
                className="field"
                value={form.transport}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    transport: event.target.value as 'http' | 'stdio',
                  }))
                }
              >
                <option value="http">http</option>
                <option value="stdio">stdio</option>
              </select>
            </div>
            {form.transport === 'http' ? (
              <div className="md:col-span-2">
                <label className="label" htmlFor="mcp-url">
                  HTTP 地址
                </label>
                <input
                  id="mcp-url"
                  className="field"
                  placeholder="https://example.com/mcp"
                  value={form.url}
                  onChange={(event) => setForm((prev) => ({ ...prev, url: event.target.value }))}
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="label" htmlFor="mcp-command">
                    启动命令
                  </label>
                  <input
                    id="mcp-command"
                    className="field"
                    placeholder="例如 npx"
                    value={form.command}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, command: event.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="label" htmlFor="mcp-args">
                    命令参数（空格分隔）
                  </label>
                  <input
                    id="mcp-args"
                    className="field"
                    placeholder="例如 -y @modelcontextprotocol/server-filesystem /tmp"
                    value={form.args}
                    onChange={(event) => setForm((prev) => ({ ...prev, args: event.target.value }))}
                  />
                </div>
              </>
            )}
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setForm(emptyForm)
                setShowForm(false)
              }}
            >
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void saveServer()}
              disabled={saving}
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              {form.id === null ? '创建' : '保存'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取 MCP Server…
        </div>
      ) : servers.length === 0 ? (
        <EmptyState
          icon={<Plug size={28} strokeWidth={1.4} />}
          title="尚未连接 MCP Server"
          description="创建 Server 后同步工具清单，即可在任务与对话中按授权调用；前端不会直接连接 MCP Server。"
          action={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> 连接第一个 Server
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {servers.map((server) => {
            const meta = statusMeta(server.status)
            const busy = busyId === server.id
            return (
              <div key={server.id} className="panel">
                <div className="panel-header">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm text-parchment">{server.name}</p>
                      <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                      {!server.enabled && <StatusPill tone="neutral">已停用</StatusPill>}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slateblue/50">
                      {server.transport}
                      {server.transport === 'http'
                        ? ` · ${server.url}`
                        : ` · ${server.command} ${server.args.join(' ')}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs"
                      onClick={() => void syncServer(server)}
                      disabled={busy}
                    >
                      {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                      同步工具
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs"
                      onClick={() => openEdit(server)}
                      disabled={busy}
                    >
                      <Pencil size={13} /> 编辑
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs"
                      onClick={() => void toggleServer(server)}
                      disabled={busy}
                    >
                      {server.enabled ? '停用' : '启用'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs hover:border-vermilion/40 hover:text-vermilion"
                      onClick={() => void removeServer(server)}
                      disabled={busy}
                    >
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </div>

                <div className="px-5 py-3">
                  {server.last_error && (
                    <p className="mb-2 rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
                      {server.last_error}
                    </p>
                  )}
                  {server.tools.length === 0 ? (
                    <p className="py-2 text-xs text-slateblue/50">
                      尚未同步到工具，点击「同步工具」从 Server 拉取 tools/list。
                    </p>
                  ) : (
                    <div className="divide-y divide-subtle/50">
                      {server.tools.map((tool) => {
                        const active = callTarget?.serverId === server.id && callTarget.tool.id === tool.id
                        return (
                          <div key={tool.id} className="py-2.5">
                            <div className="flex items-start gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-2 text-xs text-parchment">
                                  <span className="font-mono">{tool.name}</span>
                                  {!tool.enabled && (
                                    <span className="text-[10px] text-slateblue/50">已停用</span>
                                  )}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-slateblue/60">
                                  {tool.description || '暂无描述'}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  className="btn-ghost px-2 py-1 text-[11px]"
                                  onClick={() => void toggleTool(server, tool)}
                                  disabled={busy}
                                >
                                  {tool.enabled ? '停用' : '启用'}
                                </button>
                                <button
                                  type="button"
                                  className="btn-ghost px-2 py-1 text-[11px]"
                                  onClick={() => openCall(server, tool)}
                                  disabled={calling || !server.enabled || !tool.enabled}
                                >
                                  <Play size={12} /> 调用
                                </button>
                              </div>
                            </div>

                            {active && (
                              <div className="mt-2 rounded border border-subtle/70 bg-ink-900/50 px-3 py-2">
                                <label className="label" htmlFor="mcp-call-args">
                                  调用参数（JSON 对象）
                                </label>
                                <textarea
                                  id="mcp-call-args"
                                  rows={3}
                                  className="field resize-none font-mono text-xs"
                                  value={callArgs}
                                  disabled={calling}
                                  onChange={(event) => { setCallArgs(event.target.value); setCallResult(null) }}
                                />
                                <div className="mt-2 flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    className="btn-ghost px-2.5 py-1.5 text-xs"
                                    onClick={() => {
                                      setCallTarget(null)
                                      setCallResult(null)
                                    }}
                                  >
                                    关闭
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-primary px-3 py-1.5 text-xs"
                                    onClick={() => void runCall()}
                                    disabled={calling}
                                  >
                                    {calling ? (
                                      <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                      <Play size={13} />
                                    )}
                                    执行
                                  </button>
                                </div>
                                {callResult?.orders && (
                                  <div className="mt-3 rounded border border-jade/30 bg-jade/5 p-3 text-sm">
                                    <p className="whitespace-pre-wrap break-words leading-6 text-parchment">{callResult.orders}</p>
                                    <SaveMemory title={callResult.orders.split('\n')[0]} content={callResult.orders} tag="订单" />
                                  </div>
                                )}
                                {callResult && (
                                  <details open={!callResult.orders}>
                                  <summary className="mt-2 cursor-pointer text-xs text-slateblue">{callResult.ok ? '调用详情' : '调用失败'}</summary>
                                  <pre
                                    className={clsx(
                                      'mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded px-2.5 py-2 font-mono text-[10px] leading-5',
                                      callResult.ok
                                        ? 'border border-jade/25 bg-jade/5 text-parchment/85'
                                        : 'border border-vermilion/30 bg-vermilion/10 text-vermilion',
                                    )}
                                  >
                                    {callResult.text}
                                  </pre>
                                  </details>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <p className="text-sm text-parchment">调用日志</p>
          <span className="font-mono text-xs text-slateblue/50">{logs.length} 条</span>
        </div>
        {logs.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-slateblue/45">暂无调用记录</p>
        ) : (
          <div className="divide-y divide-subtle/50">
            {logs.map((log) => (
              <div key={log.id} className="flex items-center gap-3 px-5 py-2 text-xs">
                <StatusPill tone={log.status === 'success' ? 'jade' : 'vermilion'}>
                  {log.status === 'success' ? '成功' : '失败'}
                </StatusPill>
                <span className="min-w-0 flex-1 truncate text-parchment/85">
                  <span className="text-slateblue/60">{serverName(log.server_id)} · </span>
                  <span className="font-mono">{log.tool_name}</span>
                  {log.error && <span className="ml-2 text-vermilion/80">{log.error}</span>}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slateblue/50">
                  {log.duration_ms} ms · {formatTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
