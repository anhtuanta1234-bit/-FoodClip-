import { BrowserWindow } from 'electron'

/** Gửi tiến trình tới cửa sổ chính. An toàn khi cửa sổ đang đóng. */
export function emitToWindows(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue
    window.webContents.send(channel, payload)
  }
}
