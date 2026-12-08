import path from 'node:path'
import fs from 'node:fs'
import { app, BrowserWindow, Menu, Tray, nativeImage, shell } from 'electron'
import { getBootPaths, getDataRoot, hasDataRoot, relaunchApp, resourcesDir } from './paths'

let tray: Tray | null = null

export function setupTray(getWindow: () => BrowserWindow | null): void {
  if (tray) return
  const iconPath = path.join(resourcesDir(), 'tray.png')
  if (!fs.existsSync(iconPath)) return
  const image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) return
  tray = new Tray(image.resize({ width: 16, height: 16 }))
  tray.setToolTip('FoodClip — Xưởng làm video đồ ăn vặt')
  const menu = Menu.buildFromTemplate([
    {
      label: 'Mở FoodClip',
      click: () => {
        const win = getWindow()
        if (win) {
          if (win.isMinimized()) win.restore()
          win.show()
          win.focus()
        }
      }
    },
    {
      label: 'Mở thư mục dữ liệu',
      click: () => {
        if (hasDataRoot()) void shell.openPath(getDataRoot())
      }
    },
    { type: 'separator' },
    { label: 'Thoát FoodClip', click: () => app.quit() }
  ])
  tray.setContextMenu(menu)
  tray.on('double-click', () => {
    const win = getWindow()
    win?.show()
    win?.focus()
  })
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
}

export function trayExists(): boolean {
  return Boolean(tray)
}

export function showWindowFromTray(): void {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

export function restartApplication(): void {
  if (getBootPaths().dataRoot) {
    relaunchApp()
  }
}
