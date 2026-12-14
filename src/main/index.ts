import path from 'node:path'
import { app, dialog, Menu, nativeTheme } from 'electron'
import { bootstrapPaths, getDataRoot, hasDataRoot, resourcesDir } from './paths'
import { registerPrivilegedSchemes, registerMediaProtocol } from './protocol'
import { openDatabase, closeDatabase } from './db'
import { initLogger, cleanupOldLogs, logger } from './services/logger'
import { setSettings, getAllSettings } from './services/settings'
import { resetDailyQuotaIfNeeded } from './services/accounts'
import { registerIpc } from './ipc'
import { createMainWindow, focusMainWindow, getMainWindow } from './window'
import { startResourceMonitor, stopResourceMonitor } from './services/resourceMonitor'
import { startWorkers, stopWorkers } from './workers'
import { startReconciliation } from './services/chromeSession'
import { setupTray, destroyTray } from './tray'
import { migrateProjectFolders } from './storage'
import { cleanupOldUpdateFiles } from './services/update'

registerPrivilegedSchemes()
const boot = bootstrapPaths()

/**
 * Khoá chỉ cho một FoodClip chạy. Nếu bản trước vừa bấm thoát và còn đang tắt dở
 * (vài giây), ta thử lại thay vì im lặng thoát — trước đây bấm mở app ngay sau khi
 * đóng sẽ không thấy gì xảy ra.
 */
async function acquireSingleInstanceLock(): Promise<boolean> {
  if (app.requestSingleInstanceLock()) return true
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 350))
    if (app.requestSingleInstanceLock()) return true
  }
  return false
}

function startApp(): void {
  app.on('second-instance', () => focusMainWindow())

  app.whenReady().then(() => {
    try {
      Menu.setApplicationMenu(null)

      if (hasDataRoot()) {
        initLogger(path.join(getDataRoot(), 'NhatKy'))
        try {
          openDatabase(getDataRoot(), resourcesDir())
          setSettings({ dataRoot: getDataRoot() })
          const settings = getAllSettings()
          nativeTheme.themeSource = settings.theme === 'light' ? 'light' : 'dark'
          migrateProjectFolders()
          resetDailyQuotaIfNeeded()
          cleanupOldLogs(path.join(getDataRoot(), 'NhatKy'), settings.logsDays)
          startReconciliation()
        } catch (error) {
          logger.error('main', 'Không mở được cơ sở dữ liệu', { error: String(error) })
        }
        registerMediaProtocol()
        // Dọn tệp cập nhật cũ để ổ đĩa không phình dần sau mỗi lần cập nhật.
        cleanupOldUpdateFiles()
      }

      registerIpc()
      createMainWindow()
      startWorkers()
      startResourceMonitor(() => getMainWindow())
      setupTray(() => getMainWindow())
    } catch (error) {
      logger.error('main', 'Khởi động thất bại', { error: String(error) })
      dialog.showErrorBox(
        'FoodClip không mở được',
        `Đã xảy ra lỗi khi khởi động:\n\n${String(error)}\n\nChi tiết được ghi trong thư mục NhatKy.`
      )
    }

    app.on('activate', () => {
      if (getMainWindow() === null) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  let quitting = false
  app.on('before-quit', () => {
    if (quitting) return
    quitting = true
    try {
      stopResourceMonitor()
      stopWorkers()
      closeDatabase()
      destroyTray()
    } finally {
      // Chốt thoát sau 4 giây: nếu có tiến trình con treo, app vẫn thoát hẳn để
      // nhả khoá đơn khởi động, tránh lần bấm mở sau bị "im lặng".
      setTimeout(() => app.exit(0), 4000)
    }
  })

  process.on('uncaughtException', (error) => {
    logger.error('main', 'Lỗi không bắt được', { error: String(error), stack: error.stack })
  })
  process.on('unhandledRejection', (reason) => {
    logger.error('main', 'Promise bị từ chối', { reason: String(reason) })
  })

  if (boot.needsSetup) {
    logger.warn('main', 'Chưa có thư mục dữ liệu, sẽ hỏi người dùng khi mở app')
  }
}

void acquireSingleInstanceLock().then((gotLock) => {
  if (!gotLock) {
    // Đã có FoodClip khác đang chạy: Electron đã gửi yêu cầu hiện cửa sổ sang bản đó.
    app.quit()
    return
  }
  startApp()
})

