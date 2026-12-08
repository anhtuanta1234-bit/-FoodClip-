import path from 'node:path'
import { app, Menu, nativeTheme } from 'electron'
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

registerPrivilegedSchemes()
const boot = bootstrapPaths()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => focusMainWindow())

  app.whenReady().then(() => {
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
    }

    registerIpc()
    createMainWindow()
    startWorkers()
    startResourceMonitor(() => getMainWindow())
    setupTray(() => getMainWindow())

    app.on('activate', () => {
      if (getMainWindow() === null) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    stopResourceMonitor()
    stopWorkers()
    closeDatabase()
    destroyTray()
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
