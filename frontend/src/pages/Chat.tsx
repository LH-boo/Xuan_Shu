import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BrainCircuit,
  History,
  ListChecks,
  Plug,
  Plus,
  SendHorizonal,
  Sparkles,
} from 'lucide-react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { ConversationHistory } from '@/components/ConversationHistory'
import { ExportConversation, MessageBody, MessageMeta, readConversation } from '@/components/MessageTools'
import { UsagePanel } from '@/components/UsagePanel'
import { streamChat } from '@/api/chat'
import type { Agent, ChatMessage, Conversation, ModelInfo, Skill } from '@/types'
import { LocalContext, SaveMemory, MemorySuggestions } from '@/components/LocalContext'

// 水墨山水底图，仅作氛围层，上方叠加深色渐变保证文字可读
const BACKDROP =
  'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=Chinese%20ink%20wash%20landscape%20painting%2C%20misty%20mountains%20layered%20in%20fog%2C%20distant%20pine%20trees%2C%20flowing%20clouds%2C%20monochrome%20dark%20teal%20and%20black%20palette%2C%20minimal%2C%20subtle%2C%20wide%20panoramic%2C%20atmospheric%2C%20no%20text&image_size=landscape_16_9'

// 上下文长度按 k 展示，与参考稿的「1000k」写法一致
function formatContext(value?: number) {
  if (!value || value <= 0) return '—'
  if (value >= 1_000_000) return `${(value / 1000).toLocaleString()}k`
  if (value >= 1000) return `${Math.round(value / 1000)}k`
  return String(value)
}

export default function ChatPage() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  // Only a new session defaults to the first model. An unbound history needs a choice.
  const [modelId, setModelId] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const [agentId, setAgentId] = useState(() => params.get('agent') ?? '')
  useEffect(() => {
    if (params.has('agent')) {
      const next = new URLSearchParams(params)
      next.delete('agent')
      setParams(next, { replace: true })
    }
  }, [params, setParams])
  const [draft, setDraft] = useState('')

  const [activeTitle, setActiveTitle] = useState('')
  const [revision, setRevision] = useState(0)
  const [older, setOlder] = useState(false)
  const [paging, setPaging] = useState(false)
  const scrollBox = useRef<HTMLDivElement>(null)
  const previousHeight = useRef<number | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [summary, setSummary] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(() => window.innerWidth >= 1280)
  const bottomRef = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const [away, setAway] = useState(false)
  const [term, setTerm] = useState('')
  const [hit, setHit] = useState(0)
  const matches = useMemo(() => term ? messages.filter(m =>
    m.content.toLowerCase().includes(term.toLowerCase())).map(m => m.id) : [], [messages, term])
  const focusId = matches[hit]

  function latest() {
    following.current = true
    setAway(false)
    setTerm('')
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }
  const loadingId = useRef(0)
  const [opening, setOpening] = useState(false)
  const drafts = useRef(new Map<number | null, string>())
  const stream = useRef<AbortController | null>(null)
  useEffect(() => () => { stream.current?.abort() }, [])

  useEffect(() => {
    void Promise.allSettled([
      api.get<ModelInfo[]>('/models/available').then((data) => {
        setModels(data)
        if (data.length > 0) setModelId(prev => prev ?? String(data[0].id))
      }),
      api.get<Agent[]>('/agents').then(setAgents),
      api.get<Skill[]>('/skills').then(setSkills),
    ])
  }, [])

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setMenuOpen(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])

  useEffect(() => {
    if (previousHeight.current !== null && scrollBox.current) {
      scrollBox.current.scrollTop = scrollBox.current.scrollHeight - previousHeight.current
      previousHeight.current = null
      return
    }
    if (following.current && !focusId) bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, streaming, focusId])

  useEffect(() => {
    if (!focusId || opening) return
    following.current = false
    const row = document.getElementById('chat-message-' + focusId)
    const target = row?.querySelector('mark') ?? row
    target?.scrollIntoView({ block: 'center' })
  }, [focusId, opening, term])

  const selectedAgent = useMemo(
    () => agents.find((item) => String(item.id) === agentId),
    [agents, agentId],
  )
  const boundModelId = selectedAgent?.model_id ? String(selectedAgent.model_id) : ''
  const effectiveModelId = boundModelId || modelId || ''
  const current = useMemo(
    () => models.find((m) => String(m.id) === effectiveModelId),
    [models, effectiveModelId],
  )
  const agentSkills = useMemo(
    () => (selectedAgent ? skills.filter((s) => s.enabled && s.content.trim() && selectedAgent.skill_ids.includes(s.id)
      && (!s.keywords || s.keywords.split(/[,，]/).some(word => draft.toLowerCase().includes(word.trim().toLowerCase())))) : []),
    [skills, selectedAgent, draft],
  )
  const agentUnavailable = Boolean(agentId && !selectedAgent?.enabled)
  const canChat = Boolean(current && !agentUnavailable)
  const setupLink = agentUnavailable || (boundModelId && !current) ? '/agents' : '/models'
  const setupHint = agentUnavailable ? 'Agent 已停用或不存在，请切换执行体'
    : boundModelId && !current ? '绑定模型不可用，请修改 Agent 配置'
    : models.length ? '原模型不可用，请重新选择模型' : '尚未配置可用模型，前往模型广场'
  async function loadEarlier() {
    const box = scrollBox.current
    if (!box || !activeId || !messages.length || paging) return
    const ticket = loadingId.current
    setPaging(true)
    try {
      const page = await api.get<ChatMessage[]>(`/chat/conversations/${activeId}/messages?before=${messages[0].id}`)
      if (ticket !== loadingId.current) return
      setOlder(page.length === 200)
      if (page.length) {
        previousHeight.current = box.scrollHeight - box.scrollTop
        setMessages(prev => [...page, ...prev])
      }
    } catch (err) {
      if (ticket === loadingId.current) setError((err as Error).message)
    } finally { setPaging(false) }
  }

  async function openConversation(conversation: Conversation, keyword: string) {
    if (streaming) return
    const id = conversation.id
    setActiveTitle(conversation.title)
    if (window.innerWidth < 1280) setMenuOpen(false)
    const ticket = ++loadingId.current
    setTerm(keyword)
    setHit(0)
    following.current = true
    setAway(false)
    setOpening(true)
    drafts.current.set(activeId, draft)
    setDraft(drafts.current.get(id) ?? '')
    setMessages([])
    setError(null)
    setSummary(''); setActiveId(id)
    setOlder(false)
    setAgentId(conversation?.agent_id ? String(conversation.agent_id) : '')
    setModelId(conversation.model_id?.toString() ?? '')
    try {
      const data = keyword
        ? await readConversation(id, () => ticket === loadingId.current)
        : await api.get<ChatMessage[]>(`/chat/conversations/${id}/messages`)
      if (ticket !== loadingId.current) return
      setOlder(!keyword && data.length === 200)
      setMessages(data)
    } catch (err) {
      if (ticket !== loadingId.current) return
      setSummary(''); setMessages([])
      setError((err as Error).message)
    } finally {
      if (ticket === loadingId.current) setOpening(false)
    }
  }

  function chooseAgent(value: string) {
    setAgentId(value)
    const agent = agents.find((item) => String(item.id) === value)
    if (agent?.model_id) setModelId(String(agent.model_id))
  }

  function newConversation() {
    if (streaming) return
    latest()
    loadingId.current++
    setOpening(false)
    drafts.current.set(activeId, draft)
    setDraft(drafts.current.get(null) ?? '')
    if (window.innerWidth < 1280) setMenuOpen(false)
    setActiveTitle('')
    setOlder(false)
    setActiveId(null)
    if (!selectedAgent?.enabled) setAgentId('')
    setSummary(''); setMessages([])
    setError(null)
  }

  async function removeConversation(id: number) {
    if (streaming) return
    if (!window.confirm('删除此会话和全部消息？此操作无法撤销。')) return
    try {
      await api.delete<void>(`/chat/conversations/${id}`)
      drafts.current.delete(id)
      setRevision(v => v + 1)
      if (activeId === id) {
        latest()
        loadingId.current++
        setOpening(false)
        setActiveTitle('')
        setOlder(false)
        setDraft(drafts.current.get(null) ?? '')
        setAgentId('')
        setActiveId(null)
        setSummary(''); setMessages([])
      }
    } catch (err) {
      throw err
    }
  }

  async function send() {
    const content = draft.trim()
    if (!content || !canChat || streaming || opening) return
    if (content.length > 32000) {
      setError('单条消息最多 32000 个字符，请缩短后发送。')
      return
    }
    latest()
    const controller = new AbortController()
    stream.current = controller
    let accepted = false
    drafts.current.delete(activeId)

    setDraft('')
    setError(null)
    setSummary(''); setStreaming(true)

    const now = new Date().toISOString()
    const userTemp = -Date.now()
    const assistantTemp = userTemp - 1
    setMessages((prev) => [
      ...prev,
      { id: userTemp, role: 'user', content, created_at: now },
      { id: assistantTemp, role: 'assistant', content: '', created_at: now },
    ])

    let failed = false
    try {
      await streamChat(
        {
          conversation_id: activeId ?? undefined,
          model_id: effectiveModelId ? Number(effectiveModelId) : undefined,
          agent_id: agentId ? Number(agentId) : null,
          content,
        },
        {
          onMeta: ({ conversation_id }) => { accepted = true; if (!activeId) setActiveTitle(content.split('\n')[0].slice(0, 30)); setActiveId(conversation_id) },
          onExecution: steps => setMessages(prev => prev.map(item =>
            item.id === assistantTemp ? { ...item, execution: steps } : item)),
          onUsage: usage => setMessages(prev => prev.map(item =>
            item.id === assistantTemp ? { ...item, token_usage: usage } : item)),
          onCompression: value => setSummary(
            `已压缩 ${value.count} 条 · ${value.mode === 'model' ? '模型摘要' : '本地摘录'}`),
          onDelta: ({ content: piece }) =>
            setMessages((prev) =>
              prev.map((item) =>
                item.id === assistantTemp ? { ...item, content: item.content + piece } : item,
              ),
            ),
          onError: (detail) => {
            failed = true
            setError(detail)
          },
        },
        controller.signal,
      )
    } catch (err) {
      failed = true
      setError(controller.signal.aborted ? '已停止接收，未完成的回复可能不会保存。' : (err as Error).message)
    } finally {
      stream.current = null
      if (failed) {
        if (!accepted) setDraft(prev => [content, prev].filter(Boolean).join('\n'))
        setMessages(prev => prev.filter(item => (accepted || item.id !== userTemp) &&
          !(item.id === assistantTemp && !item.content)))
      }
      setStreaming(false)
      setRevision(v => v + 1)
    }
  }

  return (
    <div className="relative flex h-full overflow-hidden bg-ink-950">
      {menuOpen && <>
        <button aria-label="关闭历史面板" className="absolute inset-0 z-30 bg-black/50 xl:hidden" onClick={() => setMenuOpen(false)} />
        <ConversationHistory active={activeId} revision={revision} busy={streaming}
          close={() => setMenuOpen(false)} create={newConversation} select={openConversation} remove={removeConversation}
          changed={item => {
            if (item.id === activeId) setActiveTitle(item.title)
            setRevision(v => v + 1)
          }} />
      </>}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* 背景：水墨山水 + 渐变压暗 + 云纹氛围 */}
      <div className="pointer-events-none absolute inset-0">
        {import.meta.env.MODE !== 'preview' && <img src={BACKDROP} alt="" className="h-full w-full object-cover opacity-30" />}
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/85 via-ink-950/60 to-ink-950/95" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_35%,rgba(98,182,162,0.06),transparent_70%)]" />
      </div>

      {/* 顶部条：会话切换 + 右侧功能胶囊 */}
      <header className="relative z-20 flex h-11 shrink-0 items-center justify-between px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}
            className="btn-ghost shrink-0 px-2 py-1 text-xs text-jade-soft"><History size={15}/>会话记录</button>
          <button title="新建会话" disabled={streaming} className="shrink-0 p-1 text-jade-soft" onClick={newConversation}><Plus size={17}/></button>
          <span className="truncate text-xs text-parchment">{activeTitle || '新会话'}</span>
        </div>
        {activeId && !streaming && !opening && messages.length > 0 &&
          <ExportConversation key={activeId} id={activeId} title={activeTitle}/>}
        <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
          {[
            { to: '/skills', label: 'Skills', icon: Sparkles },
            { to: '/mcp', label: 'MCP 工具', icon: Plug },
            { to: '/memory', label: '记忆', icon: BrainCircuit },
            { to: '/tasks', label: '任务', icon: ListChecks },
          ].map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-ink-900/50 px-3 py-1 text-[11px] text-slateblue/70 backdrop-blur transition-colors hover:border-jade/30 hover:text-parchment"
            >
              <Icon size={12} strokeWidth={1.6} />
              {label}
            </Link>
          ))}
        </div>
      </header>
      {term && !opening && <div className="relative z-10 flex items-center gap-2 border-y border-subtle bg-ink-900 px-3 py-2 text-xs text-slateblue">
        <span className="min-w-0 flex-1 truncate text-gold" title={term}>{term}</span>
        <span aria-live="polite">{matches.length ? `${hit + 1} / ${matches.length} 条消息` : '仅标题匹配'}</span>
        {matches.length > 1 && <>
          <button className="text-jade-soft" onClick={() => setHit((hit + matches.length - 1) % matches.length)}>上一条</button>
          <button className="text-jade-soft" onClick={() => setHit((hit + 1) % matches.length)}>下一条</button>
        </>}
        <button onClick={() => setTerm('')}>关闭</button>
      </div>}

      {/* 主区：空状态或消息流 */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {opening ? <p role="status" className="m-auto text-sm text-slateblue">正在读取会话…</p> : messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6">
            <div className="relative mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-ink-900/60 backdrop-blur-sm">
              <span className="font-serif text-2xl text-gold/90">玄</span>
              <span className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/5" />
            </div>
            <h1 className="pl-[0.34em] font-serif text-[40px] leading-none tracking-[0.34em] text-parchment/95">
              玄枢
            </h1>
            <p className="mt-4 text-[12px] tracking-[0.2em] text-slateblue/60">执笔落墨，所欲何为…</p>
            <div className="mt-6 flex h-8 w-8 rotate-3 items-center justify-center rounded-[3px] bg-vermilion/85 font-serif text-[13px] text-ink-950 shadow-panel">
              枢
            </div>
            {import.meta.env.MODE === 'preview' && canChat && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {agents.some(a => a.id === 1 && a.enabled) && (
                  <button className="btn-ghost text-xs" onClick={() => {
                    chooseAgent('1')
                    setDraft('查询 HX-1001 的可用库存，建议补货多少？')
                  }}>试试查询 HX-1001 库存</button>
                )}
                {agents.some(a => a.id === 2 && a.enabled) && (
                  <button className="btn-ghost text-xs" onClick={() => {
                    chooseAgent('2')
                    setDraft('查询 HX-1001 的在途订单，按我的交接偏好整理待办。')
                  }}>在途交接 · MCP 与记忆</button>
                )}
              </div>
            )}
            {!canChat && (
              <Link
                to={setupLink}
                className="mt-6 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] text-gold-soft hover:border-gold/50"
              >
                {setupHint}
              </Link>
            )}
          </div>
        ) : (
          <div ref={scrollBox} className="min-h-0 flex-1 overflow-y-auto" onScroll={event => {
            const box = event.currentTarget
            following.current = box.scrollHeight - box.clientHeight - box.scrollTop < 48
            setAway(!following.current)
          }}>
            <div className="mx-auto w-full max-w-3xl space-y-6 px-6 py-6">
              {older && <button disabled={paging || streaming} onClick={loadEarlier} className="btn-ghost w-full text-xs">
                {paging ? '读取中…' : '查看更早的消息'}
              </button>}
              {messages.map((message, index) => {
                const isLast = index === messages.length - 1
                const writing = streaming && isLast && message.role === 'assistant'
                if (message.role === 'user') {
                  return (
                    <div id={'chat-message-' + message.id} key={message.id} className="flex justify-end">
                      <div className="max-w-[80%] rounded-2xl rounded-br-md border border-white/10 bg-ink-800/80 px-4 py-2.5 backdrop-blur-sm">
                        <MessageBody message={message} term={term}/>
                        <MessageMeta message={message}/>
                      </div>
                    </div>
                  )
                }
                return (
                  <div id={'chat-message-' + message.id} key={message.id} className="flex gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gold/30 bg-ink-900/70 font-serif text-[12px] text-gold/90">
                      枢
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="mb-1 text-[10px] tracking-[0.18em] text-slateblue/40">玄枢</p>
                      {!!message.execution?.length && (
                        <details className="mb-2 rounded-lg border border-white/10 bg-ink-900/40 px-3 py-2 text-xs text-slateblue">
                          <summary className="cursor-pointer break-words text-jade-soft">
                            执行记录 · {message.execution.find(step => step.startsWith('已加载技能')) ?? message.execution[0]}
                          </summary>
                          <ol className="mt-2 list-inside list-decimal space-y-1 break-words">
                            {message.execution.map((step, i) => <li key={i}>{step}</li>)}
                          </ol>
                        </details>
                      )}
                      {writing ? <p className="whitespace-pre-wrap break-words text-[13px] leading-7 text-parchment/90">
                        {message.content || '…'}<span className="ml-1 inline-block h-3 w-1 animate-pulse bg-jade" />
                      </p> : <>
                        <MessageBody message={message} term={term}/>
                        <MessageMeta message={message}/>
                      </>}
                      {!writing && message.role === 'assistant' && (
                        <SaveMemory title={message.content.slice(0, 36)} content={message.content} tag="对话" />
                      )}
                    </div>
                  </div>
                )
              })}
              <div ref={bottomRef} />
            </div>
          </div>
        )}
        {away && messages.length > 0 && <button type="button" onClick={latest}
          className="absolute bottom-3 right-5 rounded-full border border-jade/40 bg-ink-900 px-3 py-1.5 text-xs text-jade-soft shadow-panel">↓ 回到最新</button>}
      </div>

      {error && (
        <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-2">
          <p className="rounded-md border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-[11px] text-vermilion">
            {error}
          </p>
        </div>
      )}

      {/* 悬浮输入面板 */}
      <div className="relative z-10 px-4 pb-2">
        <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-ink-900/70 shadow-[0_24px_80px_-40px_rgba(0,0,0,0.95)] backdrop-blur-md">
          {/* 执行体与模型：真实选择 Agent 或直连模型 */}
          <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-2">
            <span className="text-[11px] text-slateblue/50">执行体</span>
            <select
              value={agentId}
              disabled={streaming || opening}
              onChange={(event) => chooseAgent(event.target.value)}
              className="rounded-md border border-white/10 bg-ink-900/80 px-2 py-1 text-[11px] text-parchment focus:border-jade/40 focus:outline-none"
            >
              <option value="">直连模型</option>
              {agentId && !selectedAgent && <option disabled value={agentId}>原 Agent 不可用</option>}
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id} disabled={!agent.enabled}>
                  {agent.name}
                  {agent.enabled ? '' : '（已停用）'}
                </option>
              ))}
            </select>
            <LocalContext disabled={streaming} insert={text => setDraft(prev => [prev.trimEnd(), text].filter(Boolean).join('\n') + '\n')} />
            {selectedAgent ? (
              <span className="text-[11px] text-slateblue">
                预计加载：
                {agentSkills.length > 0 ? agentSkills.map((item) => item.name).join('、') : '无'}
                {skills.filter(s => selectedAgent.skill_ids.includes(s.id) && s.enabled && s.content.trim()
                  && s.keywords && !agentSkills.includes(s)).map(s => (
                    <span className="ml-2" key={s.id}>{s.name}（等待触发词 {s.keywords}）</span>
                  ))}
                {skills.filter(s => selectedAgent.skill_ids.includes(s.id) && (!s.enabled || !s.content.trim()))
                  .map(s => (
                    <Link key={s.id} className="ml-2 text-gold-soft underline" to={`/skills?edit=${s.id}`}>
                      {s.name}（{s.content.trim() ? '已停用' : '缺少内容'}，去编辑）
                    </Link>
                  ))}
              </span>
            ) : (
              <span className="text-[11px] text-slateblue/45">未选择 Agent，使用系统默认提示词</span>
            )}
            <Link
              to={selectedAgent ? `/agents/${selectedAgent.id}` : '/agents'}
              className="ml-auto text-[11px] text-jade-soft transition-colors hover:text-jade"
            >
              {selectedAgent ? '查看 Agent' : '管理 Agent'}
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-2">
            <span className="text-[11px] text-slateblue/50">模型</span>
            <select
              value={effectiveModelId}
              onChange={(event) => setModelId(event.target.value)}
              disabled={streaming || opening || Boolean(boundModelId) || models.length === 0}
              className="rounded-md border border-white/10 bg-ink-900/80 px-2 py-1 text-[11px] text-parchment focus:border-jade/40 focus:outline-none disabled:cursor-not-allowed disabled:text-slateblue/60"
            >
              {!effectiveModelId && <option value="" disabled>请选择模型</option>}
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.display_name || item.model_name} · {formatContext(item.context_length)}
                </option>
              ))}
              {effectiveModelId && !models.some((m) => String(m.id) === effectiveModelId) && (
                <option value={effectiveModelId}>模型 #{effectiveModelId}</option>
              )}
            </select>
            {boundModelId && (
              <span className="rounded-full border border-gold/25 bg-gold/10 px-2 py-0.5 text-[10px] text-gold-soft">
                由 Agent 绑定
              </span>
            )}
            {!canChat && !agentUnavailable && !effectiveModelId && models.length > 0 ? (
              <span className="text-[11px] text-gold-soft">会话未绑定模型，请从左侧选择后继续。</span>
            ) : !canChat && (
              <Link to={setupLink} className="text-[11px] text-gold-soft hover:text-gold">
                {setupHint}
              </Link>
            )}
            <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slateblue/60">
              <span
                className={clsx(
                  'h-1.5 w-1.5 rounded-full',
                  streaming ? 'animate-pulse bg-amber' : 'bg-pine',
                )}
              />
              {streaming ? '运行中' : '空闲'}
            </span>
          </div>

          <UsagePanel messages={messages} streaming={streaming} summary={summary} conversationId={activeId} />
          {!opening && !streaming && import.meta.env.MODE !== 'preview' && (
            <MemorySuggestions draft={draft} insert={text => setDraft(prev => prev + '\n\n' + text)} />
          )}
          {/* 输入区 */}
          <div className="px-4 pb-3">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
              placeholder={
                canChat
                  ? '执笔落墨，所欲何为… （Enter 发送，Shift+Enter 换行）'
                  : '可先整理草稿，配置模型后发送'
              }
              className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-parchment placeholder:text-slateblue/35 focus:outline-none disabled:cursor-not-allowed"
            />
            <div className="mt-1 flex items-center gap-2">
              <span
                className={clsx(
                  'truncate text-[10px]',
                  error ? 'text-vermilion/80' : 'text-slateblue/35',
                )}
              >
                {streaming ? '玄枢正在执笔…' : 'Enter 发送，Shift+Enter 换行'}
              </span>
              {streaming && import.meta.env.MODE !== 'preview' ? (
                <button type="button" className="btn-ghost ml-auto px-3 py-1 text-xs" onClick={() => stream.current?.abort()}>
                  停止接收
                </button>
              ) : <button
                type="button"
                onClick={() => void send()}
                disabled={!canChat || streaming || opening || !draft.trim()}
                title="发送"
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-jade/80 text-ink-950 transition-colors hover:bg-jade disabled:cursor-not-allowed disabled:bg-ink-700 disabled:text-slateblue/40"
              >
                <SendHorizonal size={15} strokeWidth={1.8} />
              </button>}
            </div>
          </div>
        </div>
      </div>

      {/* 终端式状态栏 */}
      <div className="relative z-10 hidden sm:flex h-7 shrink-0 items-center gap-3 border-t border-white/5 bg-ink-950/60 px-4 font-mono text-[10px] text-slateblue/40">
        <span>xuanshu.cli</span>
        <span className="text-slateblue/20">·</span>
        <span>{activeId ? `会话 #${activeId}` : '新会话'}</span>
        <span className="text-slateblue/20">·</span>
        <span className="max-w-[160px] truncate">{selectedAgent?.name ?? '直连模型'}</span>
        <span className="text-slateblue/20">·</span>
        <span className="text-amber/70">
          {streaming ? '运行中' : '空闲'}
        </span>
        <span className="ml-auto">
          {models.length} 个可用模型
          {current ? ` · ${current.display_name || current.model_name}` : ''}
        </span>
      </div>
      </div>
    </div>
  )
}
