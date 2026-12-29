import { useEffect, useRef, useState } from 'react'
import { Check, Pencil, Pin, PinOff, Plus, Search, Trash2, X } from 'lucide-react'
import { api } from '@/api/client'
import type { Conversation } from '@/types'

interface Props {
  active: number | null
  busy: boolean
  revision: number
  close: () => void
  create: () => void
  select: (item: Conversation, keyword: string) => void
  changed: (item: Conversation) => void
  remove: (id: number) => Promise<void>
}

export function ConversationHistory({ active, busy, revision, close, create, select, changed, remove }: Props) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<Conversation[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const ticket = useRef(0)
  const locked = busy || saving

  async function fetchPage(offset: number) {
    const request = ++ticket.current
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ keyword: query.trim(), offset: String(offset), limit: '51' })
      const rows = await api.get<Conversation[]>('/chat/conversations?' + params)
      if (request !== ticket.current) return
      setItems(prev => Array.from(new Map([...(offset ? prev : []), ...rows.slice(0, 50)].map(c => [c.id, c])).values()))
      setMore(rows.length > 50)
    } catch (err) {
      if (request === ticket.current) setError((err as Error).message)
    } finally {
      if (request === ticket.current) setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    const timer = window.setTimeout(() => void fetchPage(0), query ? 200 : 0)
    return () => { ticket.current++; clearTimeout(timer) }
  }, [query, revision])

  async function update(id: number, patch: { title?: string; pinned?: boolean }) {
    setSaving(true)
    setError('')
    try {
      const item = await api.patch<Conversation>(`/chat/conversations/${id}`, patch)
      changed(item)
      setEditing(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <aside aria-label="会话记录" className="absolute inset-y-0 left-0 z-40 flex w-[min(19rem,95%)] shrink-0 flex-col border-r border-subtle bg-ink-900 xl:relative xl:w-64">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-sm text-parchment">会话记录</h2>
        <button type="button" title="收起会话记录" onClick={close} className="p-1 text-slateblue"><X size={16}/></button>
      </div>
      <button type="button" disabled={locked} onClick={create} className="btn-primary mx-3 text-xs"><Plus size={15}/>新建会话</button>
      <label className="mx-3 my-3 flex items-center gap-2 rounded-md border border-subtle bg-ink-950 px-2 py-2 text-slateblue focus-within:border-jade">
        <Search size={14}/><input type="search" aria-label="搜索标题或正文" placeholder="搜索标题或正文" maxLength={200}
          className="min-w-0 flex-1 bg-transparent text-xs text-parchment outline-none" value={query}
          onChange={e => { setQuery(e.target.value); setEditing(null); setItems([]) }}/>
      </label>
      {error && <p role="alert" className="px-4 py-2 text-xs text-vermilion">{error} <button onClick={() => void fetchPage(0)}>重新读取</button></p>}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {items.map(item => (
          <div key={item.id} className={`mb-1 rounded-md border px-2 py-2 ${active === item.id ? 'border-jade/30 bg-jade/10' : 'border-transparent hover:bg-ink-800'}`}>
            {editing === item.id ? (
              <form className="flex items-center gap-1" onSubmit={e => {
                e.preventDefault()
                if (title.trim() && !locked) void update(item.id, { title: title.trim() })
              }}>
                <input autoFocus aria-label="会话标题" className="field min-w-0 px-2 py-1 text-xs" maxLength={255} value={title}
                  onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }}
                  onChange={e => setTitle(e.target.value)} />
                <button disabled={locked || !title.trim()} title="保存标题" className="p-1 text-jade-soft"><Check size={15}/></button>
                <button type="button" title="取消重命名" onClick={() => setEditing(null)}><X size={15}/></button>
              </form>
            ) : (
              <button type="button" disabled={locked} title={item.title} aria-current={active === item.id || undefined}
                onClick={() => select(item, query.trim())} className="flex w-full items-center gap-1 text-left text-[13px] text-parchment">
                {item.pinned && <Pin size={12} className="shrink-0 text-gold"/>}
                <span className="truncate">{item.title}</span>
              </button>
            )}
            <div className="mt-1 flex items-center text-slateblue">
              <time className="mr-auto text-[10px] tabular-nums">{new Date(item.updated_at).toLocaleString('zh-CN', { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' })} · #{item.id}</time>
              <button disabled={locked} title={item.pinned ? '取消置顶' : '置顶'} className="p-1.5 hover:text-gold"
                onClick={() => void update(item.id, { pinned: !item.pinned })}>{item.pinned ? <PinOff size={13}/> : <Pin size={13}/>}</button>
              <button disabled={locked} title="重命名" className="p-1.5 hover:text-jade-soft"
                onClick={() => { setEditing(item.id); setTitle(item.title) }}><Pencil size={13}/></button>
              <button disabled={locked} title="删除会话" className="p-1.5 hover:text-vermilion"
                onClick={async () => {
                  setSaving(true)
                  try { await remove(item.id) } catch (err) { setError((err as Error).message) }
                  finally { setSaving(false) }
                }}><Trash2 size={13}/></button>
            </div>
          </div>
        ))}
        {loading ? <p className="p-3 text-xs text-slateblue">正在读取…</p> : more ?
          <button className="btn-ghost w-full text-xs" onClick={() => void fetchPage(items.length)}>加载更多会话</button> :
          !items.length && !error && <p className="p-3 text-xs text-slateblue">{query ? '未找到匹配的会话' : '暂无会话记录'}</p>}
      </div>
    </aside>
  )
}
