import { useEffect, useRef, useState } from 'react'
import { BrainCircuit, PackageSearch, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, request } from '@/api/client'
import { transitExample } from '@/examples'
import type { McpCallResult, McpServer, MemoryEntry } from '@/types'

export function SaveMemory({ title, content, tag }: { title: string; content: string; tag: string }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState('')
  if (import.meta.env.MODE === 'preview' || !content.trim()) return null
  async function save() {
    setState('saving')
    setError('')
    try {
      await api.post('/memory', { title: title.slice(0, 200), content, tags: [tag] })
      setState('saved')
    } catch (err) {
      setError((err as Error).message)
      setState('idle')
    }
  }
  return (
    <span className="mt-2 inline-flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className="text-jade-soft hover:underline" onClick={save} disabled={state !== 'idle'}>
        {state === 'saved' ? '已存入记忆' : state === 'saving' ? '保存中…' : '存为记忆'}
      </button>
      {error && <span role="alert" className="text-vermilion">{error}</span>}
    </span>
  )
}

export function MemorySuggestions({ draft, insert }: { draft: string; insert: (text: string) => void }) {
  const [entries, setEntries] = useState<MemoryEntry[]>([])
  const searching = draft.trim().length >= 2
  useEffect(() => {
    if (!searching) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      request<MemoryEntry[]>('/memory?limit=200', { signal: controller.signal })
        .then(setEntries).catch(() => { if (!controller.signal.aborted) setEntries([]) })
    }, 300)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [searching])
  if (!searching) return null
  const query = draft.split('\n\n[参考记忆')[0].toLowerCase()
  const matches = entries.filter(entry => !draft.includes(`[参考记忆 #${entry.id}]`) &&
    [entry.title, ...entry.tags].some(value => value.trim().length >= 2 && query.includes(value.trim().toLowerCase())))
    .slice(0, 3)
  if (!matches.length) return null
  return (
    <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 text-xs text-slateblue">
      相关记忆 · 点击加入草稿
      {matches.map(entry => (
        <button key={entry.id} type="button" title={entry.content.slice(0, 200)}
          className="max-w-48 truncate rounded border border-jade/30 px-2 py-1 text-jade-soft"
          onClick={() => insert(`[参考记忆 #${entry.id}] ${entry.title}\n${entry.content}`)}>
          {entry.title || entry.content.slice(0, 20)}
        </button>
      ))}
    </div>
  )
}

export function formatOrders(result: McpCallResult) {
  const parts = result.result?.content
  if (!result.ok || !Array.isArray(parts) || typeof parts[0]?.text !== 'string') {
    throw new Error(result.error || '本地工具未返回订单数据')
  }
  const { sku, orders } = JSON.parse(parts[0].text)
  if (!Array.isArray(orders)) throw new Error('返回的订单格式不正确')
  if (!orders.length) return sku + ' 未查询到在途订单。'
  return [sku + ' 在途订单', ...orders.map(o => o.order + ' · ' + o.quantity + ' 件 · 预计 ' + o.eta)].join('\n')
}

export function LocalContext({ insert, disabled }: { insert: (text: string) => void; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const requestId = useRef(0)
  const [mode, setMode] = useState<'memory' | 'orders' | null>(null)
  const [query, setQuery] = useState('')
  const [entries, setEntries] = useState<MemoryEntry[]>([])
  const [sku, setSku] = useState('HX-1001')
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (mode !== 'memory') return
    let active = true
    setBusy(true)
    setEntries([])
    setError('')
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get<MemoryEntry[]>('/memory?keyword=' + encodeURIComponent(query.trim()))
        if (active) setEntries(data)
      } catch (err) {
        if (active) setError((err as Error).message)
      } finally {
        if (active) setBusy(false)
      }
    }, query ? 200 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [mode, query])

  function open(next: 'orders' | 'memory') {
    setMode(next)
    setQuery('')
    setResult('')
    setError('')
    setBusy(false)
    dialog.current?.showModal()
  }
  function useText(text: string) {
    insert(text)
    dialog.current?.close()
  }
  async function lookup() {
    const id = ++requestId.current
    setBusy(true)
    setError('')
    setResult('')
    try {
      const servers = await api.get<McpServer[]>('/mcp/servers')
      if (id !== requestId.current) return
      const server = servers.find(s => s.enabled && s.transport === 'stdio' &&
        s.command === transitExample.command && s.args.join(' ') === transitExample.args &&
        s.tools.some(t => t.enabled && t.name === 'get_in_transit'))
      if (!server) throw new Error('请先在 MCP 工具页连接本地工具并启用 get_in_transit。')
      const data = await api.post<McpCallResult>(`/mcp/servers/${server.id}/tools/get_in_transit/call`, {
        arguments: { sku: sku.trim() },
      })
      if (id === requestId.current) setResult(formatOrders(data))
    } catch (err) {
      if (id === requestId.current) setError((err as Error).message)
    } finally {
      if (id === requestId.current) setBusy(false)
    }
  }
  if (import.meta.env.MODE === 'preview') return null
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => open('memory')} className="btn-ghost px-2 py-1 text-xs">
        <BrainCircuit size={14} />引用记忆
      </button>
      <button type="button" disabled={disabled} onClick={() => open('orders')} className="btn-ghost px-2 py-1 text-xs">
        <PackageSearch size={14} />查在途订单
      </button>
      <dialog ref={dialog} onClose={() => { requestId.current++; setMode(null) }} aria-label={mode === 'orders' ? '查在途订单' : '引用记忆'}
        className="m-auto w-[min(32rem,92vw)] rounded-xl border border-subtle bg-ink-800 p-5 text-parchment shadow-panel backdrop:bg-black/60">
        <header className="mb-4 flex items-center justify-between">
          <h2>{mode === 'orders' ? '本地在途订单' : '引用记忆'}</h2>
          <button type="button" aria-label="关闭" onClick={() => dialog.current?.close()}><X size={18} /></button>
        </header>
        {mode === 'memory' ? (
          <>
            <input className="field" aria-label="搜索记忆" placeholder="搜索标题或正文" value={query} onChange={e => setQuery(e.target.value)} />
            <div className="mt-3 max-h-[45vh] space-y-2 overflow-y-auto text-xs">
              {busy ? '正在读取…' : entries.map(m => (
                <button type="button" key={m.id} className="block w-full rounded border border-subtle p-3 text-left hover:border-jade"
                  onClick={() => useText(m.content)}>
                  <strong className="text-jade-soft">{m.title || '未命名记忆'}</strong>
                  <span className="mt-1 block whitespace-pre-wrap break-words leading-5">{m.content}</span>
                </button>
              ))}
              {!busy && !entries.length && !error && <p>未找到记忆。<Link className="text-jade-soft" to="/memory">前往记忆中心</Link></p>}
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-2">
              <input aria-label="商品编码" className="field min-w-0" value={sku} disabled={busy}
                onChange={e => { setSku(e.target.value); setResult(''); setError('') }}
                onKeyDown={e => { if (e.key === 'Enter' && sku.trim() && !busy) void lookup() }} />
              <button type="button" className="btn-primary shrink-0" disabled={busy || !sku.trim()} onClick={lookup}>{busy ? '查询中…' : '查询'}</button>
            </div>
            {result && <div className="mt-4 rounded border border-subtle p-3">
              <p className="whitespace-pre-wrap break-words text-sm leading-6">{result}</p>
              <div className="mt-3 flex items-baseline justify-between">
                <SaveMemory key={result} title={sku.trim() + ' 在途订单'} content={result} tag="订单" />
                <button type="button" className="btn-primary text-xs" onClick={() => useText(result)}>插入草稿</button>
              </div>
            </div>}
            <Link to="/mcp" className="mt-3 inline-block text-xs text-jade-soft">管理本地工具与查看日志</Link>
          </>
        )}
        {error && <p role="alert" className="mt-3 text-xs text-vermilion">{error}</p>}
        <p className="mt-4 text-xs text-slateblue">引用内容可在草稿中编辑，发送或执行后才会提交给模型。</p>
      </dialog>
    </>
  )
}
