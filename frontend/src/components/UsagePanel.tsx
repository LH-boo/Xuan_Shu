import type { ChatMessage } from '@/types'

export function UsagePanel({ messages, streaming, summary }: {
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
      <span title="对已加载的回复求和，含工具循环和摘要调用">已加载合计 {values.length ? fmt(values.reduce((a,b) => a+b, 0)) : '—'}</span>
      <span className="ml-auto text-[11px]">{import.meta.env.MODE === 'preview' ? '模拟用量' : streaming && !usage ? '等待服务商回传' :
        !usage?.total_tokens && replies.length ? '未返回完整用量' : incomplete ? '仅含已报告用量' : '服务商回传'}</span>
      {summary && <span className="text-amber">{summary}</span>}
    </section>
  )
}
