import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { useAuthStore } from '@/stores/auth'

type Mode = 'login' | 'register'

export default function LoginPage() {
  const preview = import.meta.env.MODE === 'preview'
  const { token, login, register } = useAuthStore()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (token) return <Navigate to="/chat" replace />

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (preview) {
      const { guest } = await import('@/api/preview')
      useAuthStore.setState({ token: 'preview', user: { ...guest } })
      navigate('/dashboard', { replace: true })
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      if (mode === 'register') {
        await register(username, email, password)
        await login(username, password)
      } else {
        await login(username, password)
      }
      navigate('/chat', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative z-10 grid h-full lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between border-r border-subtle bg-ink-900/60 p-12 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded border border-gold/40 font-serif text-xl text-gold">
            玄
          </div>
          <div>
            <p className="font-serif text-lg tracking-[0.3em] text-parchment">玄枢</p>
            <p className="text-[11px] tracking-[0.25em] text-slateblue/60">XUANSHU AI HARNESS</p>
          </div>
        </div>

        <div className="max-w-md">
          <h1 className="font-serif text-4xl leading-normal tracking-wide text-parchment">
            执枢御器
            <br />
            以驭千模
          </h1>
          <p className="mt-5 text-sm leading-7 text-slateblue">
            一个面向个人开发者与 AI 应用开发者的综合型工作台。对话、Agent 编排、
            工具接入与任务执行，收于一处。
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3 text-xs text-slateblue/70">
            {['模型网关', 'Agent 编排', 'MCP 工具'].map((item) => (
              <div key={item} className="rounded border border-subtle bg-ink-800/50 px-3 py-2.5">
                {item}
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] tracking-widest text-slateblue/40">
          DARK · 中国风 · 工作台
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <p className="font-serif text-xl text-parchment">
            {mode === 'login' ? '登入玄枢' : '开宗立户'}
          </p>
          <p className="mt-1 text-sm text-slateblue">
            {preview ? '前端预览 · 使用示例数据，无需输入账号或密码' : mode === 'login' ? '使用你的账号继续工作' : '创建账号后即可进入工作台'}
          </p>

          <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
            {preview ? (
              <div className="panel space-y-3 p-5 text-sm text-slateblue">
                <p className="text-parchment">体验库存助手的工作流程</p>
                <p>查询库存、查看工具日志，再创建补货任务。所有操作仅使用浏览器内的示例数据。</p>
              </div>
            ) : <>
            <div>
              <label className="label" htmlFor="username">
                用户名
              </label>
              <input
                id="username"
                className="field"
                readOnly={preview} value={preview ? '访客体验' : username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="label" htmlFor="email">
                  邮箱
                </label>
                <input
                  id="email"
                  type="email"
                  className="field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            )}

            <div>
              <label className="label" htmlFor="password">
                密码
              </label>
              <input
                id="password"
                type="password"
                className="field"
                readOnly={preview} value={preview ? 'demo-only' : password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={8}
                required
              />
            </div>

            </>}
            {error && (
              <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
                {error}
              </p>
            )}

            <button type="submit" className="btn-primary w-full" disabled={submitting}>
              {preview ? '进入演示工作台' : submitting ? '处理中…' : mode === 'login' ? '登入' : '注册并登入'}
            </button>
          </form>

          {!preview && <button
            type="button"
            className="mt-6 text-xs text-slateblue hover:text-jade-soft"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login')
              setError(null)
            }}
          >
            {mode === 'login' ? '还没有账号？注册一个' : '已有账号？返回登入'}
          </button>}
        </div>
      </section>
    </div>
  )
}
