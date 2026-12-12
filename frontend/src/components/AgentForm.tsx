import { Loader2 } from 'lucide-react'

import type { ModelInfo, Skill } from '@/types'

export interface AgentFormValues {
  name: string
  description: string
  system_prompt: string
  model_id: string
  enabled: boolean
  skill_ids: number[]
}

export const emptyAgentForm: AgentFormValues = {
  name: '',
  description: '',
  system_prompt: '',
  model_id: '',
  enabled: true,
  skill_ids: [],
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
        onSubmit()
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
        <label className="label">绑定技能</label>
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
                  onChange={() => toggleSkill(skill.id)}
                />
                <span className="min-w-0">
                  <span className="block text-parchment/90">{skill.name}</span>
                  {skill.description && (
                    <span className="block truncate text-slateblue">{skill.description}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}
        <p className="mt-1.5 text-xs text-slateblue/60">
          已启用技能的内容会在对话时追加到系统提示词中。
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
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : null}
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
