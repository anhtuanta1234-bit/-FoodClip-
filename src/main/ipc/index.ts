import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  AppInfo,
  AppSettings,
  BrowserIsolationReport,
  CreateProjectInput,
  CreateScenesInput,
  DiagReport,
  ExcelWriteOutcome,
  FireflyRunAllResult,
  FireflyRunInput,
  FlowImage,
  FlowRunAllResult,
  FlowRunInput,
  FlowModelCheckResult,
  GeminiRunInput,
  GeminiRunResult,
  ImportSourceInput,
  PrepareSourceInput,
  PrepareSourceResult,
  Project,
  ProjectNameCheck,
  Scene,
  ScenePatch,
  SkillCreateInput,
  SkillSaveInput,
  AccountCreateInput,
  ApiResult,
  UpdateProjectMetaInput,
  ToolEnsureResult,
  UpdateInfo
} from '@shared/types'
import { FoodToolError, makeError } from '@shared/errors'
import { getBootPaths, hasDataRoot, relaunchApp, resourcesDir, saveChosenRoot } from '../paths'
import { getSystemStatus } from '../services/system'
import { getAllSettings, resetSettingsGroup, setSettings } from '../services/settings'
import { ensureYtDlp } from '../services/tools'
import { checkForUpdate, consumeUpdateSuccess, downloadUpdate, installUpdate } from '../services/update'
import {
  checkProjectName,
  createProject,
  duplicateProject,
  listProjects,
  openProject,
  removeProject,
  renameProject,
  setProjectStep
} from '../services/projects'
import { createSkill, listSkills, saveSkill } from '../services/skills'
import { validateGemUrl } from '@shared/gem'
import { createAccount, listAccounts, removeAccount, renameAccount } from '../services/accounts'
import { listAttention, markAttentionRead, clearAttention } from '../services/attention'
import { getQueueState, pauseQueue, resumeQueue } from '../services/queue'
import { workerStatus } from '../workers'
import { logger } from '../services/logger'
import { isPathInside, isWritableDir } from '@shared/paths-core'
import { updateExcelRowStatus, appendProjectRow } from '../services/excel'
import {
  createScenes,
  deleteScenes,
  importSourceVideo,
  prepareSourceVideo,
  reorderScenes,
  smartSortScenes,
  updateScene,
  saveSceneGemPrompt,
  saveScenePromptVideo
} from '../services/scenes'
import { markLaterStepsReview, setOrderLocked, updateProjectMeta } from '../services/projects'
import { runGeminiStep, confirmGeminiStep, confirmPromptVideoStep, stopGeminiStep } from '../services/gemini'
import {
  runFlowScene,
  runFlowAll,
  confirmFlowStep,
  closeFlowChrome,
  resetFlowScene,
  chooseFlowImage,
  checkFlowModels,
  stopFlowAll,
  stopFlowScene
} from '../services/flow'
import {
  runFireflyScene,
  runFireflyAll,
  confirmFireflyStep,
  closeFireflyChrome,
  resetFireflyScene,
  chooseFireflyScene,
  switchFireflyAccount,
  resumeFirefly,
  stopFireflyAll,
  stopFireflyScene
} from '../services/firefly'
import {
  checkIsolation,
  checkLogin,
  closeSession,
  closeSessionsForAccount,
  confirmLogin,
  openLogin,
  openPlainLogin,
  snapshotSessions
} from '../services/chromeSession'
import type { ExcelRowProjectInput } from '@shared/types'

function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data }
}

function fail(error: unknown): ApiResult<never> {
  if (error instanceof FoodToolError) return { ok: false, error: error.appError }
  logger.error('ipc', 'Lỗi không xử lý được', { error: String(error) })
  return { ok: false, error: makeError('UNKNOWN') }
}

function handle<TInput, TOutput>(
  channel: string,
  fn: (payload: TInput, event: IpcMainInvokeEvent) => TOutput | Promise<TOutput>
): void {
  ipcMain.handle(channel, async (event, payload: TInput) => {
    try {
      return ok(await fn(payload, event))
    } catch (error) {
      return fail(error)
    }
  })
}

function requireRoot(): void {
  if (!hasDataRoot()) {
    throw new FoodToolError('UNKNOWN', {
      code: 'NO_DATA_ROOT',
      messageVi: 'Chưa chọn nơi lưu dữ liệu',
      fixHint: 'Chọn thư mục dữ liệu ở bước chào mừng.'
    })
  }
}

function appInfo(): AppInfo {
  const boot = getBootPaths()
  return {
    version: app.getVersion(),
    dataRoot: boot.dataRoot,
    needsSetup: boot.needsSetup,
    platform: process.platform,
    resourcesDir: resourcesDir(),
    userDataDir: app.getPath('userData'),
    ffmpegBundled: fs.existsSync(path.join(resourcesDir(), 'bin', 'ffmpeg.exe')),
    electron: process.versions.electron ?? '',
    node: process.versions.node ?? '',
    chrome: process.versions.chrome ?? ''
  }
}

function diagReport(): DiagReport {
  const status = getSystemStatus(true)
  const settings = getAllSettings()
  const notes: string[] = []
  if (!status.chrome.ok) notes.push('Chưa tìm thấy Chrome. Hãy cài Chrome hoặc chọn đường dẫn trong Cài đặt.')
  if (!status.ffmpeg.ok) notes.push('Thiếu ffmpeg. Video sẽ không tải và tách cảnh được.')
  if (!status.ytdlp.ok) notes.push('Chưa có yt-dlp. Vào Cài đặt để tải về.')
  if (status.ram.totalBytes < 16 * 1024 ** 3) notes.push('Máy có dưới 16 GB RAM. Nên giảm số việc chạy cùng lúc.')
  return {
    app: {
      version: app.getVersion(),
      electron: process.versions.electron ?? '',
      node: process.versions.node ?? '',
      chrome: process.versions.chrome ?? ''
    },
    dataRoot: getBootPaths().dataRoot,
    userDataDir: app.getPath('userData'),
    resourcesDir: resourcesDir(),
    chrome: { ok: status.chrome.ok, path: status.chrome.path },
    ffmpeg: status.ffmpeg,
    ffprobe: status.ffprobe,
    ytdlp: status.ytdlp,
    disk: status.disk,
    ram: status.ram,
    cpu: status.cpu,
    workers: workerStatus(),
    settings,
    notes
  }
}

export function registerIpc(): void {
  ipcMain.handle(IPC.appInfo, async () => ok(appInfo()))

  ipcMain.handle(IPC.appReload, async (event) => {
    event.sender.reloadIgnoringCache()
    return ok(true)
  })

  ipcMain.handle(IPC.appRelaunch, async () => {
    setTimeout(() => relaunchApp(), 400)
    return ok(true)
  })

  ipcMain.handle(IPC.appMinimize, async (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })
  ipcMain.handle(IPC.appToggleMaximize, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return false
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return win.isMaximized()
  })
  ipcMain.handle(IPC.appClose, async (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
  ipcMain.handle(IPC.appIsMaximized, async (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })

  ipcMain.handle(IPC.appChooseDataRoot, async () => {
    try {
      const parent = getBootPaths().dataRoot ? path.dirname(getBootPaths().dataRoot!) : 'E:\\'
      const result = await dialog.showOpenDialog({
        title: 'Chọn nơi lưu dữ liệu FoodClip',
        defaultPath: parent,
        buttonLabel: 'Dùng thư mục này',
        properties: ['openDirectory', 'createDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) return ok(null)
      const chosen = path.join(result.filePaths[0]!, 'FoodClip')
      if (!isWritableDir(chosen)) {
        return { ok: false, error: makeError('UNKNOWN', { messageVi: 'Thư mục này không ghi được. Hãy chọn chỗ khác.' }) }
      }
      saveChosenRoot(chosen)
      return ok(chosen)
    } catch (error) {
      return fail(error)
    }
  })

  ipcMain.handle(IPC.appOpenPath, async (_event, target: string) => {
    try {
      if (typeof target !== 'string' || !target) throw new Error('invalid path')
      if (!hasDataRoot()) throw new Error('no root')
      const boot = getBootPaths()
      const resolved = path.resolve(target)
      const root = path.resolve(boot.dataRoot!)
      if (!isPathInside(root, resolved)) throw new Error('outside root')
      // Thư mục riêng của bước có thể chưa được tạo (ví dụ _anhtamxoalogo trước lần chạy đầu): tạo sẵn rồi mới mở.
      if (!fs.existsSync(resolved)) fs.mkdirSync(resolved, { recursive: true })
      await shell.openPath(resolved)
      return ok(true)
    } catch (error) {
      return fail(error)
    }
  })

  ipcMain.handle(IPC.appOpenExternal, async (_event, url: string) => {
    try {
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('invalid url')
      await shell.openExternal(url)
      return ok(true)
    } catch (error) {
      return fail(error)
    }
  })

  handle<void, { step: number; done: boolean; dataRoot: string | null }>(IPC.onboardingGet, () => {
    if (!hasDataRoot()) return { step: 1, done: false, dataRoot: null }
    const settings = getAllSettings()
    return { step: settings.onboardingStep, done: settings.onboardingDone, dataRoot: getBootPaths().dataRoot }
  })

  handle<number, boolean>(IPC.onboardingSetStep, (step) => {
    requireRoot()
    setSettings({ onboardingStep: Math.min(5, Math.max(1, Number(step) || 1)) })
    return true
  })

  handle<void, boolean>(IPC.onboardingComplete, () => {
    requireRoot()
    setSettings({ onboardingDone: true, onboardingStep: 5 })
    return true
  })

  handle<void, ReturnType<typeof listProjects>>(IPC.projectsList, () => {
    requireRoot()
    return listProjects()
  })

  handle<CreateProjectInput, Project>(IPC.projectsCreate, (input) => {
    requireRoot()
    return createProject(input)
  })

  handle<{ name: string; excludeId?: string | null }, ProjectNameCheck>(IPC.projectsCheckName, ({ name, excludeId }) => {
    requireRoot()
    return checkProjectName(name ?? '', excludeId ?? null)
  })

  handle<string, ReturnType<typeof openProject>>(IPC.projectsOpen, (id) => {
    requireRoot()
    return openProject(id)
  })

  handle<{ id: string; name: string }, Project>(IPC.projectsRename, ({ id, name }) => {
    requireRoot()
    return renameProject(id, name)
  })

  handle<string, Project>(IPC.projectsDuplicate, (id) => {
    requireRoot()
    return duplicateProject(id)
  })

  handle<string, { name: string }>(IPC.projectsRemove, (id) => {
    requireRoot()
    return removeProject(id)
  })

  handle<{ id: string; step: number }, Project>(IPC.projectsTouchStep, ({ id, step }) => {
    requireRoot()
    return setProjectStep(id, step)
  })

  handle<{ id: string; input: UpdateProjectMetaInput }, Project>(IPC.projectsUpdate, ({ id, input }) => {
    requireRoot()
    return updateProjectMeta(id, input)
  })

  handle<{ id: string; locked: boolean }, Project>(IPC.projectsSetOrderLocked, ({ id, locked }) => {
    requireRoot()
    return setOrderLocked(id, locked)
  })

  handle<{ id: string; fromStep: number }, Project>(IPC.projectsMarkReviewLater, ({ id, fromStep }) => {
    requireRoot()
    return markLaterStepsReview(id, fromStep)
  })

  handle<{ projectId: string; payload: CreateScenesInput }, Scene[]>(IPC.scenesCreate, ({ projectId, payload }) => {
    requireRoot()
    return createScenes(projectId, payload)
  })

  handle<{ id: string; patch: ScenePatch }, Scene | null>(IPC.scenesUpdate, ({ id, patch }) => {
    requireRoot()
    return updateScene(id, patch)
  })

  handle<{ projectId: string; sceneIds: string[] }, { removed: number }>(IPC.scenesDelete, ({ projectId, sceneIds }) => {
    requireRoot()
    return { removed: deleteScenes(projectId, sceneIds) }
  })

  handle<{ projectId: string; orderedIds: string[] }, Scene[]>(IPC.scenesReorder, ({ projectId, orderedIds }) => {
    requireRoot()
    return reorderScenes(projectId, orderedIds)
  })

  handle<ImportSourceInput, Awaited<ReturnType<typeof importSourceVideo>>>(IPC.scenesImport, async (input) => {
    requireRoot()
    return importSourceVideo(input)
  })

  handle<PrepareSourceInput, PrepareSourceResult>(IPC.scenesPrepareSource, async (input) => {
    requireRoot()
    return prepareSourceVideo(input)
  })

  handle<{ projectId: string }, ReturnType<typeof smartSortScenes>>(IPC.scenesSmartSort, ({ projectId }) => {
    requireRoot()
    return smartSortScenes(projectId)
  })

  handle<{ sceneId: string; prompt: string | null }, Scene | null>(IPC.scenesSaveGemPrompt, ({ sceneId, prompt }) => {
    requireRoot()
    return saveSceneGemPrompt(sceneId, prompt)
  })

  handle<{ sceneId: string; prompt: string | null }, Scene | null>(IPC.scenesSaveVideoPrompt, ({ sceneId, prompt }) => {
    requireRoot()
    return saveScenePromptVideo(sceneId, prompt)
  })

  handle<GeminiRunInput, GeminiRunResult>(IPC.geminiRun, async ({ projectId, skillId }) => {
    requireRoot()
    return runGeminiStep(projectId, skillId)
  })

  handle<string, Project>(IPC.geminiConfirm, (projectId) => {
    requireRoot()
    return confirmGeminiStep(projectId)
  })

  handle<{ projectId: string; kind?: 'image' | 'video' }, boolean>(IPC.geminiStop, ({ projectId, kind }) => {
    requireRoot()
    return stopGeminiStep(projectId, kind ?? 'image')
  })

  handle<{ projectId: string }, GeminiRunResult>(IPC.videoPromptRun, async ({ projectId }) => {
    requireRoot()
    return runGeminiStep(projectId, null, 'video')
  })

  handle<string, Project>(IPC.videoPromptConfirm, (projectId) => {
    requireRoot()
    return confirmPromptVideoStep(projectId)
  })

  handle<FireflyRunInput, Scene>(IPC.fireflyRun, async (input) => {
    requireRoot()
    return runFireflyScene(input)
  })

  handle<{ projectId: string }, FireflyRunAllResult>(IPC.fireflyRunAll, async ({ projectId }) => {
    requireRoot()
    return runFireflyAll(projectId)
  })

  handle<string, Project>(IPC.fireflyConfirm, (projectId) => {
    requireRoot()
    return confirmFireflyStep(projectId)
  })

  handle<void, boolean>(IPC.fireflyClose, async () => {
    await closeFireflyChrome()
    return true
  })

  handle<{ projectId: string }, boolean>(IPC.fireflySwitchAccount, async ({ projectId }) => {
    requireRoot()
    return switchFireflyAccount(projectId)
  })

  handle<{ projectId: string; sceneId?: string }, FireflyRunAllResult>(IPC.fireflyResume, async ({ projectId, sceneId }) => {
    requireRoot()
    return resumeFirefly(projectId, sceneId)
  })

  handle<{ projectId: string }, boolean>(IPC.fireflyStopAll, ({ projectId }) => {
    requireRoot()
    return stopFireflyAll(projectId)
  })

  handle<{ sceneId: string }, boolean>(IPC.fireflyStopScene, ({ sceneId }) => {
    requireRoot()
    return stopFireflyScene(sceneId)
  })

  handle<string, Scene | null>(IPC.fireflyReset, (sceneId) => {
    requireRoot()
    return resetFireflyScene(sceneId)
  })

  handle<string, Scene | null>(IPC.fireflyPick, (sceneId) => {
    requireRoot()
    return chooseFireflyScene(sceneId)
  })

  handle<FlowRunInput, FlowImage[]>(IPC.flowRun, async (input) => {
    requireRoot()
    return runFlowScene(input)
  })

  handle<{ projectId: string }, FlowRunAllResult>(IPC.flowRunAll, async ({ projectId }) => {
    requireRoot()
    return runFlowAll(projectId)
  })

  handle<{ sceneId: string; imageIndex: number }, Scene | null>(IPC.flowChoose, ({ sceneId, imageIndex }) => {
    requireRoot()
    return chooseFlowImage(sceneId, imageIndex)
  })

  handle<string, boolean>(IPC.flowConfirm, (projectId) => {
    requireRoot()
    confirmFlowStep(projectId)
    return true
  })

  handle<void, boolean>(IPC.flowClose, async () => {
    await closeFlowChrome()
    return true
  })

  handle<void, FlowModelCheckResult>(IPC.flowCheckModels, async () => {
    requireRoot()
    return checkFlowModels()
  })

  handle<{ projectId: string }, boolean>(IPC.flowStopAll, ({ projectId }) => {
    requireRoot()
    return stopFlowAll(projectId)
  })

  handle<{ sceneId: string }, boolean>(IPC.flowStopScene, ({ sceneId }) => {
    requireRoot()
    return stopFlowScene(sceneId)
  })

  handle<string, boolean>(IPC.flowReset, (sceneId) => {
    requireRoot()
    resetFlowScene(sceneId)
    return true
  })

  handle<{ project: ExcelRowProjectInput }, ApiResult<ExcelWriteOutcome>>(IPC.excelAppend, async ({ project }) => {
    requireRoot()
    const outcome = await appendProjectRow(project)
    if (!outcome.ok) {
      return { ok: false, error: makeError(outcome.errorCode, { messageVi: outcome.messageVi, fixHint: undefined }) }
    }
    return { ok: true, data: outcome }
  })

  handle<{ projectId: string }, ApiResult<ExcelWriteOutcome>>(IPC.excelUpdateStatus, async ({ projectId }) => {
    requireRoot()
    const outcome = await updateExcelRowStatus(projectId)
    if (!outcome.ok) {
      return { ok: false, error: makeError(outcome.errorCode, { messageVi: outcome.messageVi, fixHint: undefined }) }
    }
    return { ok: true, data: outcome }
  })

  handle<string, ReturnType<typeof openProject>>('projects:scenes', (id) => {
    requireRoot()
    return openProject(id)
  })

  ipcMain.handle(IPC.systemStatus, async () => {
    try {
      requireRoot()
      return ok(getSystemStatus(true))
    } catch (error) {
      return fail(error)
    }
  })

  handle<void, ToolEnsureResult>(IPC.toolsEnsure, async () => {
    requireRoot()
    return ensureYtDlp()
  })

  handle<void, UpdateInfo>(IPC.updateCheck, async () => checkForUpdate())
  handle<void, UpdateInfo>(IPC.updateDownload, async () => downloadUpdate())
  handle<void, UpdateInfo>(IPC.updateInstall, async () => installUpdate())
  handle<void, string | null>(IPC.updateConsumeSuccess, async () => consumeUpdateSuccess())

  handle<void, AppSettings>(IPC.settingsGetAll, () => {
    requireRoot()
    return { ...getAllSettings(), dataRoot: getBootPaths().dataRoot ?? '' }
  })

  handle<Partial<AppSettings>, AppSettings>(IPC.settingsSet, (patch) => {
    requireRoot()
    const saved = setSettings(patch)
    return { ...saved, dataRoot: getBootPaths().dataRoot ?? '' }
  })

  handle<Array<keyof AppSettings>, AppSettings>(IPC.settingsResetGroup, (keys) => {
    requireRoot()
    const saved = resetSettingsGroup(keys)
    return { ...saved, dataRoot: getBootPaths().dataRoot ?? '' }
  })

  handle<void, ReturnType<typeof listSkills>>(IPC.skillsList, () => {
    requireRoot()
    return listSkills()
  })

  handle<SkillCreateInput, ReturnType<typeof createSkill>>(IPC.skillsCreate, (input) => {
    requireRoot()
    return createSkill(input)
  })

  handle<SkillSaveInput, ReturnType<typeof saveSkill>>(IPC.skillsSave, (input) => {
    requireRoot()
    return saveSkill(input)
  })

  handle<string, { status: 'ok' | 'error' | 'unknown'; messageVi: string }>(IPC.skillsCheckGem, (id) => {
    requireRoot()
    const skill = listSkills().find((item) => item.id === id)
    if (!skill) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy kỹ năng này' })
    const validation = validateGemUrl(skill.gemUrl ?? '')
    if (!validation.ok) {
      throw new FoodToolError('UNKNOWN', { messageVi: validation.messageVi })
    }
    return {
      status: 'unknown',
      messageVi: 'Link Gem hợp lệ. Việc kiểm tra bằng trình duyệt sẽ có ở giai đoạn kế tiếp.'
    }
  })

  handle<void, ReturnType<typeof listAccounts>>(IPC.accountsList, () => {
    requireRoot()
    return listAccounts()
  })

  handle<AccountCreateInput, ReturnType<typeof createAccount>>(IPC.accountsCreate, (input) => {
    requireRoot()
    return createAccount(input)
  })

  handle<{ id: string; label: string }, ReturnType<typeof renameAccount>>(IPC.accountsRename, ({ id, label }) => {
    requireRoot()
    return renameAccount(id, label)
  })

  handle<string, { label: string }>(IPC.accountsRemove, async (id) => {
    requireRoot()
    await closeSessionsForAccount(id)
    return removeAccount(id)
  })

  handle<string, Awaited<ReturnType<typeof openLogin>>>(IPC.accountsOpenLogin, async (id) => {
    requireRoot()
    return openLogin(id)
  })

  handle<string, Awaited<ReturnType<typeof openPlainLogin>>>(IPC.accountsOpenPlain, async (id) => {
    requireRoot()
    return openPlainLogin(id)
  })

  handle<string, Awaited<ReturnType<typeof checkLogin>>>(IPC.accountsCheck, async (id) => {
    requireRoot()
    return checkLogin(id)
  })

  handle<string, ReturnType<typeof confirmLogin>>(IPC.accountsConfirmLogin, (id) => {
    requireRoot()
    return confirmLogin(id)
  })

  handle<void, Awaited<ReturnType<typeof snapshotSessions>>>(IPC.browserSessions, async () => {
    requireRoot()
    return snapshotSessions()
  })

  handle<string, boolean>(IPC.browserClose, async (id) => {
    requireRoot()
    return closeSession(id)
  })

  handle<void, ReturnType<typeof getQueueState>>(IPC.queueSummary, () => {
    requireRoot()
    return getQueueState()
  })
  handle<void, { paused: boolean }>(IPC.queuePause, () => pauseQueue())
  handle<void, { paused: boolean }>(IPC.queueResume, () => resumeQueue())

  ipcMain.handle(IPC.diagRun, async () => {
    try {
      requireRoot()
      return ok(diagReport())
    } catch (error) {
      return fail(error)
    }
  })

  handle<void, BrowserIsolationReport>(IPC.diagBrowserIsolation, async () => {
    requireRoot()
    return checkIsolation()
  })

  ipcMain.handle(IPC.diagOpenLogFolder, async () => {
    try {
      if (!hasDataRoot()) throw new Error('no root')
      const dir = path.join(getBootPaths().dataRoot!, 'NhatKy')
      fs.mkdirSync(dir, { recursive: true })
      await shell.openPath(dir)
      return ok(true)
    } catch (error) {
      return fail(error)
    }
  })

  handle<void, ReturnType<typeof listAttention>>(IPC.attentionList, () => {
    requireRoot()
    return listAttention()
  })
  handle<string, boolean>(IPC.attentionMarkRead, (id) => {
    requireRoot()
    markAttentionRead(id)
    return true
  })
  handle<void, boolean>(IPC.attentionClear, () => {
    requireRoot()
    clearAttention()
    return true
  })

  logger.info('ipc', 'Đã đăng ký các kênh IPC', { platform: os.platform() })
}
