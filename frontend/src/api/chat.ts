import { ApiError, parseError } from '@/api/client'

const BASE_URL = '/api/v1'

export interface StreamCallbacks {
  onExecution?: (steps: string[]) => void
  onMeta?: (data: { conversation_id: number }) => void
  onUsage?: (usage: Record<string, unknown>) => void
  onCompression?: (value: Record<string, unknown>) => void
  onDelta?: (data: { content: string }) => void
  onDone?: (data: { message_id: number }) => void
  onError?: (detail: string) => void
}

export interface StreamChatBody {
  conversation_id?: number
  model_id?: number
  agent_id?: number | null
  content: string
}

/**
 * 调用 /chat/stream 并按 SSE 事件回调。
 * 服务端事件：meta -> delta* -> done，异常时为 error。
 */
export async function streamChat(
  body: StreamChatBody,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  if (import.meta.env.MODE === 'preview') {
    const { previewChat } = await import('./preview')
    return previewChat(body, callbacks)
  }
  const token = localStorage.getItem('xuanshu.token')
  const response = await fetch(`${BASE_URL}/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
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
  let finished = false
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

    if (name === 'meta') {
      callbacks.onMeta?.(payload as { conversation_id: number })
    } else if (name === 'execution' && Array.isArray(payload.steps)) {
      callbacks.onExecution?.(payload.steps as string[])
    } else if (name === 'usage') {
      callbacks.onUsage?.(payload)
    } else if (name === 'compression') {
      callbacks.onCompression?.(payload)
    } else if (name === 'delta') {
      callbacks.onDelta?.(payload as { content: string })
    } else if (name === 'done') {
      finished = true
      callbacks.onDone?.(payload as { message_id: number })
    } else if (name === 'error') {
      finished = true
      callbacks.onError?.(String(payload.detail ?? '模型调用失败'))
    }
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
  if (!finished) throw new ApiError(0, '对话连接提前中断，请重新打开会话查看已保存内容。')
}
