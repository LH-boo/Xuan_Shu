const { app, BrowserWindow, dialog, shell } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

// 目录约定：frontend/electron/main.cjs -> 项目根 / backend / .venv
const FRONTEND_DIR = path.resolve(__dirname, '..')
const ROOT = path.resolve(FRONTEND_DIR, '..')
const BACKEND_DIR = path.join(ROOT, 'backend')
const API_ORIGIN = 'http://127.0.0.1:8000'
const PORT = 8000

// 开发模式由 npm run desktop 注入 Vite 地址；否则加载后端托管的构建产物
const DEV_URL = process.env.VITE_DEV_SERVER_URL || ''

let backendProcess = null
let mainWindow = null

function pythonCandidates() {
  return [
    path.join(ROOT, '.venv', 'Scripts', 'python.exe'),
    path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe'),
  ]
}

async function isBackendUp() {
  try {
    const res = await fetch(`${API_ORIGIN}/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

async function waitBackend(timeoutMs = 30000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await isBackendUp()) return true
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

async function ensureBackend() {
  // 已有后端在跑（例如自己在终端里起的 --reload）就直接复用
  if (await isBackendUp()) return true

  const python = pythonCandidates().find((item) => fs.existsSync(item)) || 'python'
  backendProcess = spawn(
    python,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(PORT)],
    { cwd: BACKEND_DIR, windowsHide: true, stdio: 'ignore' },
  )
  backendProcess.on('error', (error) => {
    dialog.showErrorBox('后端启动失败', String(error))
  })

  if (await waitBackend()) return true

  dialog.showErrorBox(
    '后端未就绪',
    `无法连接 ${API_ORIGIN}/health。\n\n请先在 backend 目录手动启动：\n..\\.venv\\Scripts\\Activate.ps1\nuvicorn app.main:app --reload`,
  )
  return false
}

function stopBackend() {
  if (!backendProcess) return
  const pid = backendProcess.pid
  backendProcess = null
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
  } else {
    try {
      process.kill(pid)
    } catch {
      /* 进程可能已退出 */
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: '玄枢 XuanShu AI',
    backgroundColor: '#0b1012',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // 外部链接走系统浏览器，窗口本身不跳走
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('did-fail-load', async () => {
    if (await isBackendUp()) {
      void mainWindow.loadURL(DEV_URL || API_ORIGIN)
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(DEV_URL || API_ORIGIN)
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    // 生产预览模式需要先构建好 dist，由 FastAPI 同源托管
    if (!DEV_URL && !fs.existsSync(path.join(FRONTEND_DIR, 'dist', 'index.html'))) {
      dialog.showErrorBox(
        '未找到前端构建产物',
        '请先执行 npm run build，或使用 npm run desktop 以开发模式启动。',
      )
      app.quit()
      return
    }

    const ready = await ensureBackend()
    if (!ready) {
      app.quit()
      return
    }
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', stopBackend)
  app.on('window-all-closed', () => {
    stopBackend()
    if (process.platform !== 'darwin') app.quit()
  })
}
