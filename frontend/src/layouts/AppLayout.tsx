import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bot,
  Boxes,
  BrainCircuit,
  ChevronsLeft,
  ChevronsRight,
  Code2,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessagesSquare,
  Plug,
  Settings,
  Sparkles,
} from 'lucide-react'
import clsx from 'clsx'

import { useAuthStore } from '@/stores/auth'

// 顶层两项为高频入口，其余按用途分组，与参考稿的窄侧栏结构一致
const navGroups = [
  {
    label: '',
    items: [
      { to: '/chat', label: '对话模式', icon: MessagesSquare },
      { to: '/agents', label: 'Agent 管理', icon: Bot },
    ],
  },
  {
    label: '工作区',
    items: [
      { to: '/dashboard', label: '工作台', icon: LayoutDashboard },
      { to: '/workspace', label: '代码工作区', icon: Code2 },
      { to: '/tasks', label: '任务中心', icon: ListChecks },
    ],
  },
  {
    label: '技能与工具',
    items: [
      { to: '/skills', label: 'Skills', icon: Sparkles },
      { to: '/mcp', label: 'MCP 工具', icon: Plug },
      { to: '/memory', label: '记忆中心', icon: BrainCircuit },
    ],
  },
  {
    label: '模型与账户',
    items: [
      { to: '/models', label: '模型广场', icon: Boxes },
      { to: '/settings/api', label: 'API 管理', icon: KeyRound },
      { to: '/settings', label: '个人设置', icon: Settings },
    ],
  },
]

const titles: Record<string, string> = {
  '/dashboard': '工作台',
  '/chat': '对话模式',
  '/agents': 'Agent 工作台',
  '/tasks': '任务中心',
  '/workspace': '代码工作区',
  '/skills': 'Skills 技能库',
  '/mcp': 'MCP 工具中心',
  '/memory': '记忆中心',
  '/models': '模型广场',
  '/settings/api': 'API 管理',
  '/settings': '个人设置',
}

export function AppLayout() {
  const { user, restore, logout } = useAuthStore()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 768)

  useEffect(() => {
    if (!user) void restore()
  }, [user, restore])

  const title =
    titles[location.pathname] ??
    (location.pathname.startsWith('/agents/') ? 'Agent 详情' : '玄枢')
  // 对话页为全幅沉浸式布局，自带顶栏，使用自定义背景
  const immersive = location.pathname === '/chat'

  return (
    <div className="relative z-10 flex h-full">
      <aside
        className={clsx(
          'flex shrink-0 flex-col border-r border-subtle bg-ink-900/80 transition-[width] duration-200',
          collapsed ? 'w-16' : 'w-52',
        )}
      >
        <div
          className={clsx(
            'flex items-center gap-2 px-3 py-4',
            collapsed && 'flex-col gap-2 px-2',
          )}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gold/40 bg-ink-800 font-serif text-base text-gold">
            玄
          </div>
          {!collapsed && (
            <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
              <p className="truncate font-serif text-[15px] tracking-wider text-parchment">玄枢</p>
              <p className="shrink-0 text-[10px] tracking-wider text-slateblue/50">v0.9.9</p>
            </div>
          )}
          {!collapsed && (
            <button
              type="button"
              title="收起侧栏"
              onClick={() => setCollapsed(true)}
              className="rounded p-1 text-slateblue/50 hover:bg-ink-700 hover:text-parchment"
            >
              <ChevronsLeft size={14} strokeWidth={1.6} />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            type="button"
            title="展开侧栏"
            onClick={() => setCollapsed(false)}
            className="mx-auto mb-2 rounded p-1 text-slateblue/50 hover:bg-ink-700 hover:text-parchment"
          >
            <ChevronsRight size={14} strokeWidth={1.6} />
          </button>
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-3">
          {navGroups.map((group) => (
            <div key={group.label || 'top'}>
              {group.label && !collapsed && (
                <p className="mb-1 px-2 text-[10px] tracking-[0.22em] text-slateblue/40">
                  {group.label}
                </p>
              )}
              {group.label && collapsed && <div className="mx-2 mb-2 h-px bg-subtle/60" />}
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/settings'}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      clsx(
                        'flex items-center gap-2.5 rounded-md border px-2.5 py-[7px] text-[13px] transition-colors',
                        collapsed && 'justify-center px-0',
                        isActive
                          ? 'border-jade/25 bg-gradient-to-r from-jade/20 via-jade/5 to-transparent text-parchment'
                          : 'border-transparent text-slateblue/90 hover:bg-ink-700/50 hover:text-parchment',
                      )
                    }
                  >
                    <Icon size={15} strokeWidth={1.5} className="shrink-0" />
                    {!collapsed && <span className="truncate">{label}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className={clsx('border-t border-subtle px-3 py-3', collapsed && 'px-2')}>
          <div className={clsx('flex items-center gap-2', collapsed && 'flex-col gap-2')}>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-subtle bg-ink-700 text-[11px] text-jade-soft">
              {user?.username?.slice(0, 1).toUpperCase() ?? '·'}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] text-parchment">{user?.username ?? '未登录'}</p>
                <p className="truncate text-[10px] text-slateblue/60">{user?.role ?? '—'}</p>
              </div>
            )}
            <button
              type="button"
              title="退出登录"
              onClick={() => {
                logout()
                navigate('/login')
              }}
              className="rounded p-1.5 text-slateblue/60 hover:bg-ink-700 hover:text-vermilion"
            >
              <LogOut size={14} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!immersive && (
          <header className="flex h-12 shrink-0 items-center justify-between border-b border-subtle bg-ink-900/60 px-5">
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-slateblue/50">玄枢</span>
              <span className="text-slateblue/25">/</span>
              <span className="text-parchment">{title}</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slateblue/60">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-pine" />
                {import.meta.env.MODE === 'preview' ? '本地演示' : '已登录'}
              </span>
            </div>
          </header>
        )}

        {import.meta.env.MODE === 'preview' && (
          <div className="flex shrink-0 items-center justify-center gap-3 border-b border-gold/20 bg-gold/5 py-1.5 text-xs text-gold">
            <span>模拟演示 · 刷新后重置</span>
            <button className="underline underline-offset-2" onClick={() => window.location.reload()}>重置演示</button>
          </div>
        )}
        <main
          className={clsx(
            'min-h-0 flex-1',
            immersive ? 'overflow-hidden' : 'overflow-y-auto px-6 py-6',
          )}
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
