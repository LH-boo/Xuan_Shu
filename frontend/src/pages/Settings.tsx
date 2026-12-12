import { useEffect, useState } from 'react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'
import { useAuthStore } from '@/stores/auth'
import type { User } from '@/types'

const levels = ['初入玄门', '炼气', '筑基', '金丹', '元婴', '化神', '渡劫', '飞升']

type Notice = { tone: 'ok' | 'err'; text: string } | null

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileNotice, setProfileNotice] = useState<Notice>(null)

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null)

  useEffect(() => {
    if (!user) return
    setUsername(user.username)
    setEmail(user.email)
  }, [user?.id])

  async function handleProfile(event: React.FormEvent) {
    event.preventDefault()
    setProfileBusy(true)
    setProfileNotice(null)
    try {
      const updated = await api.patch<User>('/users/me', { username, email })
      setUser(updated)
      setProfileNotice({ tone: 'ok', text: '资料已更新' })
    } catch (error) {
      setProfileNotice({ tone: 'err', text: (error as Error).message })
    } finally {
      setProfileBusy(false)
    }
  }

  async function handlePassword(event: React.FormEvent) {
    event.preventDefault()
    setPasswordNotice(null)
    if (newPassword !== confirmPassword) {
      setPasswordNotice({ tone: 'err', text: '两次输入的新密码不一致' })
      return
    }
    setPasswordBusy(true)
    try {
      await api.post<void>('/users/me/password', {
        old_password: oldPassword,
        new_password: newPassword,
      })
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordNotice({ tone: 'ok', text: '密码已更新，下次登录请使用新密码' })
    } catch (error) {
      setPasswordNotice({ tone: 'err', text: (error as Error).message })
    } finally {
      setPasswordBusy(false)
    }
  }

  const roleLabel = user?.role === 'admin' ? '管理员' : '普通用户'

  return (
    <div className="space-y-6">
      <PageHeader title="个人设置" subtitle="账号资料、登录密码与成长进度" />

      <div className="grid gap-4 lg:grid-cols-2">
        <form className="panel" onSubmit={handleProfile}>
          <div className="panel-header">
            <p className="text-sm text-parchment">账号资料</p>
            <StatusPill tone={user?.role === 'admin' ? 'gold' : 'neutral'}>{roleLabel}</StatusPill>
          </div>
          <div className="space-y-4 px-5 py-5">
            <div>
              <label className="label" htmlFor="username">
                用户名
              </label>
              <input
                id="username"
                className="field"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={3}
                maxLength={64}
                required
                disabled={!user}
              />
            </div>
            <div>
              <label className="label" htmlFor="email">
                邮箱
              </label>
              <input
                id="email"
                type="email"
                className="field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={!user}
              />
            </div>
            <div className="flex justify-between text-xs text-slateblue">
              <span>用户 ID</span>
              <span className="font-mono text-slateblue/70">{user?.id ?? '—'}</span>
            </div>
            <div className="flex justify-between text-xs text-slateblue">
              <span>注册时间</span>
              <span className="text-slateblue/70">
                {user?.created_at ? new Date(user.created_at).toLocaleString('zh-CN') : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              {profileNotice ? (
                <p
                  className={clsx(
                    'text-xs',
                    profileNotice.tone === 'ok' ? 'text-pine' : 'text-vermilion',
                  )}
                >
                  {profileNotice.text}
                </p>
              ) : (
                <span />
              )}
              <button type="submit" className="btn-primary px-4 py-1.5 text-xs" disabled={profileBusy}>
                {profileBusy ? '保存中…' : '保存资料'}
              </button>
            </div>
          </div>
        </form>

        <form className="panel" onSubmit={handlePassword}>
          <div className="panel-header">
            <p className="text-sm text-parchment">修改密码</p>
            <StatusPill tone="neutral">至少 8 位</StatusPill>
          </div>
          <div className="space-y-4 px-5 py-5">
            <div>
              <label className="label" htmlFor="old-password">
                原密码
              </label>
              <input
                id="old-password"
                type="password"
                className="field"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                required
                autoComplete="current-password"
                disabled={!user}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-password">
                新密码
              </label>
              <input
                id="new-password"
                type="password"
                className="field"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                maxLength={72}
                required
                autoComplete="new-password"
                disabled={!user}
              />
            </div>
            <div>
              <label className="label" htmlFor="confirm-password">
                确认新密码
              </label>
              <input
                id="confirm-password"
                type="password"
                className="field"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                maxLength={72}
                required
                autoComplete="new-password"
                disabled={!user}
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              {passwordNotice ? (
                <p
                  className={clsx(
                    'text-xs',
                    passwordNotice.tone === 'ok' ? 'text-pine' : 'text-vermilion',
                  )}
                >
                  {passwordNotice.text}
                </p>
              ) : (
                <span />
              )}
              <button
                type="submit"
                className="btn-ghost px-4 py-1.5 text-xs"
                disabled={passwordBusy}
              >
                {passwordBusy ? '提交中…' : '修改密码'}
              </button>
            </div>
          </div>
        </form>

        <div className="panel lg:col-span-2">
          <div className="panel-header">
            <p className="text-sm text-parchment">成长进度</p>
            <StatusPill tone="gold">阶段六</StatusPill>
          </div>
          <div className="px-5 py-5">
            <div className="flex items-end justify-between">
              <p className="font-serif text-lg text-parchment">初入玄门</p>
              <p className="font-mono text-xs text-slateblue">0 EXP</p>
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-ink-600">
              <div className="h-1.5 w-1/12 rounded-full bg-jade/70" />
            </div>
            <div className="mt-5 flex flex-wrap gap-1.5">
              {levels.map((level, index) => (
                <span
                  key={level}
                  className={
                    index === 0
                      ? 'rounded border border-jade/30 bg-jade/10 px-2 py-0.5 text-[11px] text-jade-soft'
                      : 'rounded border border-subtle px-2 py-0.5 text-[11px] text-slateblue/50'
                  }
                >
                  {level}
                </span>
              ))}
            </div>
            <p className="mt-4 text-xs leading-6 text-slateblue/70">
              经验来自有效任务、Agent 创建与技能使用，不以消息数量计。
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
