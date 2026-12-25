import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListChecks, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react'
import clsx from 'clsx'

import { ApiError, api, parseError } from '@/api/client'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import type { Agent, Task, TaskEvent } from '@/types'
import { LocalContext, SaveMemory } from '@/components/LocalContext'

const STATUS_META: Record<string, { label: string; tone: 'jade' | 'gold' | 'vermilion' | 'neutral' }> = {
  pending: { label: '待执行', tone: 'neutral' },
  running: { label: '执行中', tone: 'gold' },
  completed: { label: '已完成', tone: 'jade' },
  failed: { label: '异常', tone: 'vermilion' },
}

const FILTERS = ['all', 'pending', 'running', 'completed', 'failed'] as const
type Filter = (typeof FILTERS)[number]

function formatTime(value?: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function formatDuration(task: Task) {
  if (!task.started_at || !task.finished_at) return '—'
  const ms = new Date(task.finished_at).getTime() - new Date(task.started_at).getTime()
  if (ms < 0) return '—'
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

interface StreamCallbacks {
  onEvent: (type: string, data: Record<string, unknown>) => void
  onError: (detail: string) => void
}

/** 读取任务事件 SSE，事件类型为 status / answer / error，结束时服务端推送 done。 */
async function streamTaskEvents(taskId: number, callbacks: StreamCallbacks, signal: AbortSignal) {
  if (import.meta.env.MODE === 'preview') {
    const { replayTask } = await import('@/api/preview')
    return replayTask(taskId, callbacks.onEvent, signal)
  }
  const token = localStorage.getItem('xuanshu.token')
  const response = await fetch(`/api/v1/tasks/${taskId}/events`, {
    headers: {
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal,
  })
  if (!response.ok) {
    throw new ApiError(response.status, await parseError(response))
  }
  if (!response.body) {
    throw new ApiError(0, '当前环境不支持流式响应')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventName = 'message'
  let dataLines: string[] = []

  const flush = () => {
    if (dataLines.length === 0) return
    const raw = dataLines.join('\n')
    dataLines = []
    const name = eventName
    eventName = 'message'
    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }
    if (name === 'error' && !payload.id) {
      callbacks.onError(String(payload.detail ?? '任务执行失败'))
      return
    }
    callbacks.onEvent(name, payload)
  }

  const consume = (chunk: string) => {
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    flush()
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let index = buffer.indexOf('\n\n')
    while (index >= 0) {
      consume(buffer.slice(0, index))
      buffer = buffer.slice(index + 2)
      index = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim()) consume(buffer)
}

const emptyForm = { agentId: '', title: '', input: '' }

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [filter, setFilter] = useState<Filter>('all')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [creating, setCreating] = useState(false)

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [events, setEvents] = useState<TaskEvent[]>([])
  const [eventStreaming, setEventStreaming] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const selection = useRef(0)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [taskList, agentList] = await Promise.all([
        api.get<Task[]>('/tasks'),
        api.get<Agent[]>('/agents').catch(() => []),
      ])
      setTasks(taskList)
      setAgents(agentList.filter((agent) => agent.enabled))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    return () => { selection.current++; abortRef.current?.abort() }
  }, [load])

  function stopStream() {
    abortRef.current?.abort()
    abortRef.current = null
    setEventStreaming(false)
  }

  const startStream = useCallback((taskId: number) => {
    stopStream()
    const controller = new AbortController()
    abortRef.current = controller
    setEventStreaming(true)
    streamTaskEvents(
      taskId,
      {
        onEvent: (type, data) => {
          if (controller.signal.aborted) return
          if (type === 'done') {
            setSelectedTask((prev) =>
              prev
                ? {
                    ...prev,
                    status: String(data.status ?? prev.status),
                    result: String(data.result ?? prev.result ?? ''),
                    error: String(data.error ?? prev.error ?? ''),
                  }
                : prev,
            )
            setEventStreaming(false)
            void api.get<Task>(`/tasks/${taskId}`).then(task => {
              if (controller.signal.aborted) return
              setSelectedTask(task)
              setTasks(prev => prev.map(t => t.id === task.id ? task : t))
            }).catch(err => { if (!controller.signal.aborted) setError(err.message) })
            return
          }
          setEvents((prev) => [
            ...prev,
            {
              id: Number(data.id ?? prev.length + 1),
              type,
              message: String(data.message ?? ''),
              payload: (data.payload ?? null) as Record<string, unknown> | null,
              created_at: String(data.created_at ?? new Date().toISOString()),
            },
          ])
        },
        onError: (detail) => {
          setError(detail)
          setEventStreaming(false)
        },
      },
      controller.signal,
    )
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') setError((err as Error).message)
      })
      .finally(() => {
        if (abortRef.current === controller) setEventStreaming(false)
      })
  }, [])

  async function openTask(taskId: number) {
    if (selectedId === taskId && eventStreaming) return
    const current = ++selection.current
    stopStream()
    setSelectedId(taskId)
    setSelectedTask(null)
    setEvents([])
    setError(null)
    try {
      const task = await api.get<Task>(`/tasks/${taskId}`)
      if (current !== selection.current) return
      setSelectedTask(task)
      startStream(taskId)
    } catch (err) {
      if (current !== selection.current) return
      setSelectedTask(null)
      setError((err as Error).message)
    }
  }

  async function createTask() {
    if (!form.agentId) {
      setError('请选择执行任务的 Agent')
      return
    }
    if (!form.input.trim()) {
      setError('请填写任务内容')
      return
    }
    setCreating(true)
    setError(null)
    try {
      const task = await api.post<Task>('/tasks', {
        agent_id: Number(form.agentId),
        title: form.title.trim(),
        input: form.input,
      })
      setForm(emptyForm)
      setShowForm(false)
      await load()
      selection.current++
      setSelectedId(task.id)
      setSelectedTask(task)
      setEvents([])
      startStream(task.id)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCreating(false)
    }
  }

  async function removeTask(task: Task) {
    if (!window.confirm(`确认删除任务「${task.title}」？`)) return
    setError(null)
    try {
      await api.delete<void>(`/tasks/${task.id}`)
      setTasks((prev) => prev.filter((item) => item.id !== task.id))
      if (selectedId === task.id) {
        stopStream()
        setSelectedId(null)
        setSelectedTask(null)
        setEvents([])
      }
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const counts = FILTERS.reduce<Record<Filter, number>>((acc, key) => {
    acc[key] = key === 'all' ? tasks.length : tasks.filter((task) => task.status === key).length
    return acc
  }, {} as Record<Filter, number>)

  const visibleTasks = filter === 'all' ? tasks : tasks.filter((task) => task.status === filter)

  return (
    <div className="space-y-6">
      <PageHeader
        title="任务中心"
        subtitle="把任务交给已启用的 Agent 后台执行，实时查看节点事件与结果"
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={() => void load()}>
              <RefreshCw size={15} /> 刷新
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setShowForm((value) => !value)}
            >
              <Plus size={15} /> 新建任务
            </button>
          </>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      {showForm && (
        <div className="panel px-5 py-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label className="label" htmlFor="task-agent">
                执行 Agent
              </label>
              <select
                id="task-agent"
                className="field"
                value={form.agentId}
                onChange={(event) => setForm((prev) => ({ ...prev, agentId: event.target.value }))}
              >
                <option value="">选择 Agent</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
              {agents.length === 0 && (
                <p className="mt-1.5 text-xs text-slateblue/60">
                  没有已启用的 Agent，先前往{' '}
                  <Link to="/agents" className="text-jade-soft hover:text-jade">
                    Agent 工作台
                  </Link>{' '}
                  创建并绑定模型。
                </p>
              )}
            </div>
            <div>
              <label className="label" htmlFor="task-title">
                任务标题（可选）
              </label>
              <input
                id="task-title"
                className="field"
                placeholder="留空则取输入首行"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              />
            </div>
          </div>
          <div className="mt-4">
            <label className="label" htmlFor="task-input">
              任务内容
            </label>
            <div className="mb-2 flex flex-wrap gap-2">
              <LocalContext disabled={creating} insert={text => setForm(prev => ({
                ...prev, input: [prev.input.trimEnd(), text].filter(Boolean).join('\n') + '\n',
              }))} />
            </div>
            <textarea
              id="task-input"
              rows={3}
              className="field resize-none"
              placeholder="描述要交给 Agent 完成的事情…"
              value={form.input}
              onChange={(event) => setForm((prev) => ({ ...prev, input: event.target.value }))}
            />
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
              onClick={() => void createTask()}
              disabled={creating}
            >
              {creating ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              创建并执行
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={clsx(
              'rounded-full border px-3 py-1 text-xs transition-colors',
              filter === key
                ? 'border-jade/40 bg-jade/10 text-jade-soft'
                : 'border-subtle text-slateblue/70 hover:border-jade/30 hover:text-parchment',
            )}
          >
            {key === 'all' ? '全部' : STATUS_META[key].label}
            <span className="ml-1.5 font-mono text-[10px] opacity-60">{counts[key]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取任务…
        </div>
      ) : visibleTasks.length === 0 ? (
        <EmptyState
          icon={<ListChecks size={28} strokeWidth={1.4} />}
          title={tasks.length === 0 ? '还没有任务' : '该状态下暂无任务'}
          description="新建任务后，Agent 会在后台调用模型执行，事件与结果实时回传。"
          action={
            tasks.length === 0 ? (
              <button type="button" className="btn-primary" onClick={() => setShowForm(true)}>
                <Plus size={15} /> 创建第一个任务
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="panel divide-y divide-subtle/60">
            {visibleTasks.map((task) => {
              const meta = STATUS_META[task.status] ?? STATUS_META.pending
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => void openTask(task.id)}
                  className={clsx(
                    'flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-ink-700/40',
                    selectedId === task.id && 'bg-jade/5',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-parchment">{task.title || `任务 #${task.id}`}</p>
                    <p className="mt-1 truncate text-xs text-slateblue/70">{task.input}</p>
                    <p className="mt-1.5 font-mono text-[10px] text-slateblue/45">
                      #{task.id} · {formatTime(task.created_at)} · 耗时 {formatDuration(task)}
                    </p>
                  </div>
                  <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                </button>
              )
            })}
          </div>

          <div className="panel h-fit">
            {selectedTask ? (
              <>
                <div className="panel-header">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-parchment">
                      {selectedTask.title || `任务 #${selectedTask.id}`}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slateblue/50">
                      #{selectedTask.id} · Agent #
                      {agents.find((agent) => agent.id === selectedTask.agent_id)?.name ??
                        selectedTask.agent_id}
                    </p>
                  </div>
                  <StatusPill tone={(STATUS_META[selectedTask.status] ?? STATUS_META.pending).tone}>
                    {(STATUS_META[selectedTask.status] ?? STATUS_META.pending).label}
                  </StatusPill>
                </div>
                <div className="space-y-4 px-5 py-4 text-xs">
                  <div>
                    <p className="text-slateblue/60">任务输入</p>
                    <p className="mt-1 whitespace-pre-wrap text-parchment/85">{selectedTask.input}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-slateblue/60">
                    <span>创建：{formatTime(selectedTask.created_at)}</span>
                    <span>耗时：{formatDuration(selectedTask)}</span>
                  </div>

                  {selectedTask.error && (
                    <div className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-vermilion">
                      {selectedTask.error}
                    </div>
                  )}

                  {selectedTask.result && (
                    <div>
                      <p className="text-slateblue/60">执行结果</p>
                      <p className="mt-1 whitespace-pre-wrap text-parchment/90">
                        {selectedTask.result}
                      </p>
                      <SaveMemory key={selectedTask.id} title={selectedTask.title || '任务结果'} content={selectedTask.result} tag="任务" />
                    </div>
                  )}

                  <div>
                    <p className="flex items-center gap-2 text-slateblue/60">
                      节点事件
                      {eventStreaming && <Loader2 size={11} className="animate-spin" />}
                    </p>
                    <div className="mt-1.5 max-h-52 space-y-1 overflow-y-auto rounded border border-subtle/70 bg-ink-900/50 px-2.5 py-2 font-mono text-[10px] leading-5 text-slateblue/70">
                      {events.length === 0 ? (
                        <p className="text-slateblue/40">暂无事件</p>
                      ) : (
                        events.map((event) => (
                          <p key={`${event.id}-${event.type}`}>
                            <span className="text-jade-soft/80">[{event.type}]</span>{' '}
                            {event.message}
                          </p>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-3">
                    {!showForm && (
                      <button type="button" className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => {
                        setForm({
                          title: selectedTask.title,
                          agentId: agents.some(a => a.id === selectedTask.agent_id) ? String(selectedTask.agent_id) : '',
                          input: selectedTask.input,
                        })
                        setShowForm(true)
                        requestAnimationFrame(() => document.getElementById('task-input')?.focus())
                      }}>复制为新任务</button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs hover:border-vermilion/40 hover:text-vermilion"
                      onClick={() => void removeTask(selectedTask)}
                      disabled={selectedTask.status === 'pending' || selectedTask.status === 'running'}
                    >
                      <Trash2 size={13} /> 删除任务
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="px-5 py-10 text-center text-xs text-slateblue/45">
                选择左侧任务查看执行详情与节点事件
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
