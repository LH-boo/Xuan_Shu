import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Bot, Boxes, BrainCircuit, Code2, KeyRound, ListChecks, MessagesSquare, Plug, Settings, Sparkles } from 'lucide-react'
import { api } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'

const preview = import.meta.env.MODE === 'preview'
const sections = [
  ['对话与执行', [
    ['/chat', MessagesSquare, '对话模式', '流式回复、会话历史、上下文压缩与 Token 用量'],
    ['/agents', Bot, 'Agent 管理', '配置提示词，绑定模型、技能和工具'],
    ['/tasks', ListChecks, '任务中心', '提交任务，跟踪执行事件与结果'],
    ['/workspace', Code2, '代码工作区', '浏览目录与文件内容'],
  ]],
  ['技能与工具', [
    ['/skills', Sparkles, '技能库', '编写、编辑和启停技能'],
    ['/mcp', Plug, 'MCP 工具', '同步工具、试调参数与查看调用日志'],
    ['/memory', BrainCircuit, '记忆中心', '用标签和关键词整理、检索记录'],
  ]],
  ['模型与账户', [
    ['/models', Boxes, '模型广场', '添加服务商、查看模型与测试连接'],
    ['/settings/api', KeyRound, 'API 管理', '查看密钥管理方式与接口说明'],
    ['/settings', Settings, '个人设置', preview ? '编辑访客资料，查看密码设置' : '编辑账户资料与修改密码'],
  ]],
] as const

export default function DashboardPage() {
  const [stats, setStats] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  useEffect(() => {
    api.get<Record<string, number>>('/dashboard/stats').then(setStats).catch(err => setError(err.message))
  }, [])
  const n = (key: string) => stats[key] ?? '—'
  const metrics = [
    ['/chat', '会话', n('conversations'), n('messages') + ' 条消息'],
    ['/agents', 'Agent', n('agents'), n('skills') + ' 项技能 · ' + n('memories') + ' 条记忆'],
    ['/mcp', 'MCP 工具', n('mcp_tools'), n('mcp_servers') + ' 个服务'],
    ['/models', '模型', n('models'), n('providers') + ' 个服务商'],
  ] as const
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="工作台" subtitle={preview ? '从库存巡检开始，体验玄枢的完整工作流程。' : '查看资源、任务状态与常用功能'} />
      {error && <p role="alert" className="text-sm text-vermilion">{error}</p>}
      {preview && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-jade/30 bg-gradient-to-r from-jade/15 to-ink-800 p-5">
          <div>
            <h2 className="font-serif text-xl text-parchment">华东仓 · 库存巡检</h2>
            <p className="mt-2 text-sm leading-6 text-slateblue">使用库存助手查询 HX-1001，再到 MCP 查看调用日志，或在任务中心提交巡检。</p>
          </div>
          <Link to="/chat" className="btn-primary inline-flex items-center gap-2">体验对话 <ArrowUpRight size={16} /></Link>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(([to, label, count, detail]) => (
          <Link key={to} to={to} className="panel p-4 hover:border-jade/50">
            <div className="flex items-center justify-between text-xs text-slateblue">{label}<ArrowUpRight size={14} /></div>
            <p className="my-2 font-mono text-2xl text-parchment">{count}</p>
            <p className="text-xs text-slateblue">{detail}</p>
          </Link>
        ))}
      </div>
      <Link to="/tasks" className="panel flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-xs text-slateblue hover:border-jade/50">
        <span className="text-sm text-parchment">任务状态</span>
        <span>待执行 {n('pending_tasks')}</span><span className="text-gold">执行中 {n('running_tasks')}</span>
        <span className="text-jade-soft">已完成 {n('completed_tasks')}</span><span>异常 {n('failed_tasks')}</span>
        <ArrowUpRight className="ml-auto" size={15} />
      </Link>
      <div className="grid items-start gap-4 xl:grid-cols-3">
        {sections.map(([heading, links]) => (
          <section className="panel" key={heading}>
            <h2 className="panel-header text-sm text-parchment">{heading}</h2>
            {links.map(([to, Icon, label, desc]) => (
              <Link key={to} to={to} className="group flex items-start gap-3 border-b border-subtle px-4 py-3 last:border-0 hover:bg-ink-700/60">
                <Icon size={17} className="mt-1 shrink-0 text-jade-soft" />
                <div><p className="text-sm text-parchment group-hover:text-jade-soft">{label}</p>
                  <p className="mt-1 text-xs leading-5 text-slateblue">{desc}</p></div>
              </Link>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
