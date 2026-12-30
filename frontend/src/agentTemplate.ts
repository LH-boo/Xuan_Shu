import { emptyAgentForm } from '@/components/AgentForm'
import type { Agent, Skill } from '@/types'

export function exportAgent(agent: Agent, skills: Skill[]) {
  const names = agent.skill_ids.map(id => skills.find(skill => skill.id === id)?.name)
  if (names.some(name => !name)) throw new Error('技能列表不完整，请刷新后再导出')
  const data = {
    format: 'xuanshu-agent-v1',
    name: agent.name,
    description: agent.description,
    system_prompt: agent.system_prompt,
    skill_limit: agent.skill_limit ?? null,
    skills: names,
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.download = `agent-${agent.id}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export async function importAgent(file: File, skills: Skill[]) {
  if (file.size > 512000) throw new Error('配置文件超过 500 KB')
  const data = JSON.parse(await file.text())
  const valid = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
  if (data?.format !== 'xuanshu-agent-v1' || !valid(data.name, 100) || !data.name.trim()
    || !valid(data.description, 500) || !valid(data.system_prompt, 20000)
    || !Array.isArray(data.skills) || !data.skills.every((name: unknown) => valid(name, 100))
    || (data.skill_limit !== null && (!Number.isInteger(data.skill_limit)
      || data.skill_limit < 0 || data.skill_limit > 2147483647))) {
    throw new Error('Agent 配置无效，请选择玄枢导出的 JSON 文件')
  }
  // IDs, model endpoints and tool permissions must never travel between workspaces.
  const names = new Set<string>(data.skills)
  const matched = skills.filter(skill => names.has(skill.name))
  const missing = [...names].filter(name => !matched.some(skill => skill.name === name))
  return {
    missing,
    form: {
      ...emptyAgentForm,
      name: data.name,
      description: data.description,
      system_prompt: data.system_prompt,
      skill_limit: data.skill_limit?.toString() ?? '',
      skill_ids: matched.map(skill => skill.id),
    },
  }
}
