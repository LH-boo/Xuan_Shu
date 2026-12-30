import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { McpServer } from '@/types'
import { Loader2 } from 'lucide-react'

import type { ModelInfo, Skill } from '@/types'

export interface AgentFormValues {
  name: string
  description: string
  system_prompt: string
  model_id: string
  enabled: boolean
  tool_ids: number[]
  skill_ids: number[]
  skill_limit: string
}

export const emptyAgentForm: AgentFormValues = {
  name: '',
  description: '',
  system_prompt: '',
  model_id: '',
  enabled: true,
  tool_ids: [],
  skill_ids: [],
  skill_limit: '',
}

interface AgentFormProps {
  values: AgentFormValues
  models: ModelInfo[]
  skills: Skill[]
  saving?: boolean
  submitLabel: string
  onChange: (values: AgentFormValues) => void
  onSubmit: () => void
  onCancel: () => void
}

export function AgentForm({
  values,
  models,
  skills,
  saving = false,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: AgentFormProps) {
  const [servers, setServers] = useState<McpServer[]>([])
  const [toolError, setToolError] = useState(false)
  useEffect(() => {
    api.get<McpServer[]>('/mcp/servers').then(setServers).catch(() => setToolError(true))
  }, [])
  const limit = values.skill_limit === '' ? null : Number(values.skill_limit)
  const count = values.skill_ids.length
  const atLimit = limit !== null && count >= limit
  const overLimit = limit !== null && count > limit

  function toggleSkill(skillId: number) {
    const selected = values.skill_ids.includes(skillId)
    onChange({
      ...values,
      skill_ids: selected
        ? values.skill_ids.filter((id) => id !== skillId)
        : [...values.skill_ids, skillId],
    })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!overLimit) onSubmit()
      }}
      className="panel space-y-4 px-5 py-5"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="label">Agent 名称</label>
          <input
            className="field"
            placeholder="例如 代码审阅官"
            value={values.name}
            onChange={(e) => onChange({ ...values, name: e.target.value })}
            maxLength={100}
            required
          />
        </div>
        <div>
          <label className="label">绑定模型（可选）</label>
          <select
            className="field"
            value={values.model_id}
            onChange={(e) => onChange({ ...values, model_id: e.target.value })}
          >
            <option value="">跟随对话选择</option>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.display_name || model.model_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="label">简介</label>
        <input
          className="field"
          placeholder="一句话说明这个 Agent 的用途"
          value={values.description}
          onChange={(e) => onChange({ ...values, description: e.target.value })}
          maxLength={500}
        />
      </div>

      <div>
        <label className="label">系统提示词</label>
        <textarea
          className="field min-h-[140px] resize-y font-mono text-xs leading-6"
          placeholder="描述角色、目标、约束与输出格式…"
          value={values.system_prompt}
          onChange={(e) => onChange({ ...values, system_prompt: e.target.value })}
          maxLength={20000}
        />
      </div>

      <div>
        <label className="label">绑定 MCP 工具</label>
        <p className="mb-2 text-xs text-slateblue">勾选后模型可在对话和后台任务中自动调用。仅选择可信的只读工具。</p>
        {toolError ? <p role="alert">工具列表加载失败，请刷新后再编辑。</p> :
          !servers.some(s => s.tools.length) && <p className="text-xs">请先在 MCP 工具页同步工具。</p>}
        {servers.map(s => s.tools.map(t => {
          const selected = values.tool_ids.includes(t.id)
          const disabled = !s.enabled || !t.enabled
          return <label key={t.id} className="flex items-center gap-2 py-1 text-sm" title={t.description}>
            <input type="checkbox" checked={selected} disabled={disabled && !selected}
              onChange={() => onChange({ ...values, tool_ids: selected
                ? values.tool_ids.filter(id => id !== t.id) : [...values.tool_ids, t.id] })} />
            {s.name} / {t.name} {disabled && '（已停用）'}
          </label>
        }))}
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>绑定技能 · 已选 {count}{limit !== null && ` / ${limit}`}</span>
          <label className="flex items-center gap-2">
            绑定上限
            <input type="number" className="field max-w-28" min={0} max={2147483647}
              step={1} placeholder="不限" value={values.skill_limit}
              onChange={(e) => onChange({ ...values, skill_limit: e.target.value })} />
          </label>
        </div>
        <p className="mb-2 text-xs text-slateblue">留空不限，填 0 禁止绑定。停用的技能仍占名额。</p>
        {overLimit && (
          <p role="alert" className="mb-2 text-xs text-amber-400">
            请取消勾选 {count - limit} 个技能，或调高上限后保存。
          </p>
        )}
        {skills.length === 0 ? (
          <p className="rounded border border-dashed border-subtle px-3 py-2.5 text-xs text-slateblue">
            暂无可用技能，可先到 Skills 技能库创建。
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {skills.map((skill) => (
              <label
                key={skill.id}
                className="flex cursor-pointer items-start gap-2 rounded border border-subtle bg-ink-700/40 px-3 py-2 text-xs"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-jade"
                  checked={values.skill_ids.includes(skill.id)}
                  disabled={atLimit && !values.skill_ids.includes(skill.id)}
                  onChange={() => toggleSkill(skill.id)}
                />
                <span className="min-w-0">
                  <span className="block text-parchment/90">
                    {skill.name}{!skill.enabled ? '（已停用）' : !skill.content.trim() ? '（内容为空）' : ''}
                  </span>
                  {skill.description && (
                    <span className="block truncate text-slateblue">{skill.description}</span>
                  )}
                    <span className="block break-words text-jade-soft">{skill.keywords ? `触发词 · ${skill.keywords}` : '每轮加载'}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <p className="mt-1.5 text-xs text-slateblue/60">
          对话和任务只加载已启用且内容非空的技能。设有触发词时，当前输入须包含其中任意一个词。
        </p>
      </div>

      <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-slateblue">
        <input
          type="checkbox"
          className="accent-jade"
          checked={values.enabled}
          onChange={(e) => onChange({ ...values, enabled: e.target.checked })}
        />
        启用该 Agent
      </label>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="btn-primary" disabled={saving || overLimit}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : null}
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
