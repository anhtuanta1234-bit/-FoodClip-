import path from 'node:path'
import fs from 'node:fs'
import { app, BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { SystemTick } from '@shared/types'
import { getSystemStatus } from './system'
import { unreadAttentionCount } from './attention'
import { getBootPaths } from '../paths'

let timer: NodeJS.Timeout | null = null

export function startResourceMonitor(getWindow: () => BrowserWindow | null): () => void {
  stopResourceMonitor()
  timer = setInterval(() => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    try {
      const status = getSystemStatus()
      const tick: SystemTick = {
        ramUsedPercent: status.ram.usedPercent,
        cpuUsagePercent: status.cpu.usagePercent,
        diskFreeGb: status.disk?.freeGb ?? null,
        running: status.queue.running,
        queued: status.queue.queued,
        attention: unreadAttentionCount(),
        checkedAt: Date.now()
      }
      win.webContents.send(IPC.systemTickEvent, tick)
    } catch {
      // Monitoring must never crash the UI.
    }
  }, 1000)
  return stopResourceMonitor
}

export function stopResourceMonitor(): void {
  if (timer) clearInterval(timer)
  timer = null
}

export function appInfoText(): string {
  const boot = getBootPaths()
  return `Food Tool ${app.getVersion()} · dữ liệu: ${boot.dataRoot ?? 'chưa chọn'} · ${path.basename(process.execPath)} · pid ${process.pid} · ${fs.existsSync(boot.pointerFile) ? 'có ghim' : 'chưa ghim'}`
}
