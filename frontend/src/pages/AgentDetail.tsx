import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react'

import { api } from '@/api/client'
import { AgentForm, type AgentFormValues } from '@/components/AgentForm'
import { PageHeader } from '@/components/PageHeader'
import type { Agent, ModelInfo, Skill } from '@/types'

export default function AgentDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const agentId = Number(id)

  const [agent, setAgent] = useState<Agent | null>(null)
  const [skills, setSkills] = useState<Skill[]>([])
  const [models, setModels] = useState<ModelInfo[]>([])
  const [form, setForm] = useState<AgentFormValues | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!Number.isFinite(agentId)) {
      setError('无效的 Agent 编号')
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [agentData, skillList, modelList] = await Promise.all([
        api.get<Agent>(`/agents/${agentId}`),
        api.get<Skill[]>('/skills').catch(() => []),
        api.get<ModelInfo[]>('/models/available').catch(() => []),
      ])
      setAgent(agentData)
      setSkills(skillList)
      setModels(modelList)
      setForm({
        name: agentData.name,
        description: agentData.description,
        system_prompt: agentData.system_prompt,
        model_id: agentData.model_id === null ? '' : String(agentData.model_id),
        enabled: agentData.enabled,
        tool_ids: agentData.tool_ids,
        skill_ids: agentData.skill_ids,
        skill_limit: agentData.skill_limit?.toString() ?? '',
      })
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [agentId])

  useEffect(() => {
    void load()
  }, [load])

  async function handleSave() {
    if (!form) return
    if (!form.name.trim()) {
      setError('请填写 Agent 名称')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await api.patch<Agent>(`/agents/${agentId}`, {
        name: form.name.trim(),
        description: form.description,
        system_prompt: form.system_prompt,
        model_id: form.model_id ? Number(form.model_id) : null,
        enabled: form.enabled,
        tool_ids: form.tool_ids,
        skill_ids: form.skill_ids,
        skill_limit: form.skill_limit === '' ? null : Number(form.skill_limit),
      })
      setAgent(updated)
      setForm({
        name: updated.name,
        description: updated.description,
        system_prompt: updated.system_prompt,
        model_id: updated.model_id === null ? '' : String(updated.model_id),
        enabled: updated.enabled,
        tool_ids: updated.tool_ids,
        skill_ids: updated.skill_ids,
        skill_limit: updated.skill_limit?.toString() ?? '',
      })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!agent) return
    if (!window.confirm(`确认删除 Agent「${agent.name}」？历史会话将保留并解除该 Agent 绑定。`)) return
    try {
      await api.delete<void>(`/agents/${agent.id}`)
      navigate('/agents')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={agent ? agent.name : `Agent #${id}`}
        subtitle="提示词、模型与技能绑定"
        actions={
          <div className="flex items-center gap-2">
            <Link to="/agents" className="btn-ghost">
              <ArrowLeft size={15} /> 返回列表
            </Link>
            {agent && (
              <button
                type="button"
                className="btn-ghost hover:border-vermilion/40 hover:text-vermilion"
                onClick={handleDelete}
              >
                <Trash2 size={15} /> 删除
              </button>
            )}
          </div>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取 Agent 配置…
        </div>
      ) : form ? (
        <AgentForm
          values={form}
          models={models}
          skills={skills}
          saving={saving}
          submitLabel="保存修改"
          onChange={setForm}
          onSubmit={handleSave}
          onCancel={() => navigate('/agents')}
        />
      ) : null}
    </div>
  )
}
