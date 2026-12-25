import { useCallback, useEffect, useState } from 'react'
import { BrainCircuit, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import type { MemoryEntry } from '@/types'
import { handover } from '@/examples'

interface MemoryFormValues {
  title: string
  content: string
  tags: string
}

const emptyForm: MemoryFormValues = { title: '', content: '', tags: '' }

function parseTags(value: string) {
  return value
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

export default function MemoryPage() {
  const [entries, setEntries] = useState<MemoryEntry[]>([])
  const [keyword, setKeyword] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<MemoryFormValues>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const load = useCallback(async (search: string) => {
    setLoading(true)
    try {
      const query = search.trim() ? `?keyword=${encodeURIComponent(search.trim())}` : ''
      const data = await api.get<MemoryEntry[]>(`/memory${query}`)
      setEntries(data)
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load('')
  }, [load])

  function search() {
    setAppliedKeyword(keyword)
    void load(keyword)
  }

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setShowForm(true)
  }

  function openEdit(entry: MemoryEntry) {
    setEditingId(entry.id)
    setForm({ title: entry.title, content: entry.content, tags: entry.tags.join(', ') })
    setShowForm(true)
  }

  async function saveEntry() {
    if (!form.content.trim()) {
      setError('请填写记忆内容')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const body = {
        title: form.title.trim(),
        content: form.content,
        tags: parseTags(form.tags),
      }
      if (editingId === null) {
        await api.post<MemoryEntry>('/memory', body)
      } else {
        await api.patch<MemoryEntry>(`/memory/${editingId}`, body)
      }
      setForm(emptyForm)
      setEditingId(null)
      setShowForm(false)
      await load(appliedKeyword)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function removeEntry(entry: MemoryEntry) {
    if (!window.confirm(`确认删除记忆「${entry.title || entry.content.slice(0, 20)}」？`)) return
    setBusyId(entry.id)
    setError(null)
    try {
      await api.delete<void>(`/memory/${entry.id}`)
      setEntries((prev) => prev.filter((item) => item.id !== entry.id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="记忆中心"
        subtitle="沉淀对话记忆与知识片段，支持关键词检索，按用户隔离"
        actions={
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus size={15} /> 新建记忆
          </button>
        }
      />

      {import.meta.env.MODE !== 'preview' && !showForm && !appliedKeyword && !loading &&
        !entries.some(entry => entry.title === handover.title) && (
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm text-parchment">{handover.title} · 记忆示例</h2>
            <p className="mt-2 text-sm leading-6 text-slateblue">{handover.content}</p>
            <p className="mt-2 text-xs text-jade-soft">{handover.tags.join(' · ')}</p>
          </div>
          <button className="btn-primary" disabled={saving} onClick={async () => {
            setSaving(true)
            try {
              await api.post<MemoryEntry>('/memory', handover)
              await load('')
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setSaving(false)
            }
          }}>{saving ? '保存中…' : '保存到我的记忆'}</button>
        </section>
      )}
      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search
            size={14}
            strokeWidth={1.6}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slateblue/45"
          />
          <input
            className="field pl-8"
            placeholder="按标题或内容关键词检索…"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') search()
            }}
          />
        </div>
        <button type="button" className="btn-ghost" onClick={search}>
          检索
        </button>
        {appliedKeyword && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setKeyword('')
              setAppliedKeyword('')
              void load('')
            }}
          >
            清除
          </button>
        )}
      </div>

      {showForm && (
        <div className="panel px-5 py-4">
          <p className="text-sm text-parchment">{editingId === null ? '新建记忆' : '编辑记忆'}</p>
          {editingId === null && (
            <button type="button" className="btn-ghost mt-3 text-xs"
              onClick={() => setForm({ ...handover, tags: handover.tags.join('，') })}>
              填入示例 · 华东仓交接偏好
            </button>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="memory-title">
                标题（可选）
              </label>
              <input
                id="memory-title"
                className="field"
                placeholder="给这段记忆起个名字"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="memory-tags">
                标签（逗号分隔）
              </label>
              <input
                id="memory-tags"
                className="field"
                placeholder="例如 项目, 偏好, 接口"
                value={form.tags}
                onChange={(event) => setForm((prev) => ({ ...prev, tags: event.target.value }))}
              />
            </div>
          </div>
          <div className="mt-4">
            <label className="label" htmlFor="memory-content">
              记忆内容
            </label>
            <textarea
              id="memory-content"
              rows={4}
              className="field resize-none"
              placeholder="记录需要长期保留的事实、约定或知识片段…"
              value={form.content}
              onChange={(event) => setForm((prev) => ({ ...prev, content: event.target.value }))}
            />
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setForm(emptyForm)
                setEditingId(null)
                setShowForm(false)
              }}
            >
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void saveEntry()}
              disabled={saving}
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              {editingId === null ? '创建' : '保存'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slateblue">
          <Loader2 size={16} className="animate-spin" /> 正在读取记忆…
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<BrainCircuit size={28} strokeWidth={1.4} />}
          title={appliedKeyword ? '没有匹配的记忆' : '记忆库还是空的'}
          description={
            appliedKeyword
              ? '换个关键词再试，或清除检索条件查看全部记忆。'
              : '保存一条偏好或工作规则，即可在对话输入框中引用。'
          }
          action={
            !appliedKeyword ? (
              <button type="button" className="btn-primary" onClick={openCreate}>
                <Plus size={15} /> 写入第一条记忆
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {entries.map((entry) => {
            const expanded = expandedId === entry.id
            return (
              <div key={entry.id} className="panel px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-parchment">
                      {entry.title || entry.content.slice(0, 24)}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slateblue/45">
                      #{entry.id} · 更新于 {formatTime(entry.updated_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-[11px]"
                      onClick={() => setExpandedId(expanded ? null : entry.id)}
                    >
                      {expanded ? '收起' : '展开'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-[11px]"
                      onClick={() => openEdit(entry)}
                    >
                      <Pencil size={12} /> 编辑
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-[11px] hover:border-vermilion/40 hover:text-vermilion"
                      onClick={() => void removeEntry(entry)}
                      disabled={busyId === entry.id}
                    >
                      {busyId === entry.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                      删除
                    </button>
                  </div>
                </div>

                <p
                  className={clsx(
                    'mt-2 whitespace-pre-wrap text-xs leading-6 text-slateblue/85',
                    !expanded && 'max-h-24 overflow-hidden',
                  )}
                >
                  {entry.content}
                </p>

                {entry.tags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {entry.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-subtle/80 bg-ink-900/60 px-2 py-0.5 text-[10px] text-slateblue/70"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
