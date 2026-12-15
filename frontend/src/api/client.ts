const BASE_URL = '/api/v1'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('xuanshu.token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json()
    if (typeof data.detail === 'string') return data.detail
    if (Array.isArray(data.detail)) return data.detail.map((d: { msg: string }) => d.msg).join('；')
  } catch {
    /* 非 JSON 响应，回退到状态码描述 */
  }
  return `请求失败（${response.status}）`
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (import.meta.env.MODE === 'preview') {
    if (init.method && init.method !== 'GET') throw new ApiError(403, '预览模式仅展示示例，不保存更改')
    const { previewData } = await import('./preview')
    return structuredClone(previewData[path] ?? []) as T
  }
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(init.headers ?? {}),
    },
  })

  if (!response.ok) {
    throw new ApiError(response.status, await parseError(response))
  }
  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}
