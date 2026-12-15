import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BrainCircuit,
  ChevronDown,
  ListChecks,
  Plug,
  Plus,
  SendHorizonal,
  Sparkles,
  Trash2,
} from 'lucide-react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { UsagePanel } from '@/components/UsagePanel'
import { streamChat } from '@/api/chat'
import type { Agent, ChatMessage, Conversation, ModelInfo, Skill } from '@/types'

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
  const [modelId, setModelId] = useState<string>('')
  const [agentId, setAgentId] = useState<string>('')
  const [draft, setDraft] = useState('')

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [summary, setSummary] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void Promise.allSettled([
      api.get<ModelInfo[]>('/models/available').then((data) => {
        setModels(data)
        if (data.length > 0) setModelId(String(data[0].id))
      }),
      api.get<Agent[]>('/agents').then(setAgents),
      api.get<Skill[]>('/skills').then(setSkills),
    ])
  }, [])

  useEffect(() => {
    void refreshConversations()
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, streaming])

  const selectedAgent = useMemo(
    () => agents.find((item) => String(item.id) === agentId),
    [agents, agentId],
  )
  const boundModelId = selectedAgent?.model_id ? String(selectedAgent.model_id) : ''
  const effectiveModelId = boundModelId || modelId
  const current = useMemo(
    () => models.find((m) => String(m.id) === effectiveModelId),
    [models, effectiveModelId],
  )
  const agentSkills = useMemo(
    () => (selectedAgent ? skills.filter((s) => selectedAgent.skill_ids.includes(s.id)) : []),
    [skills, selectedAgent],
  )
  // 有可用模型，或所选 Agent 自带模型时才能发起对话
  const canChat = models.length > 0 || Boolean(boundModelId)
  const activeConversation = conversations.find((item) => item.id === activeId)

  async function refreshConversations() {
    try {
      const data = await api.get<Conversation[]>('/chat/conversations')
      setConversations(data)
    } catch {
      // 未登录或后端未就绪时保持空列表，不打断输入
    }
  }

  async function openConversation(id: number) {
    if (streaming) return
    setMenuOpen(false)
    setError(null)
    setSummary(''); setActiveId(id)
    const conversation = conversations.find((item) => item.id === id)
    setAgentId(conversation?.agent_id ? String(conversation.agent_id) : '')
    if (conversation?.model_id) setModelId(String(conversation.model_id))
    try {
      const data = await api.get<ChatMessage[]>(`/chat/conversations/${id}/messages`)
      setMessages(data)
    } catch (err) {
      setSummary(''); setMessages([])
      setError((err as Error).message)
    }
  }

  function chooseAgent(value: string) {
    setAgentId(value)
    const agent = agents.find((item) => String(item.id) === value)
    if (agent?.model_id) setModelId(String(agent.model_id))
  }

  function newConversation() {
    if (streaming) return
    setMenuOpen(false)
    setActiveId(null)
    setAgentId('')
    setSummary(''); setMessages([])
    setError(null)
  }

  async function removeConversation(id: number, event: React.MouseEvent) {
    event.stopPropagation()
    if (streaming) return
    try {
      await api.delete<void>(`/chat/conversations/${id}`)
      setConversations((prev) => prev.filter((item) => item.id !== id))
      if (activeId === id) {
        setActiveId(null)
        setSummary(''); setMessages([])
      }
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function send() {
    const content = draft.trim()
    if (!content || !canChat || streaming) return

    if (import.meta.env.MODE === 'preview') {
      const created_at = new Date().toISOString()
      setMessages(prev => [...prev, { id: Date.now(), role: 'user', content, created_at },
        { id: Date.now()+1, role: 'assistant', created_at, content: '示例回复 · HX-1001 当前可用库存 3 件，低于补货线 10 件，建议至少补充 7 件。预览未调用模型或库存服务。' }])
      setDraft('')
      return
    }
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
          agent_id: agentId ? Number(agentId) : undefined,
          content,
        },
        {
          onMeta: ({ conversation_id }) => setActiveId(conversation_id),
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
      )
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        failed = true
        setError((err as Error).message)
      }
    } finally {
      if (failed) {
        setMessages((prev) => prev.filter((item) => !(item.id === assistantTemp && !item.content)))
      }
      setStreaming(false)
      void refreshConversations()
    }
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-ink-950">
      {/* 背景：水墨山水 + 渐变压暗 + 云纹氛围 */}
      <div className="pointer-events-none absolute inset-0">
        <img src={BACKDROP} alt="" className="h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/85 via-ink-950/60 to-ink-950/95" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_35%,rgba(98,182,162,0.06),transparent_70%)]" />
      </div>

      {/* 顶部条：会话切换 + 右侧功能胶囊 */}
      <header className="relative z-20 flex h-11 shrink-0 items-center justify-between px-4">
        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-ink-900/60 px-2.5 py-1 font-mono text-[11px] text-parchment/90 backdrop-blur transition-colors hover:border-jade/30"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-pine" />
            <span className="max-w-[180px] truncate">{activeConversation?.title ?? '新会话'}</span>
            <ChevronDown
              size={12}
              className={clsx('text-slateblue/40 transition-transform', menuOpen && 'rotate-180')}
            />
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-9 z-30 w-72 overflow-hidden rounded-lg border border-white/10 bg-ink-900/95 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur">
              <button
                type="button"
                onClick={newConversation}
                className="flex w-full items-center gap-2 border-b border-white/5 px-3 py-2 text-[12px] text-jade-soft transition-colors hover:bg-ink-800/80"
              >
                <Plus size={13} strokeWidth={1.8} /> 新建会话
              </button>
              <div className="max-h-64 overflow-y-auto py-1">
                {conversations.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[11px] text-slateblue/40">暂无会话记录</p>
                ) : (
                  conversations.map((item) => (
                    <div
                      key={item.id}
                      className={clsx(
                        'group flex items-center gap-1 px-1',
                        item.id === activeId && 'bg-jade/10',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => void openConversation(item.id)}
                        className="flex-1 truncate px-2 py-1.5 text-left text-[12px] text-slateblue/80 transition-colors hover:text-parchment"
                      >
                        {item.title}
                      </button>
                      <button
                        type="button"
                        title="删除会话"
                        onClick={(event) => void removeConversation(item.id, event)}
                        className="rounded p-1 text-slateblue/30 opacity-0 transition-opacity hover:text-vermilion group-hover:opacity-100"
                      >
                        <Trash2 size={12} strokeWidth={1.6} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { to: '/skills', label: 'Skills', icon: Sparkles },
            { to: '/mcp', label: 'MCP 工具', icon: Plug },
            { to: '/memory', label: '记忆', icon: BrainCircuit },
            { to: '/tasks', label: '任务', icon: ListChecks },
          ].filter(item => import.meta.env.MODE !== 'preview' || ['/skills','/mcp'].includes(item.to)).map(({ to, label, icon: Icon }) => (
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

      {/* 主区：空状态或消息流 */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {messages.length === 0 ? (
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
            {!canChat && (
              <Link
                to={import.meta.env.MODE === 'preview' ? '/agents' : '/models'}
                className="mt-6 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] text-gold-soft hover:border-gold/50"
              >
                尚未配置可用模型，前往模型广场添加服务商
              </Link>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl space-y-6 px-6 py-6">
              {messages.map((message, index) => {
                const isLast = index === messages.length - 1
                const writing = streaming && isLast && message.role === 'assistant'
                if (message.role === 'user') {
                  return (
                    <div key={message.id} className="flex justify-end">
                      <div className="max-w-[80%] rounded-2xl rounded-br-md border border-white/10 bg-ink-800/80 px-4 py-2.5 backdrop-blur-sm">
                        <p className="whitespace-pre-wrap text-[13px] leading-7 text-parchment/90">
                          {message.content}
                        </p>
                      </div>
                    </div>
                  )
                }
                return (
                  <div key={message.id} className="flex gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gold/30 bg-ink-900/70 font-serif text-[12px] text-gold/90">
                      枢
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="mb-1 text-[10px] tracking-[0.18em] text-slateblue/40">玄枢</p>
                      <p className="whitespace-pre-wrap text-[13px] leading-7 text-parchment/90">
                        {message.content || (writing ? '…' : '')}
                        {writing && (
                          <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-jade/70 align-middle" />
                        )}
                      </p>
                    </div>
                  </div>
                )
              })}
              <div ref={bottomRef} />
            </div>
          </div>
        )}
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
              onChange={(event) => chooseAgent(event.target.value)}
              className="rounded-md border border-white/10 bg-ink-900/80 px-2 py-1 text-[11px] text-parchment focus:border-jade/40 focus:outline-none"
            >
              <option value="">直连模型</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id} disabled={!agent.enabled}>
                  {agent.name}
                  {agent.enabled ? '' : '（已停用）'}
                </option>
              ))}
            </select>
            {selectedAgent ? (
              <span className="truncate text-[11px] text-slateblue/60">
                技能：
                {agentSkills.length > 0 ? agentSkills.map((item) => item.name).join('、') : '未绑定'}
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
              disabled={Boolean(boundModelId) || models.length === 0}
              className="rounded-md border border-white/10 bg-ink-900/80 px-2 py-1 text-[11px] text-parchment focus:border-jade/40 focus:outline-none disabled:cursor-not-allowed disabled:text-slateblue/60"
            >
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
            {!canChat && (
              <Link to={import.meta.env.MODE === 'preview' ? '/agents' : '/models'} className="text-[11px] text-gold-soft hover:text-gold">
                尚未配置可用模型，前往模型广场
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

          <UsagePanel messages={messages} streaming={streaming} summary={summary} />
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
              disabled={!canChat}
              placeholder={
                canChat
                  ? '执笔落墨，所欲何为… （Enter 发送，Shift+Enter 换行）'
                  : '先配置模型或选择带模型的 Agent 后开始对话'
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
              <button
                type="button"
                onClick={() => void send()}
                disabled={!canChat || streaming || !draft.trim()}
                title="发送"
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-jade/80 text-ink-950 transition-colors hover:bg-jade disabled:cursor-not-allowed disabled:bg-ink-700 disabled:text-slateblue/40"
              >
                <SendHorizonal size={15} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 终端式状态栏 */}
      <div className="relative z-10 flex h-7 shrink-0 items-center gap-3 border-t border-white/5 bg-ink-950/60 px-4 font-mono text-[10px] text-slateblue/40">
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
          {canChat ? `${models.length} 个可用模型` : '无可用模型'}
          {current ? ` · ${current.display_name || current.model_name}` : ''}
        </span>
      </div>
    </div>
  )
}
