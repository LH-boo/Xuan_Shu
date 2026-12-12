import { useCallback, useEffect, useState } from 'react'
import { ArrowUp, FileCode2, FileText, Folder, Loader2, RefreshCw } from 'lucide-react'
import clsx from 'clsx'

import { api } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import type { WorkspaceEntry, WorkspaceFile, WorkspaceTree } from '@/types'

function formatSize(size: number) {
  if (size <= 0) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

export default function WorkspacePage() {
  const [tree, setTree] = useState<WorkspaceTree | null>(null)
  const [currentPath, setCurrentPath] = useState('')
  const [treeLoading, setTreeLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [file, setFile] = useState<WorkspaceFile | null>(null)
  const [fileLoading, setFileLoading] = useState(false)

  const loadTree = useCallback(async (path: string) => {
    setTreeLoading(true)
    try {
      const query = path ? `?path=${encodeURIComponent(path)}` : ''
      const data = await api.get<WorkspaceTree>(`/workspace/tree${query}`)
      setTree(data)
      setCurrentPath(data.path)
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTreeLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTree('')
  }, [loadTree])

  async function openFile(entry: WorkspaceEntry) {
    setFileLoading(true)
    setError(null)
    try {
      const data = await api.get<WorkspaceFile>(
        `/workspace/file?path=${encodeURIComponent(entry.path)}`,
      )
      setFile(data)
    } catch (err) {
      setFile(null)
      setError((err as Error).message)
    } finally {
      setFileLoading(false)
    }
  }

  function enterDir(entry: WorkspaceEntry) {
    setFile(null)
    void loadTree(entry.path)
  }

  function goUp() {
    if (!currentPath) return
    const parent = currentPath.includes('/')
      ? currentPath.slice(0, currentPath.lastIndexOf('/'))
      : ''
    setFile(null)
    void loadTree(parent)
  }

  const segments = currentPath ? currentPath.split('/') : []

  return (
    <div className="space-y-6">
      <PageHeader
        title="代码工作区"
        subtitle="浏览受限目录内的文件与文本内容，只读预览"
        actions={
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void loadTree(currentPath)}
          >
            <RefreshCw size={15} /> 刷新
          </button>
        }
      />

      {error && (
        <p className="rounded border border-vermilion/30 bg-vermilion/10 px-3 py-2 text-xs text-vermilion">
          {error}
        </p>
      )}

      <div className="flex h-[calc(100vh-13rem)] overflow-hidden rounded-lg border border-subtle bg-ink-800/50">
        <aside className="flex w-64 shrink-0 flex-col border-r border-subtle bg-ink-900/40">
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-subtle/70 px-3">
            <button
              type="button"
              title="返回上级目录"
              onClick={goUp}
              disabled={!currentPath}
              className="rounded p-1 text-slateblue/50 transition-colors hover:bg-ink-700/60 hover:text-parchment disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowUp size={13} />
            </button>
            <p className="min-w-0 flex-1 truncate font-mono text-[10px] text-slateblue/60">
              /{currentPath}
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {treeLoading ? (
              <p className="flex items-center gap-2 px-3 py-3 text-xs text-slateblue/60">
                <Loader2 size={13} className="animate-spin" /> 读取目录…
              </p>
            ) : tree && tree.entries.length > 0 ? (
              tree.entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => (entry.type === 'dir' ? enterDir(entry) : void openFile(entry))}
                  className={clsx(
                    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-ink-700/50',
                    file?.path === entry.path ? 'bg-jade/10 text-parchment' : 'text-slateblue/80',
                  )}
                >
                  {entry.type === 'dir' ? (
                    <Folder size={13} strokeWidth={1.6} className="shrink-0 text-gold-soft/80" />
                  ) : (
                    <FileText size={13} strokeWidth={1.6} className="shrink-0 text-slateblue/60" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  {entry.type === 'file' && (
                    <span className="shrink-0 font-mono text-[9px] text-slateblue/40">
                      {formatSize(entry.size)}
                    </span>
                  )}
                </button>
              ))
            ) : (
              <p className="px-3 py-3 text-xs text-slateblue/40">空目录</p>
            )}
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-subtle/70 px-4">
            <FileCode2 size={13} className="shrink-0 text-slateblue/60" />
            <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-slateblue/70">
              {file ? `/${file.path}` : segments.length > 0 ? `/${currentPath}` : '/'}
            </p>
            {file && (
              <span className="shrink-0 font-mono text-[10px] text-slateblue/45">
                {formatSize(file.size)}
              </span>
            )}
          </div>

          {fileLoading ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-xs text-slateblue/60">
              <Loader2 size={14} className="animate-spin" /> 读取文件…
            </div>
          ) : file ? (
            <pre className="min-h-0 flex-1 overflow-auto px-4 py-3 font-mono text-[12px] leading-6 text-parchment/85">
              {file.content}
            </pre>
          ) : (
            <div className="flex flex-1 items-center justify-center px-6">
              <div className="text-center">
                <FileCode2 size={30} strokeWidth={1.3} className="mx-auto text-slateblue/50" />
                <p className="mt-3 font-serif text-base text-parchment/90">选择左侧文件查看内容</p>
                <p className="mt-1.5 max-w-sm text-sm text-slateblue">
                  目录范围由后端工作区根目录限制，单文件最大预览 512KB。
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
