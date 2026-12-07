import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  DATA_FOLDERS,
  DEFAULT_DATA_ROOT,
  PACKAGE_NAME,
  PROJECT_FOLDERS
} from '@shared/constants'
import {
  pointerFileFor,
  resolveDataRoot,
  writePointerFile
} from './path-utils'

export interface BootPaths {
  appDataDir: string
  pointerFile: string
  dataRoot: string | null
  needsSetup: boolean
  source: string
}

let bootPaths: BootPaths | null = null

export function ensureFolderSafe(dir: string): string {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * Must run before app.whenReady(). Redirects Electron's writable paths to the
 * data root so that heavy data never lands on drive C.
 */
export function bootstrapPaths(): BootPaths {
  const appDataDir = app.getPath('appData')
  const pointerFile = pointerFileFor(appDataDir)
  const resolved = resolveDataRoot({
    appDataDir,
    envRoot: process.env.FOODTOOL_DATA_ROOT ?? null,
    preferredRoot: DEFAULT_DATA_ROOT
  })

  const dataRoot = resolved.root
  if (dataRoot) {
    ensureFolderSafe(dataRoot)
    for (const folder of DATA_FOLDERS) ensureFolderSafe(path.join(dataRoot, folder))
    writePointerFile(pointerFile, dataRoot)
    app.setPath('userData', path.join(dataRoot, 'DuLieuApp'))
    app.setPath('sessionData', path.join(dataRoot, 'DuLieuApp', 'session'))
    app.setPath('temp', path.join(dataRoot, 'TamThoi'))
    app.setPath('logs', path.join(dataRoot, 'NhatKy'))
    app.setPath('crashDumps', path.join(dataRoot, 'NhatKy', 'crash'))
    process.env.TEMP = path.join(dataRoot, 'TamThoi')
    process.env.TMP = path.join(dataRoot, 'TamThoi')
  } else {
    // Chưa có ổ E: dùng chỗ tạm trên C cho tới khi người dùng chọn thư mục.
    const fallback = path.join(appDataDir, PACKAGE_NAME)
    ensureFolderSafe(fallback)
    app.setPath('userData', fallback)
  }

  app.setAppUserModelId('com.foodtool.app')
  bootPaths = {
    appDataDir,
    pointerFile,
    dataRoot,
    needsSetup: resolved.needsSetup,
    source: resolved.source
  }
  return bootPaths
}

export function getBootPaths(): BootPaths {
  if (!bootPaths) throw new Error('Chưa khởi tạo đường dẫn')
  return bootPaths
}

export function getDataRoot(): string {
  const root = bootPaths?.dataRoot
  if (!root) throw new Error('Chưa chọn thư mục dữ liệu')
  return root
}

export function hasDataRoot(): boolean {
  return Boolean(bootPaths?.dataRoot)
}

export function ensureProjectFolders(projectDir: string): void {
  for (const folder of PROJECT_FOLDERS) ensureFolderSafe(path.join(projectDir, folder))
}

export function resourcesDir(): string {
  return app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources')
}

export function saveChosenRoot(root: string): void {
  writePointerFile(getBootPaths().pointerFile, root)
  bootPaths = { ...getBootPaths(), dataRoot: root, needsSetup: false, source: 'pointer' }
}

export function relaunchApp(): void {
  app.relaunch()
  app.exit(0)
}

export function projectDirFor(slug: string): string {
  return path.join(getDataRoot(), 'DuAn', slug)
}

export function logsDir(): string {
  return path.join(getDataRoot(), 'NhatKy')
}
