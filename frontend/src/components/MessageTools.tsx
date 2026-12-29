import { useEffect, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { api } from '@/api/client'
import type { ChatMessage } from '@/types'

export async function readConversation(id: number, current: () => boolean) {
  const pages: ChatMessage[][] = []
  let before = ''
  while (current()) {
    const page = await api.get<ChatMessage[]>(`/chat/conversations/${id}/messages${before}`)
    pages.push(page)
    if (page.length < 200) break
    const cursor = '?before=' + page[0].id
    if (cursor === before) throw new Error('无法读取更早的消息，请刷新后重试。')
    before = cursor
  }
  return pages.reverse().flat()
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!status) return
    const timer = window.setTimeout(() => setStatus(''), 2200)
    return () => window.clearTimeout(timer)
  }, [status])
  return (
    <button type="button" className="inline-flex items-center gap-1 text-[11px] text-slateblue hover:text-jade-soft"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus('已复制') }
        catch { setStatus('复制失败，请手动选择文本') }
      }}>
      {status === '已复制' ? <Check size={12}/> : <Copy size={12}/>}
      <span aria-live="polite">{status || label}</span>
    </button>
  )
}

export function MessageMeta({ message }: { message: ChatMessage }) {
  const time = new Date(message.created_at)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-slateblue">
      <time dateTime={message.created_at}>{time.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>
      <CopyButton text={message.content} label="复制"/>
    </div>
  )
}

function Highlight({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>
  const pattern = new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi')
  return <>{text.split(pattern).map((part, i) => i % 2
    ? <mark className="rounded-sm bg-gold/30 text-gold-soft" key={i}>{part}</mark> : part)}</>
}

export function MessageBody({ message, term }: { message: ChatMessage; term: string }) {
  const parts = message.role === 'assistant'
    ? message.content.split(/^```([^\n`]*)\n([\s\S]*?)^```[ \t]*\r?$/gm)
    : [message.content]
  return <div className="whitespace-pre-wrap text-[13px] leading-7 text-parchment/90 [overflow-wrap:anywhere]">
    {parts.map((part, i) => {
      if (i % 3 === 1) return null
      if (i % 3 === 0) return <Highlight key={i} text={part} term={term}/>
      return <div key={i} className="my-2 overflow-hidden rounded-lg border border-subtle bg-ink-950">
        <div className="flex items-center justify-between gap-2 border-b border-subtle px-3 py-1 text-xs text-jade-soft">
          <span className="truncate">{parts[i-1].trim() || '代码'}</span>
          <CopyButton text={part} label="复制代码"/>
        </div>
        <pre className="overflow-x-auto whitespace-pre p-3 font-mono text-xs leading-6"><code><Highlight text={part} term={term}/></code></pre>
      </div>
    })}
  </div>
}

export function ExportConversation({ id, title }: { id: number; title: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    setBusy(true)
    setError('')
    try {
      const messages = await readConversation(id, () => true)
      if (!messages.length) throw new Error('没有已保存的消息')
      const rows = messages.map(m => {
        const role = m.role === 'user' ? '我' : m.role === 'assistant' ? '玄枢' : m.role
        return `## ${role} · ${new Date(m.created_at).toLocaleString('zh-CN')}\n\n${m.content}`
      })
      const url = URL.createObjectURL(new Blob([['# ' + title, ...rows].join('\n\n')], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `玄枢-${id}-${title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48)}.md`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="relative shrink-0">
    <button type="button" className="btn-ghost px-2 py-1 text-xs" disabled={busy} title="导出全部已保存消息为 Markdown" onClick={download}>
      <Download size={13}/>{busy ? '导出中' : '导出'}
    </button>
    {error && <button role="alert" className="absolute right-0 top-full w-48 rounded bg-ink-800 p-2 text-xs text-vermilion" onClick={() => setError('')}>{error}</button>}
  </div>
}
