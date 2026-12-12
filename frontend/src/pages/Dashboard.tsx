import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Bot, ListChecks, MessagesSquare, Plug } from 'lucide-react'

import { api } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import { useAuthStore } from '@/stores/auth'
import type { Provider } from '@/types'

const stats = [
  { key: 'conversations', label: '本周会话', value: '—', hint: '阶段二生效' },
  { key: 'tasks', label: '运行中任务', value: '—', hint: '阶段三生效' },
  { key: 'agents', label: 'Agent 数量', value: '—', hint: '阶段三生效' },
]

const quickLinks = [
  { to: '/chat', label: '开始一段对话', desc: '选择模型并进入流式对话', icon: MessagesSquare },
  { to: '/agents', label: '创建 Agent', desc: '配置提示词、模型与工具', icon: Bot },
  { to: '/tasks', label: '查看任务', desc: '跟踪执行节点与日志', icon: ListChecks },
  { to: '/mcp', label: '连接 MCP', desc: '发现并授权外部工具', icon: Plug },
]

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const [providers, setProviders] = useState<Provider[]>([])

  useEffect(() => {
    api
      .get<Provider[]>('/models')
      .then(setProviders)
      .catch(() => setProviders([]))
  }, [])

  const modelCount = providers.reduce((sum, p) => sum + p.models.length, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${user?.username ?? '道友'}，今日安好`}
        subtitle="玄枢工作台概览：模型、会话与任务的统一入口"
        actions={<StatusPill tone="jade">服务正常</StatusPill>}
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel px-5 py-4">
          <p className="text-xs tracking-wide text-slateblue">已接入服务商</p>
          <p className="mt-2 font-mono text-2xl text-parchment">{providers.length}</p>
          <Link to="/models" className="mt-1 inline-flex items-center gap-1 text-xs text-jade-soft hover:underline">
            前往模型广场 <ArrowUpRight size={12} />
          </Link>
        </div>
        <div className="panel px-5 py-4">
          <p className="text-xs tracking-wide text-slateblue">可用模型</p>
          <p className="mt-2 font-mono text-2xl text-parchment">{modelCount}</p>
          <p className="mt-1 text-xs text-slateblue/60">来自已启用的服务商配置</p>
        </div>
        {stats.slice(1).map((stat) => (
          <div key={stat.key} className="panel px-5 py-4">
            <p className="text-xs tracking-wide text-slateblue">{stat.label}</p>
            <p className="mt-2 font-mono text-2xl text-slateblue/50">{stat.value}</p>
            <p className="mt-1 text-xs text-slateblue/50">{stat.hint}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="panel">
          <div className="panel-header">
            <p className="text-sm text-parchment">快捷入口</p>
            <span className="text-xs text-slateblue/50">按阶段逐步解锁</span>
          </div>
          <div className="grid gap-px bg-subtle sm:grid-cols-2">
            {quickLinks.map(({ to, label, desc, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-start gap-3 bg-ink-800/70 px-5 py-4 transition-colors hover:bg-ink-750"
              >
                <span className="mt-0.5 rounded border border-subtle bg-ink-700/60 p-1.5 text-jade-soft">
                  <Icon size={15} strokeWidth={1.6} />
                </span>
                <span>
                  <span className="block text-sm text-parchment group-hover:text-jade-soft">{label}</span>
                  <span className="mt-0.5 block text-xs text-slateblue">{desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <p className="text-sm text-parchment">开发进度</p>
            <span className="text-xs text-slateblue/50">阶段一</span>
          </div>
          <ol className="space-y-3 px-5 py-4 text-sm">
            {[
              ['前后端工程与布局', true],
              ['登录与 JWT 鉴权', true],
              ['模型服务商配置', true],
              ['模型网关与 SSE 对话', false],
              ['Agent 与 LangGraph', false],
              ['MCP 工具中心', false],
            ].map(([label, done]) => (
              <li key={String(label)} className="flex items-center gap-2.5">
                <span
                  className={
                    done
                      ? 'h-1.5 w-1.5 rounded-full bg-pine'
                      : 'h-1.5 w-1.5 rounded-full border border-slateblue/50'
                  }
                />
                <span className={done ? 'text-parchment/90' : 'text-slateblue/60'}>{label}</span>
                {done && <span className="ml-auto text-[11px] text-pine">已完成</span>}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}
