import path from 'node:path'
import fs from 'node:fs'
import { BrowserWindow, app, nativeTheme, shell } from 'electron'
import { getDataRoot, hasDataRoot, resourcesDir } from './paths'
import { isPathInside } from './path-utils'
import { logger } from './services/logger'

let mainWindow: BrowserWindow | null = null
let saveTimer: NodeJS.Timeout | null = null

function stateFile(): string | null {
  if (!hasDataRoot()) return null
  return path.join(getDataRoot(), 'CauHinh', 'window.json')
}

interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized?: boolean
}

function loadState(): WindowState | null {
  const file = stateFile()
  if (!file) return null
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as WindowState
  } catch {
    return null
  }
}

function saveState(): void {
  if (!mainWindow) return
  const file = stateFile()
  if (!file) return
  const bounds = mainWindow.getNormalBounds()
  const state: WindowState = {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    maximized: mainWindow.isMaximized()
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(state), 'utf8')
  } catch {
    // ignore persistence errors
  }
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function createMainWindow(): BrowserWindow {
  const saved = loadState()
  nativeTheme.themeSource = 'dark'
  const iconPath = path.join(resourcesDir(), 'icon.ico')

  const window = new BrowserWindow({
    width: saved?.width ?? 1400,
    height: saved?.height ?? 900,
    x: saved?.x,
    y: saved?.y,
    minWidth: 1280,
    minHeight: 760,
    show: false,
    frame: false,
    backgroundColor: '#0E1014',
    title: 'FoodClip',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true
    }
  })

  // Thu nhỏ toàn bộ giao diện xuống 90% cho thoáng mắt khi mở toàn màn hình.
  window.webContents.setZoomFactor(0.9)

  if (saved?.maximized) window.maximize()

  window.once('ready-to-show', () => {
    // Luôn mở toàn màn hình khi khởi động, kể cả lần đầu chưa có trạng thái đã lưu.
    window.maximize()
    window.show()
  })

  window.webContents.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase()
    const ctrl = input.control || input.meta
    if (ctrl && key === 'r') {
      event.preventDefault()
      window.webContents.reloadIgnoringCache()
      return
    }
    if ((!app.isPackaged && key === 'f12') || (!app.isPackaged && ctrl && input.shift && key === 'i')) {
      event.preventDefault()
      window.webContents.toggleDevTools()
    }
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL()
    if (url !== current) event.preventDefault()
  })

  window.on('resize', () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveState, 600)
  })
  window.on('move', () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveState, 600)
  })
  window.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow = window
  logger.info('window', 'Đã tạo cửa sổ chính')
  return window
}

export function focusMainWindow(): void {
  if (!mainWindow) {
    // Chưa tới lúc tạo cửa sổ (app còn đang khởi động): cứ để whenReady tạo cửa sổ
    // bình thường, tránh tạo sớm một cửa sổ trắng không có IPC.
    if (!app.isReady()) return
    createMainWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.show()
  mainWindow.focus()
}

export async function openPathSafe(target: string): Promise<string> {
  if (!hasDataRoot() || !isPathInside(getDataRoot(), target)) {
    return 'Đường dẫn nằm ngoài thư mục dữ liệu'
  }
  return shell.openPath(target)
}
