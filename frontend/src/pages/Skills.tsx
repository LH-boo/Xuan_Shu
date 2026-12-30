import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Pencil, Plus, Power, Sparkles, Trash2 } from 'lucide-react'

import { api } from '@/api/client'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import type { Skill } from '@/types'

interface SkillForm {
  name: string
  description: string
  content: string
  enabled: boolean
}

const emptyForm: SkillForm = { name: '', description: '', content: '', enabled: true }
const structuredExample = '先用一句话给出结论，再按「问题分析」「建议步骤」「注意事项」分段回答。使用 Markdown 标题和编号列表，重要信息加粗。信息不足时明确指出需要补充的条件。'

export default function SkillsPage() {
  const [params, setParams] = useSearchParams()
  const editId = params.get('edit')
  const [skills, setSkills] = useState<Skill[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Skill | null>(null)
  const [form, setForm] = useState<SkillForm>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSkills(await api.get<Skill[]>('/skills'))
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

  useEffect(() => {
    if (!editId || loading) return
    const skill = skills.find(item => String(item.id) === editId)
    if (skill) openEdit(skill)
    setParams({}, { replace: true })
  }, [editId, loading, skills, setParams])

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setShowForm(true)
  }

  function openEdit(skill: Skill) {
    setEditing(skill)
    setForm({
      name: skill.name,
      description: skill.description,
      content: skill.content,
      enabled: skill.enabled,
    })
    setShowForm(true)
  }

  function closeForm() {
    setEditing(null)
    setForm(emptyForm)
    setShowForm(false)
  }

  async function handleSubmit() {
    if (!form.name.trim()) {
      setError('请填写技能名称')
      return
    }
    setSaving(true)
    setError(null)
    const payload = {
      name: form.name.trim(),
      description: form.description,
      content: form.content,
      enabled: form.enabled,
    }
    try {
      if (editing) {
        await api.patch<Skill>(`/skills/${editing.id}`, payload)
      } else {
        await api.post<Skill>('/skills', payload)
      }
      closeForm()
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleSkill(skill: Skill) {
    if (!skill.enabled && !skill.content.trim()) {
      openEdit(skill)
      setForm(prev => ({ ...prev, enabled: true }))
      return
    }
    setBusyId(skill.id)
    setError(null)
    try {
      const updated = await api.patch<Skill>(`/skills/${skill.id}`, { enabled: !skill.enabled })
      setSkills((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function removeSkill(skill: Skill) {
    if (!window.confirm(`确认删除技能「${skill.name}」？`)) return
    setBusyId(skill.id)
    setError(null)
    try {
      await api.delete<void>(`/skills/${skill.id}`)
      setSkills((prev) => prev.filter((item) => item.id !== skill.id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills 技能库"
        subtitle="沉淀可复用的提示词与工作流，绑定到 Agent 后随对话注入"
        actions={
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus size={15} /> 创建技能
          </button>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void handleSubmit()
          }}
          className="panel space-y-4 px-5 py-5"
        >
          <p className="font-serif text-base text-parchment">{editing ? '编辑技能' : '新建技能'}</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="label">技能名称</label>
              <input
                className="field"
                placeholder="例如 结构化会议纪要"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={100}
                required
              />
            </div>
            <div>
              <label className="label">简介</label>
              <input
                className="field"
                placeholder="一句话说明技能的用途"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={500}
              />
            </div>
          </div>
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="label" htmlFor="skill-content">技能内容</label>
              {!form.content.trim() && (
                <button type="button" className="text-xs text-jade-soft"
                  onClick={() => setForm({ ...form, content: structuredExample })}>
                  填入结构化输出示例
                </button>
              )}
            </div>
            <textarea
              id="skill-content"
              className="field min-h-[160px] resize-y font-mono text-xs leading-6"
              placeholder="写入提示词、步骤或输出规范，绑定 Agent 后注入系统提示词…"
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              maxLength={20000}
            />
            <p className="mt-1 text-xs text-slateblue">模型只会收到技能名称和内容，简介仅供浏览。</p>
            {form.enabled && !form.content.trim() && (
              <p role="alert" className="mt-1 text-xs text-gold-soft">请填写技能内容，或取消启用以保存草稿。</p>
            )}
          </div>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-slateblue">
            <input
              type="checkbox"
              className="accent-jade"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            启用该技能
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={closeForm}>
              取消
            </button>
            <button type="submit" className="btn-primary" disabled={saving || (form.enabled && !form.content.trim())}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : null}
              {editing ? '保存' : '创建'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取技能列表…
        </div>
      ) : skills.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={28} strokeWidth={1.4} />}
          title="技能库为空"
          description="创建技能后可绑定到 Agent，其内容会随系统提示词一起注入对话。"
          action={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> 创建第一个技能
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {skills.map((skill) => (
            <div key={skill.id} className="panel">
              <div className="panel-header">
                <div className="min-w-0">
                  <p className="truncate text-sm text-parchment">{skill.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slateblue">
                    {skill.description || '暂无简介'}
                  </p>
                </div>
                <StatusPill tone={!skill.content.trim() ? 'gold' : skill.enabled ? 'jade' : 'neutral'}>
                  {!skill.content.trim() ? '待补充内容' : skill.enabled ? '启用中' : '已停用'}
                </StatusPill>
              </div>
              <div className="space-y-3 px-5 py-4 text-xs">
                <pre className="max-h-32 overflow-hidden whitespace-pre-wrap break-words rounded border border-subtle bg-ink-900/60 px-3 py-2 font-mono text-[11px] leading-5 text-slateblue">
                  {skill.content || '暂无内容'}
                </pre>
                <div className="flex justify-end gap-2 border-t border-subtle pt-3">
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5 text-xs"
                    onClick={() => openEdit(skill)}
                  >
                    <Pencil size={13} /> 编辑
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5 text-xs"
                    onClick={() => toggleSkill(skill)}
                    disabled={busyId === skill.id}
                  >
                    {busyId === skill.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Power size={13} />
                    )}
                    {skill.enabled ? '停用' : '启用'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5 text-xs hover:border-vermilion/40 hover:text-vermilion"
                    onClick={() => removeSkill(skill)}
                    disabled={busyId === skill.id}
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
