import { useCallback, useEffect, useState } from 'react'
import { Boxes, Loader2, Plus, Trash2, Zap } from 'lucide-react'

import { api } from '@/api/client'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import type { Provider } from '@/types'

interface TestResult {
  ok: boolean
  latency_ms: number
  detail: string
}

export default function ModelsPage() {
  const [providers, setProviders] = useState<Provider[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', base_url: '', api_key: '', model_name: '' })
  const [error, setError] = useState<string | null>(null)
  const [testing, setTesting] = useState<number | null>(null)
  const [results, setResults] = useState<Record<number, TestResult>>({})
  const [windowModel, setWindowModel] = useState<number | null>(null)
  const [savingWindow, setSavingWindow] = useState(false)

  async function saveWindow(providerId: number, modelId: number, value: number) {
    setSavingWindow(true)
    setError(null)
    try {
      await api.patch(`/models/${providerId}/models/${modelId}`, { context_length: value })
      setWindowModel(null)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSavingWindow(false)
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setProviders(await api.get<Provider[]>('/models'))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      await api.post<Provider>('/models', {
        name: form.name,
        base_url: form.base_url,
        api_key: form.api_key,
        protocol: 'openai',
        models: form.model_name
          ? [{ model_name: form.model_name, display_name: form.model_name }]
          : [],
      })
      setForm({ name: '', base_url: '', api_key: '', model_name: '' })
      setShowForm(false)
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function handleDelete(id: number) {
    if (!window.confirm('删除服务商及其模型后，相关 Agent 和会话将解除模型绑定。历史消息会保留。确认删除？')) return
    setError(null)
    try {
      await api.delete(`/models/${id}`)
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function handleTest(provider: Provider) {
    setTesting(provider.id)
    try {
      const result = await api.post<TestResult>('/models/test', {
        base_url: provider.base_url,
        provider_id: provider.id,
      })
      setResults((prev) => ({ ...prev, [provider.id]: result }))
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [provider.id]: { ok: false, latency_ms: 0, detail: (err as Error).message },
      }))
    } finally {
      setTesting(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="模型广场"
        subtitle="统一接入 OpenAI 兼容服务商，API Key 仅加密保存在后端"
        actions={
          <button type="button" className="btn-primary" onClick={() => setShowForm((v) => !v)}>
            <Plus size={15} /> 添加服务商
          </button>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="panel space-y-4 px-5 py-5">
          <p className="font-serif text-base text-parchment">新增服务商</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="label">服务商名称</label>
              <input
                className="field"
                placeholder="例如 DeepSeek"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">Base URL</label>
              <input
                className="field"
                placeholder="https://api.deepseek.com/v1"
                value={form.base_url}
                onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">API Key</label>
              <input
                className="field"
                type="password"
                disabled={import.meta.env.MODE === 'preview'}
                placeholder={import.meta.env.MODE === 'preview' ? '演示无需密钥' : 'sk-...'}
                value={form.api_key}
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
              />
            </div>
            <div>
              <label className="label">默认模型（可选）</label>
              <input
                className="field"
                placeholder="deepseek-chat"
                value={form.model_name}
                onChange={(e) => setForm({ ...form, model_name: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setShowForm(false)}>
              取消
            </button>
            <button type="submit" className="btn-primary">
              保存
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取服务商配置…
        </div>
      ) : providers.length === 0 ? (
        <EmptyState
          icon={<Boxes size={28} strokeWidth={1.4} />}
          title="还没有接入任何模型服务商"
          description="添加一个 OpenAI 兼容服务商后，模型会自动出现在对话页的模型选择器中。"
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {providers.map((provider) => {
            const result = results[provider.id]
            return (
              <div key={provider.id} className="panel">
                <div className="panel-header">
                  <div>
                    <p className="text-sm text-parchment">{provider.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slateblue/60">{provider.base_url}</p>
                  </div>
                  <StatusPill tone={provider.enabled ? 'jade' : 'neutral'}>
                    {provider.enabled ? '启用中' : '已停用'}
                  </StatusPill>
                </div>
                <div className="space-y-3 px-5 py-4 text-xs">
                  <div className="flex justify-between text-slateblue">
                    <span>协议</span>
                    <span className="font-mono text-parchment/80">{provider.protocol}</span>
                  </div>
                  <div className="flex justify-between text-slateblue">
                    <span>API Key</span>
                    <span className="font-mono text-parchment/80">
                      {provider.api_key_masked || '未配置'}
                    </span>
                  </div>
                  <div>
                    <p className="mb-1.5 text-slateblue">模型</p>
                    <div className="flex flex-wrap gap-1.5">
                      {provider.models.length === 0 ? (
                        <span className="text-slateblue/50">未添加模型</span>
                      ) : (
                        provider.models.map((m) => windowModel === m.id ? (
                          <form key={m.id} className="flex flex-wrap items-center gap-2"
                            onSubmit={event => {
                              event.preventDefault()
                              void saveWindow(provider.id, m.id, Number(new FormData(event.currentTarget).get('tokens')))
                            }}>
                            <label className="flex flex-wrap items-center gap-2">{m.model_name} 窗口长度（Tokens）
                              <input type="number" name="tokens" className="field max-w-32" required
                                min={0} max={2147483647} defaultValue={m.context_length} />
                            </label>
                            <button className="text-jade-soft" disabled={savingWindow}>保存</button>
                            <button type="button" disabled={savingWindow} onClick={() => setWindowModel(null)}>取消</button>
                            <span className="w-full text-slateblue">请按模型实际支持的长度填写，0 表示未知。此设置仅用于显示占比。</span>
                          </form>
                        ) : (
                          <button type="button" disabled={savingWindow}
                            onClick={() => setWindowModel(m.id)}
                            key={m.id}
                            className="rounded border border-subtle bg-ink-700/50 px-2 py-0.5 font-mono text-[11px] text-parchment/80"
                          >
                            {m.model_name} · {m.context_length ? `窗口 ${m.context_length}` : '设置窗口长度'}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {result && (
                    <p
                      className={
                        result.ok
                          ? 'rounded border border-pine/30 bg-pine/10 px-2.5 py-1.5 text-pine'
                          : 'rounded border border-vermilion/30 bg-vermilion/10 px-2.5 py-1.5 text-vermilion'
                      }
                    >
                      {result.ok ? `连接成功 · ${result.latency_ms}ms` : result.detail}
                    </p>
                  )}

                  <div className="flex justify-end gap-2 border-t border-subtle pt-3">
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs"
                      onClick={() => handleTest(provider)}
                      disabled={testing === provider.id}
                    >
                      {testing === provider.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Zap size={13} />
                      )}
                      连通性测试
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1.5 text-xs hover:border-vermilion/40 hover:text-vermilion"
                      onClick={() => handleDelete(provider.id)}
                    >
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
