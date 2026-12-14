import type {
  Account,
  AccountCreateInput,
  AppInfo,
  AppSettings,
  AttentionItem,
  BrowserIsolationReport,
  BrowserSessionInfo,
  CreateProjectInput,
  CreateScenesInput,
  DiagReport,
  FlowImage,
  FlowProgress,
  FlowRunAllResult,
  FlowRunInput,
  FireflyProgress,
  FlowModelCheckResult,
  FireflyRunAllResult,
  FireflyRunInput,
  GeminiProgress,
  GeminiRunResult,
  Job,
  LoginCheckResult,
  PrepareSourceInput,
  PrepareSourceResult,
  Project,
  ProjectNameCheck,
  ProjectOpenResult,
  ProjectSummary,
  Scene,
  ScenePatch,
  Skill,
  SkillCreateInput,
  SkillSaveInput,
  SystemStatus,
  SystemTick,
  ToolEnsureResult,
  ToolProgress,
  UpdateInfo,
  UpdateProjectMetaInput,
  ApiResult,
  ExcelRowProjectInput,
  ExcelWriteOutcome,
  ImportSourceInput,
  ImportSourceResult
} from './types'

export interface GemCheckResult {
  status: 'ok' | 'error' | 'unknown'
  messageVi: string
}

export interface FoodToolApi {
  app: {
    info(): Promise<ApiResult<AppInfo>>
    reload(): Promise<ApiResult<boolean>>
    relaunch(): Promise<ApiResult<boolean>>
    chooseDataRoot(): Promise<ApiResult<string | null>>
    openPath(target: string): Promise<ApiResult<boolean>>
    openExternal(url: string): Promise<ApiResult<boolean>>
    minimize(): Promise<void>
    toggleMaximize(): Promise<boolean>
    close(): Promise<void>
    isMaximized(): Promise<boolean>
  }
  files: {
    /** Đường dẫn thật của file người dùng kéo thả hoặc chọn từ máy. */
    pathForFile(file: unknown): string
  }
  onboarding: {
    get(): Promise<ApiResult<{ step: number; done: boolean; dataRoot: string | null }>>
    setStep(step: number): Promise<ApiResult<boolean>>
    complete(): Promise<ApiResult<boolean>>
  }
  projects: {
    list(): Promise<ApiResult<ProjectSummary[]>>
    create(input: CreateProjectInput): Promise<ApiResult<Project>>
    checkName(name: string, excludeId?: string | null): Promise<ApiResult<ProjectNameCheck>>
    open(id: string): Promise<ApiResult<ProjectOpenResult>>
    rename(id: string, name: string): Promise<ApiResult<Project>>
    duplicate(id: string): Promise<ApiResult<Project>>
    remove(id: string): Promise<ApiResult<{ name: string }>>
    setStep(id: string, step: number): Promise<ApiResult<Project>>
    scenes(projectId: string): Promise<ApiResult<Scene[]>>
    update(id: string, input: UpdateProjectMetaInput): Promise<ApiResult<Project>>
    setOrderLocked(id: string, locked: boolean): Promise<ApiResult<Project>>
    markReviewLater(id: string, fromStep: number): Promise<ApiResult<Project>>
  }
  scenes: {
    create(projectId: string, input: CreateScenesInput): Promise<ApiResult<Scene[]>>
    update(id: string, patch: ScenePatch): Promise<ApiResult<Scene | null>>
    remove(projectId: string, sceneIds: string[]): Promise<ApiResult<{ removed: number }>>
    reorder(projectId: string, orderedIds: string[]): Promise<ApiResult<Scene[]>>
    importSource(input: ImportSourceInput): Promise<ApiResult<ImportSourceResult>>
    prepareSource(input: PrepareSourceInput): Promise<ApiResult<PrepareSourceResult>>
    smartSort(projectId: string): Promise<ApiResult<{ scenes: Scene[]; mode: 'smart' | 'time' | 'gemini'; note: string }>>
    saveGemPrompt(sceneId: string, prompt: string | null): Promise<ApiResult<Scene | null>>
    saveVideoPrompt(sceneId: string, prompt: string | null): Promise<ApiResult<Scene | null>>
  },
  gemini: {
    run(projectId: string, skillId?: string | null): Promise<ApiResult<GeminiRunResult>>
    confirm(projectId: string): Promise<ApiResult<Project>>
    stop(projectId: string, kind?: 'image' | 'video'): Promise<ApiResult<boolean>>
    onProgress(callback: (progress: GeminiProgress) => void): () => void
  },
  videoPrompt: {
    run(projectId: string): Promise<ApiResult<GeminiRunResult>>
    confirm(projectId: string): Promise<ApiResult<Project>>
    onProgress(callback: (progress: GeminiProgress) => void): () => void
  },
  firefly: {
    run(input: FireflyRunInput): Promise<ApiResult<Scene>>
    runAll(projectId: string): Promise<ApiResult<FireflyRunAllResult>>
    confirm(projectId: string): Promise<ApiResult<Project>>
    close(): Promise<ApiResult<boolean>>
    reset(sceneId: string): Promise<ApiResult<Scene | null>>
    choose(sceneId: string): Promise<ApiResult<Scene | null>>
    switchAccount(projectId: string): Promise<ApiResult<boolean>>
    resume(input: { projectId: string; sceneId?: string }): Promise<ApiResult<FireflyRunAllResult>>
    stopAll(projectId: string): Promise<ApiResult<boolean>>
    stopScene(sceneId: string): Promise<ApiResult<boolean>>
    onProgress(callback: (progress: FireflyProgress) => void): () => void
  },
  flow: {
    run(input: FlowRunInput): Promise<ApiResult<FlowImage[]>>
    runAll(projectId: string): Promise<ApiResult<FlowRunAllResult>>
    choose(sceneId: string, imageIndex: number): Promise<ApiResult<Scene | null>>
    confirm(projectId: string): Promise<ApiResult<boolean>>
    close(): Promise<ApiResult<boolean>>
    reset(sceneId: string): Promise<ApiResult<boolean>>
    checkModels(): Promise<ApiResult<FlowModelCheckResult>>
    stopAll(projectId: string): Promise<ApiResult<boolean>>
    stopScene(sceneId: string): Promise<ApiResult<boolean>>
    onProgress(callback: (progress: FlowProgress) => void): () => void
  },
  excel: {
    append(project: ExcelRowProjectInput): Promise<ApiResult<ExcelWriteOutcome>>
    updateStatus(projectId: string): Promise<ApiResult<ExcelWriteOutcome>>
  },
  system: {
    status(): Promise<ApiResult<SystemStatus>>
    onTick(callback: (tick: SystemTick) => void): () => void
    onJobUpdate(callback: (job: Job) => void): () => void
    onAttention(callback: (item: AttentionItem) => void): () => void
  }
  settings: {
    getAll(): Promise<ApiResult<AppSettings>>
    set(patch: Partial<AppSettings>): Promise<ApiResult<AppSettings>>
    resetGroup(keys: Array<keyof AppSettings>): Promise<ApiResult<AppSettings>>
  }
  updates: {
    check(): Promise<ApiResult<UpdateInfo>>
    download(): Promise<ApiResult<UpdateInfo>>
    install(): Promise<ApiResult<UpdateInfo>>
    consumeSuccess(): Promise<ApiResult<string | null>>
    onProgress(callback: (info: UpdateInfo) => void): () => void
  }
  tools: {
    ensure(): Promise<ApiResult<ToolEnsureResult>>
    onProgress(callback: (progress: ToolProgress) => void): () => void
  }
  skills: {
    list(): Promise<ApiResult<Skill[]>>
    create(input: SkillCreateInput): Promise<ApiResult<Skill>>
    save(input: SkillSaveInput): Promise<ApiResult<Skill>>
    checkGem(id: string): Promise<ApiResult<GemCheckResult>>
  }
  accounts: {
    list(): Promise<ApiResult<Account[]>>
    create(input: AccountCreateInput): Promise<ApiResult<Account>>
    rename(id: string, label: string): Promise<ApiResult<Account>>
    remove(id: string): Promise<ApiResult<{ label: string }>>
    openLogin(id: string): Promise<ApiResult<{ label: string; session: BrowserSessionInfo }>>
    openPlain(id: string): Promise<ApiResult<{ label: string; profileDir: string }>>
    check(id: string): Promise<ApiResult<LoginCheckResult>>
    confirmLogin(id: string): Promise<ApiResult<Account>>
  }
  browser: {
    sessions(): Promise<ApiResult<BrowserSessionInfo[]>>
    close(id: string): Promise<ApiResult<boolean>>
    onChange(callback: (sessions: BrowserSessionInfo[]) => void): () => void
  }
  queue: {
    summary(): Promise<ApiResult<{ running: number; queued: number; paused: boolean }>>
    pause(): Promise<ApiResult<{ paused: boolean }>>
    resume(): Promise<ApiResult<{ paused: boolean }>>
  }
  diag: {
    run(): Promise<ApiResult<DiagReport>>
    browserIsolation(): Promise<ApiResult<BrowserIsolationReport>>
    openLogFolder(): Promise<ApiResult<boolean>>
  }
  attention: {
    list(): Promise<ApiResult<AttentionItem[]>>
    markRead(id: string): Promise<ApiResult<boolean>>
    clear(): Promise<ApiResult<boolean>>
  }
}
