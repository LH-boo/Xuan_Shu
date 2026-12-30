import { useState } from 'react'
import { api } from '@/api/client'
import type { ChatMessage } from '@/types'

function SummaryViewer({ id }: { id: number }) {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  async function toggle() {
    if (text) return setText('')
    setLoading(true)
    try {
      const data = await api.get<{ summary: string }>(`/chat/conversations/${id}/summary`)
      setText(data.summary || '当前会话尚未压缩。')
    } catch (err) {
      setText((err as Error).message)
    } finally {
      setLoading(false)
    }
  }
  return <>
    <button type="button" className="text-jade-soft" disabled={loading} onClick={toggle}>
      {loading ? '正在读取…' : text ? '收起摘要' : '查看摘要'}
    </button>
    {text && <p className="max-h-32 w-full overflow-y-auto whitespace-pre-wrap break-words leading-5">{text}</p>}
  </>
}

export function UsagePanel({ messages, streaming, summary, conversationId }: {
  conversationId: number | null
  messages: ChatMessage[]
  streaming: boolean
  summary: string
}) {
  const replies = messages.filter(m => m.role === 'assistant')
  const usage = replies[replies.length - 1]?.token_usage
  const values = replies.flatMap(m => typeof m.token_usage?.total_tokens === 'number'
    ? [m.token_usage.total_tokens] : [])
  const fmt = (n: unknown) => typeof n === 'number' ? n.toLocaleString() : '—'
  const incomplete = replies.some(m => !m.token_usage || Number(m.token_usage.missing) > 0)
  return (
    <section aria-label="Token 用量" aria-live="polite"
      className="mx-4 mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-subtle bg-ink-950/60 px-3 py-2 text-xs tabular-nums text-slateblue">
      <strong className="text-pine">Tokens</strong>
      <span>输入 {fmt(usage?.prompt_tokens)}</span>
      <span>输出 {fmt(usage?.completion_tokens)}</span>
      <span>本轮 {fmt(usage?.total_tokens)}</span>
      {typeof usage?.context_input === 'number' && typeof usage.context_limit === 'number' && usage.context_limit > 0 &&
        <span title={`最后一次模型调用的输入为 ${usage.context_input} / ${usage.context_limit} tokens`}>
          上次输入占窗口 {(100 * usage.context_input / usage.context_limit).toFixed(1)}%
        </span>}
      <span title="对已加载的回复求和，含工具循环和摘要调用">已加载合计 {values.length ? fmt(values.reduce((a,b) => a+b, 0)) : '—'}</span>
      <span className="ml-auto text-[11px]">{import.meta.env.MODE === 'preview' ? '模拟用量' : streaming && !usage ? '等待服务商回传' :
        !usage?.total_tokens && replies.length ? '未返回完整用量' : incomplete ? '仅含已报告用量' : '服务商回传'}</span>
      {summary && <span className="text-amber">{summary}</span>}
      {conversationId && !streaming && import.meta.env.MODE !== 'preview' && (
        <SummaryViewer key={conversationId} id={conversationId} />
      )}
    </section>
  )
}
