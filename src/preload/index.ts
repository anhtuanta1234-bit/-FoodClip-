import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '@shared/ipc'
import type { FoodToolApi } from '@shared/api'
import type {
  AccountCreateInput,
  ApiResult,
  AppSettings,
  AttentionItem,
  BrowserSessionInfo,
  CreateProjectInput,
  ExcelWriteOutcome,
  FireflyProgress,
  FireflyRunAllResult,
  FireflyRunInput,
  FlowImage,
  FlowProgress,
  FlowRunAllResult,
  FlowModelCheckResult,
  FlowRunInput,
  GeminiProgress,
  GeminiRunResult,
  ImportSourceResult,
  Job,
  Project,
  ProjectOpenResult,
  Scene,
  SkillSaveInput,
  SkillCreateInput,
  SystemTick,
  ToolProgress,
  UpdateInfo
} from '@shared/types'

const invoke = <T>(channel: string, payload?: unknown): Promise<T> => ipcRenderer.invoke(channel, payload) as Promise<T>

const api: FoodToolApi = {
  app: {
    info: () => invoke(IPC.appInfo),
    reload: () => invoke(IPC.appReload),
    relaunch: () => invoke(IPC.appRelaunch),
    chooseDataRoot: () => invoke(IPC.appChooseDataRoot),
    openPath: (target) => invoke(IPC.appOpenPath, target),
    openExternal: (url) => invoke(IPC.appOpenExternal, url),
    minimize: () => invoke(IPC.appMinimize),
    toggleMaximize: () => invoke(IPC.appToggleMaximize),
    close: () => invoke(IPC.appClose),
    isMaximized: () => invoke(IPC.appIsMaximized)
  },
  files: {
    pathForFile: (file) => webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0])
  },
  onboarding: {
    get: () => invoke(IPC.onboardingGet),
    setStep: (step) => invoke(IPC.onboardingSetStep, step),
    complete: () => invoke(IPC.onboardingComplete)
  },
  projects: {
    list: () => invoke(IPC.projectsList),
    create: (input: CreateProjectInput) => invoke(IPC.projectsCreate, input),
    checkName: (name, excludeId) => invoke(IPC.projectsCheckName, { name, excludeId }),
    open: (id) => invoke(IPC.projectsOpen, id),
    rename: (id, name) => invoke(IPC.projectsRename, { id, name }),
    duplicate: (id) => invoke(IPC.projectsDuplicate, id),
    remove: (id) => invoke(IPC.projectsRemove, id),
    setStep: (id, step) => invoke(IPC.projectsTouchStep, { id, step }),
    scenes: (projectId) =>
      invoke<ApiResult<ProjectOpenResult>>(IPC.projectsOpen, projectId).then((result) => {
        if (result.ok) return { ok: true as const, data: result.data.scenes as Scene[] }
        return result
      }),
    update: (id, input) => invoke(IPC.projectsUpdate, { id, input }),
    setOrderLocked: (id, locked) => invoke(IPC.projectsSetOrderLocked, { id, locked }),
    markReviewLater: (id, fromStep) => invoke(IPC.projectsMarkReviewLater, { id, fromStep })
  },
  scenes: {
    create: (projectId, input) => invoke<ApiResult<Scene[]>>(IPC.scenesCreate, { projectId, payload: input }),
    update: (id, patch) => invoke<ApiResult<Scene | null>>(IPC.scenesUpdate, { id, patch }),
    remove: (projectId, sceneIds) => invoke<ApiResult<{ removed: number }>>(IPC.scenesDelete, { projectId, sceneIds }),
    reorder: (projectId, orderedIds) => invoke<ApiResult<Scene[]>>(IPC.scenesReorder, { projectId, orderedIds }),
    importSource: (input) => invoke<ApiResult<ImportSourceResult>>(IPC.scenesImport, input),
    prepareSource: (input) => invoke(IPC.scenesPrepareSource, input),
    smartSort: (projectId) => invoke<ApiResult<{ scenes: Scene[]; mode: 'time' | 'gemini'; note: string }>>(IPC.scenesSmartSort, { projectId }),
    saveGemPrompt: (sceneId, prompt) => invoke<ApiResult<Scene | null>>(IPC.scenesSaveGemPrompt, { sceneId, prompt }),
    saveVideoPrompt: (sceneId, prompt) => invoke<ApiResult<Scene | null>>(IPC.scenesSaveVideoPrompt, { sceneId, prompt })
  },
  gemini: {
    run: (projectId, skillId) => invoke<ApiResult<GeminiRunResult>>(IPC.geminiRun, { projectId, skillId }),
    confirm: (projectId) => invoke<ApiResult<Project>>(IPC.geminiConfirm, projectId),
    stop: (projectId, kind) => invoke<ApiResult<boolean>>(IPC.geminiStop, { projectId, kind: kind ?? 'image' }),
    onProgress: (callback: (progress: GeminiProgress) => void) => {
      const listener = (_event: unknown, progress: GeminiProgress): void => callback(progress)
      ipcRenderer.on(IPC.geminiEvent, listener)
      return () => ipcRenderer.removeListener(IPC.geminiEvent, listener)
    }
  },
  videoPrompt: {
    run: (projectId) => invoke<ApiResult<GeminiRunResult>>(IPC.videoPromptRun, { projectId }),
    confirm: (projectId) => invoke<ApiResult<Project>>(IPC.videoPromptConfirm, projectId),
    onProgress: (callback: (progress: GeminiProgress) => void) => {
      const listener = (_event: unknown, progress: GeminiProgress): void => callback(progress)
      ipcRenderer.on(IPC.videoPromptEvent, listener)
      return () => ipcRenderer.removeListener(IPC.videoPromptEvent, listener)
    }
  },
  firefly: {
    run: (input: FireflyRunInput) => invoke<ApiResult<Scene>>(IPC.fireflyRun, input),
    runAll: (projectId) => invoke<ApiResult<FireflyRunAllResult>>(IPC.fireflyRunAll, { projectId }),
    confirm: (projectId) => invoke<ApiResult<Project>>(IPC.fireflyConfirm, projectId),
    close: () => invoke<ApiResult<boolean>>(IPC.fireflyClose),
    reset: (sceneId) => invoke<ApiResult<Scene | null>>(IPC.fireflyReset, sceneId),
    choose: (sceneId) => invoke<ApiResult<Scene | null>>(IPC.fireflyPick, sceneId),
    switchAccount: (projectId) => invoke<ApiResult<boolean>>(IPC.fireflySwitchAccount, { projectId }),
    resume: (projectId) => invoke<ApiResult<FireflyRunAllResult>>(IPC.fireflyResume, { projectId }),
    stopAll: (projectId) => invoke<ApiResult<boolean>>(IPC.fireflyStopAll, { projectId }),
    stopScene: (sceneId) => invoke<ApiResult<boolean>>(IPC.fireflyStopScene, { sceneId }),
    onProgress: (callback: (progress: FireflyProgress) => void) => {
      const listener = (_event: unknown, progress: FireflyProgress): void => callback(progress)
      ipcRenderer.on(IPC.fireflyEvent, listener)
      return () => ipcRenderer.removeListener(IPC.fireflyEvent, listener)
    }
  },
  flow: {
    run: (input: FlowRunInput) => invoke<ApiResult<FlowImage[]>>(IPC.flowRun, input),
    runAll: (projectId) => invoke<ApiResult<FlowRunAllResult>>(IPC.flowRunAll, { projectId }),
    choose: (sceneId, imageIndex) => invoke<ApiResult<Scene | null>>(IPC.flowChoose, { sceneId, imageIndex }),
    confirm: (projectId) => invoke<ApiResult<boolean>>(IPC.flowConfirm, projectId),
    close: () => invoke<ApiResult<boolean>>(IPC.flowClose),
    reset: (sceneId) => invoke<ApiResult<boolean>>(IPC.flowReset, sceneId),
    checkModels: () => invoke<ApiResult<FlowModelCheckResult>>(IPC.flowCheckModels),
    stopAll: (projectId) => invoke<ApiResult<boolean>>(IPC.flowStopAll, { projectId }),
    stopScene: (sceneId) => invoke<ApiResult<boolean>>(IPC.flowStopScene, { sceneId }),
    onProgress: (callback: (progress: FlowProgress) => void) => {
      const listener = (_event: unknown, progress: FlowProgress): void => callback(progress)
      ipcRenderer.on(IPC.flowEvent, listener)
      return () => ipcRenderer.removeListener(IPC.flowEvent, listener)
    }
  },
  excel: {
    append: (project) => invoke<ApiResult<ExcelWriteOutcome>>(IPC.excelAppend, { project }),
    updateStatus: (projectId) => invoke<ApiResult<ExcelWriteOutcome>>(IPC.excelUpdateStatus, { projectId })
  },
  system: {
    status: () => invoke(IPC.systemStatus),
    onTick: (callback: (tick: SystemTick) => void) => {
      const listener = (_event: unknown, tick: SystemTick): void => callback(tick)
      ipcRenderer.on(IPC.systemTickEvent, listener)
      return () => ipcRenderer.removeListener(IPC.systemTickEvent, listener)
    },
    onJobUpdate: (callback: (job: Job) => void) => {
      const listener = (_event: unknown, job: Job): void => callback(job)
      ipcRenderer.on(IPC.jobsEvent, listener)
      return () => ipcRenderer.removeListener(IPC.jobsEvent, listener)
    },
    onAttention: (callback: (item: AttentionItem) => void) => {
      const listener = (_event: unknown, item: AttentionItem): void => callback(item)
      ipcRenderer.on(IPC.attentionEvent, listener)
      return () => ipcRenderer.removeListener(IPC.attentionEvent, listener)
    }
  },
  settings: {
    getAll: () => invoke(IPC.settingsGetAll),
    set: (patch: Partial<AppSettings>) => invoke(IPC.settingsSet, patch),
    resetGroup: (keys) => invoke(IPC.settingsResetGroup, keys)
  },
  updates: {
    check: () => invoke(IPC.updateCheck),
    download: () => invoke(IPC.updateDownload),
    install: () => invoke(IPC.updateInstall),
    consumeSuccess: () => invoke(IPC.updateConsumeSuccess),
    onProgress: (callback: (info: UpdateInfo) => void) => {
      const listener = (_event: unknown, info: UpdateInfo): void => callback(info)
      ipcRenderer.on(IPC.updateEvent, listener)
      return () => ipcRenderer.removeListener(IPC.updateEvent, listener)
    }
  },
  tools: {
    ensure: () => invoke(IPC.toolsEnsure),
    onProgress: (callback: (progress: ToolProgress) => void) => {
      const listener = (_event: unknown, progress: ToolProgress): void => callback(progress)
      ipcRenderer.on(IPC.toolsEvent, listener)
      return () => ipcRenderer.removeListener(IPC.toolsEvent, listener)
    }
  },
  skills: {
    list: () => invoke(IPC.skillsList),
    create: (input: SkillCreateInput) => invoke(IPC.skillsCreate, input),
    save: (input: SkillSaveInput) => invoke(IPC.skillsSave, input),
    checkGem: (id) => invoke(IPC.skillsCheckGem, id)
  },
  accounts: {
    list: () => invoke(IPC.accountsList),
    create: (input: AccountCreateInput) => invoke(IPC.accountsCreate, input),
    rename: (id, label) => invoke(IPC.accountsRename, { id, label }),
    remove: (id) => invoke(IPC.accountsRemove, id),
    openLogin: (id) => invoke(IPC.accountsOpenLogin, id),
    openPlain: (id) => invoke(IPC.accountsOpenPlain, id),
    check: (id) => invoke(IPC.accountsCheck, id),
    confirmLogin: (id) => invoke(IPC.accountsConfirmLogin, id)
  },
  browser: {
    sessions: () => invoke(IPC.browserSessions),
    close: (id) => invoke(IPC.browserClose, id),
    onChange: (callback: (sessions: BrowserSessionInfo[]) => void) => {
      const listener = (_event: unknown, sessions: BrowserSessionInfo[]): void => callback(sessions)
      ipcRenderer.on(IPC.browserEvent, listener)
      return () => ipcRenderer.removeListener(IPC.browserEvent, listener)
    }
  },
  queue: {
    summary: () => invoke(IPC.queueSummary),
    pause: () => invoke(IPC.queuePause),
    resume: () => invoke(IPC.queueResume)
  },
  diag: {
    run: () => invoke(IPC.diagRun),
    browserIsolation: () => invoke(IPC.diagBrowserIsolation),
    openLogFolder: () => invoke(IPC.diagOpenLogFolder)
  },
  attention: {
    list: () => invoke(IPC.attentionList),
    markRead: (id) => invoke(IPC.attentionMarkRead, id),
    clear: () => invoke(IPC.attentionClear)
  }
}

contextBridge.exposeInMainWorld('foodTool', api)
