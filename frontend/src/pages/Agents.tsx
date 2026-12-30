import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bot, Loader2, Pencil, Plus, Power, Trash2 } from 'lucide-react'

import { api } from '@/api/client'
import { AgentForm, emptyAgentForm, type AgentFormValues } from '@/components/AgentForm'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import type { Agent, ModelInfo, Skill } from '@/types'

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  const [models, setModels] = useState<ModelInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<AgentFormValues>(emptyAgentForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [agentList, skillList, modelList] = await Promise.all([
        api.get<Agent[]>('/agents'),
        api.get<Skill[]>('/skills').catch(() => []),
        api.get<ModelInfo[]>('/models/available').catch(() => []),
      ])
      setAgents(agentList)
      setSkills(skillList)
      setModels(modelList)
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function modelName(modelId: number | null) {
    if (modelId === null) return '跟随对话模型'
    const model = models.find((item) => item.id === modelId)
    return model ? model.display_name || model.model_name : `模型 #${modelId}`
  }

  async function handleCreate() {
    if (!form.name.trim()) {
      setError('请填写 Agent 名称')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api.post<Agent>('/agents', {
        name: form.name.trim(),
        description: form.description,
        system_prompt: form.system_prompt,
        model_id: form.model_id ? Number(form.model_id) : null,
        enabled: form.enabled,
        tool_ids: form.tool_ids,
        skill_ids: form.skill_ids,
        skill_limit: form.skill_limit === '' ? null : Number(form.skill_limit),
      })
      setForm(emptyAgentForm)
      setShowForm(false)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleAgent(agent: Agent) {
    setBusyId(agent.id)
    setError(null)
    try {
      const updated = await api.patch<Agent>(`/agents/${agent.id}`, { enabled: !agent.enabled })
      setAgents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function removeAgent(agent: Agent) {
    if (!window.confirm(`确认删除 Agent「${agent.name}」？`)) return
    setBusyId(agent.id)
    setError(null)
    try {
      await api.delete<void>(`/agents/${agent.id}`)
      setAgents((prev) => prev.filter((item) => item.id !== agent.id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent 工作台"
        subtitle="配置系统提示词、模型与技能，形成可复用的执行体"
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setForm(emptyAgentForm)
              setShowForm((v) => !v)
            }}
          >
            <Plus size={15} /> 创建 Agent
          </button>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      {showForm && (
        <AgentForm
          values={form}
          models={models}
          skills={skills}
          saving={saving}
          submitLabel="创建"
          onChange={setForm}
          onSubmit={handleCreate}
          onCancel={() => {
            setForm(emptyAgentForm)
            setShowForm(false)
          }}
        />
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取 Agent 列表…
        </div>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={<Bot size={28} strokeWidth={1.4} />}
          title="还没有创建 Agent"
          description="创建 Agent 后可绑定模型与技能，让对话与任务复用同一套设定。"
          action={
            <button type="button" className="btn-primary" onClick={() => setShowForm(true)}>
              <Plus size={15} /> 创建第一个 Agent
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {agents.map((agent) => (
            <div key={agent.id} className="panel">
              <div className="panel-header">
                <div className="min-w-0">
                  <p className="truncate text-sm text-parchment">{agent.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slateblue">
                    {agent.description || '暂无简介'}
                  </p>
                </div>
                <StatusPill tone={agent.enabled ? 'jade' : 'neutral'}>
                  {agent.enabled ? '启用中' : '已停用'}
                </StatusPill>
              </div>
              <div className="space-y-3 px-5 py-4 text-xs">
                <div className="flex justify-between text-slateblue">
                  <span>模型</span>
                  <span className="font-mono text-parchment/80">{modelName(agent.model_id)}</span>
                </div>
                <div className="flex justify-between text-slateblue">
                  <span>技能 {agent.skill_ids.length}{agent.skill_limit != null && ` / ${agent.skill_limit}`}</span>
                  <span className="text-parchment/80">
                    {agent.skill_ids.length === 0
                      ? '未绑定'
                      : agent.skill_ids
                          .map((id) => skills.find((skill) => skill.id === id)?.name ?? `#${id}`)
                          .join('、')}
                  </span>
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-3">
                  {agent.enabled && (
                    <Link to={`/chat?agent=${agent.id}`} className="btn-ghost px-2.5 py-1.5 text-xs">
                      开始对话
                    </Link>
                  )}
                  <Link
                    to={`/agents/${agent.id}`}
                    className="btn-ghost px-2.5 py-1.5 text-xs"
                  >
                    <Pencil size={13} /> 编辑
                  </Link>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5 text-xs"
                    onClick={() => toggleAgent(agent)}
                    disabled={busyId === agent.id}
                  >
                    {busyId === agent.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Power size={13} />
                    )}
                    {agent.enabled ? '停用' : '启用'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5 text-xs hover:border-vermilion/40 hover:text-vermilion"
                    onClick={() => removeAgent(agent)}
                    disabled={busyId === agent.id}
                  >
                    <Trash2 size={13} /> 删除
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
