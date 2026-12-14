export type StepStatus = 0 | 1 | 2 | 3
export type ServiceId = 'gemini' | 'flow' | 'muse' | 'firefly'

export interface StepMeta {
  id: number
  key: string
  name: string
  short: string
}

export interface ServiceMeta {
  id: ServiceId
  name: string
  loginUrl: string
  color: string
}

export interface ProjectSummary {
  id: string
  name: string
  slug: string
  stepCurrent: number
  stepStatus: StepStatus[]
  orderLocked: boolean
  coverPath: string | null
  coverUrl: string | null
  folderPath: string
  sceneCount: number
  exportedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface Project extends ProjectSummary {
  dayKey: string
  relDir: string
  productName: string | null
  productInfo: string | null
  caption: string | null
  hashtags: string | null
  sourceUrl: string | null
  templateId: string | null
  excelFile: string | null
  excelRow: number | null
  projectDir: string
  sourcePath: string | null
  sourceUrlMedia: string | null
  gemState: GeminiState
  gemMessage: string | null
  videoGemState: GeminiState
  videoGemMessage: string | null
}

export type GeminiState = 'chua' | 'dang_chay' | 'cho_xac_nhan' | 'xong' | 'loi'
export type FlowStatus = 'chua' | 'dang_chay' | 'xong' | 'loi'

export interface FlowImage {
  path: string | null
  url: string | null
  percent: number | null
  chosen: boolean
}

export interface Scene {
  id: string
  projectId: string
  idx: number
  tStart: number | null
  tEnd: number | null
  thumbPath: string | null
  thumbUrl: string | null
  dupOf: string | null
  dupCount: number
  selected: boolean
  promptImage: string | null
  promptImageEdited: boolean
  promptVideo: string | null
  promptVideoEdited: boolean
  gemPrompt: string | null
  gemImages: number[]
  gemName: string | null
  gemAngle: string | null
  productImagePath: string | null
  productImageUrl: string | null
  flowStatus: FlowStatus
  flowImages: FlowImage[]
  /** Ảnh của lượt chạy Flow trước đó (để xem lại), khi chạy mới sẽ được thay bằng lượt đó. */
  flowPrevImages: FlowImage[]
  flowNote: string | null
  logoStatus: FlowStatus
  logoImagePath: string | null
  logoImageUrl: string | null
  logoNote: string | null
  /** Người dùng đã xem ảnh xóa logo và bấm "Chọn" (Bước 4, bước 6). */
  logoChosen?: boolean
}

export interface GeminiRunResult {
  project: Project
  scenes: Scene[]
  message: string
}

export interface GeminiProgress {
  projectId: string
  state: GeminiState
  message: string
  sceneIndex: number
  total: number
  kind?: 'image' | 'video'
}

export interface GeminiRunInput {
  projectId: string
  skillId?: string | null
}

export interface GeminiSavePromptInput {
  sceneId: string
  prompt: string | null
}

export interface PrepareSourceInput {
  projectId: string
  sourceUrl?: string | null
  localPath?: string | null
  force?: boolean
}

export interface PrepareSourceResult {
  project: Project
  sourcePath: string
  durationSeconds: number
}

export interface FlowRunResult {
  scene: Scene
  message: string
}

export interface FlowRunInput {
  projectId: string
  sceneId: string
  rerun?: boolean
  imageIndex?: number
}

export interface FlowRunAllResult {
  done: number
  failed: number
  errors: string[]
}

export interface FlowProgress {
  projectId: string
  sceneId: string
  status: FlowStatus
  message: string
  images: FlowImage[]
  percent: number | null
}

export interface FireflyProgress {
  projectId: string
  sceneId: string
  status: FlowStatus
  message: string
  percent: number | null
  imageUrl: string | null
  /** Ảnh chụp màn hình tab Firefly đang chiếu trực tiếp trong tool (data URL jpeg). */
  screenUrl?: string | null
  /** Số lượt Firefly free đã dùng trong ngày của Gmail hiện tại. */
  freeUsed?: number
  freeLimit?: number
  /** Tài khoản Firefly đã hết lượt free trong ngày, cần đổi Gmail. */
  needSwitchAccount?: boolean
}

export interface FlowModelOption {
  id: string
  label: string
}

export interface FlowModelCheckResult {
  models: FlowModelOption[]
  current: string
  /** Các model trên Flow mà tool chưa có trong danh sách đã biết. */
  newModels: FlowModelOption[]
}

export interface FireflyRunAllResult {
  done: number
  failed: number
  errors: string[]
}

export interface FireflyRunInput {
  projectId: string
  sceneId: string
}

export interface ScenePatch {
  selected?: boolean
  tStart?: number | null
  tEnd?: number | null
  dupOf?: string | null
  dupCount?: number
}

export interface SceneFrameInput {
  tStart: number
  tEnd: number
  thumbPath: string
  hash: string
  dupOf: string | null
  dupCount: number
}

export interface CreateScenesInput {
  sourcePath: string
  sourceUrl: string | null
  caption: string | null
  hashtags: string | null
  productName: string | null
  productInfo: string | null
  status: string
  frames: SceneFrameInput[]
}

export interface ImportSourceInput {
  projectId: string
  sourceUrl?: string | null
  localPath?: string | null
  caption?: string | null
  hashtags?: string | null
  productName?: string | null
  productInfo?: string | null
  force?: boolean
}

export interface ImportSourceResult {
  project: Project
  scenes: Scene[]
  excelFile: string | null
  sourcePath: string
  durationSeconds: number
  warning?: string | null
  excelWarning?: string | null
}

export type JobStatus = 'cho' | 'xep_hang' | 'dang_chay' | 'xong' | 'loi' | 'da_huy' | 'tam_dung'

export interface Job {
  id: string
  type: string
  projectId: string | null
  sceneId: string | null
  accountId: string | null
  laneId: string | null
  status: JobStatus
  progress: number
  step: string | null
  attempt: number
  errorCode: string | null
  errorMsg: string | null
  createdAt: number
  startedAt: number | null
  endedAt: number | null
}

export interface Account {
  id: string
  service: ServiceId
  label: string
  loggedIn: boolean
  isPro: boolean
  proxy: string | null
  quotaUsed: number
  quotaDay: string | null
  profileDir: string
  sessionCount: number
  createdAt: number
}

export interface Lane {
  id: string
  accountId: string
  sessionNo: number
  status: string
  running: number
  maxRunning: number
  credits: number | null
  cooldownUntil: number | null
  lastError: string | null
}

export interface Skill {
  id: string
  name: string
  group: string
  gemUrl: string | null
  accountId: string | null
  bodyMd: string
  version: number
  updatedAt: number
  gemStatus: 'unknown' | 'ok' | 'error'
}

export interface SystemCheck {
  ok: boolean
  detail: string
  version?: string | null
  /** Đường dẫn thật của công cụ sau khi dò, nếu tìm thấy. */
  path?: string | null
}

export interface ServiceHealth {
  id: ServiceId
  name: string
  loggedIn: boolean
  accountLabel: string | null
  ok: boolean
}

export interface SystemStatus {
  appVersion: string
  dataRoot: string | null
  chrome: SystemCheck & { path: string | null }
  ffmpeg: SystemCheck
  ffprobe: SystemCheck
  ytdlp: SystemCheck
  disk: { freeBytes: number; totalBytes: number; freeGb: number; low: boolean } | null
  ram: { totalBytes: number; freeBytes: number; usedPercent: number; low: boolean }
  cpu: { cores: number; usagePercent: number }
  services: ServiceHealth[]
  queue: { running: number; queued: number; paused: boolean }
  sessions: number
  onboardingDone: boolean
  checkedAt: number
}

export interface SystemTick {
  ramUsedPercent: number
  cpuUsagePercent: number
  diskFreeGb: number | null
  running: number
  queued: number
  attention: number
  checkedAt: number
}

export interface AppInfo {
  version: string
  dataRoot: string | null
  needsSetup: boolean
  platform: string
  resourcesDir: string
  userDataDir: string
  ffmpegBundled: boolean
  electron: string
  node: string
  chrome: string
}

export interface AttentionItem {
  id: string
  kind: string
  title: string
  detail: string
  service?: ServiceId | null
  actionLabel?: string | null
  actionKind?: string | null
  projectId?: string | null
  createdAt: number
  read: boolean
}

export type LoginState = 'da_dang_nhap' | 'chua_dang_nhap' | 'chua_ro'

export interface LoginCheckResult {
  state: LoginState
  loggedIn: boolean | null
  messageVi: string
  url: string | null
  checkedAt: number
}

export interface BrowserSessionInfo {
  id: string
  service: ServiceId
  label: string
  accountId: string | null
  laneId: string | null
  pid: number
  port: number
  profileDir: string
  openedAt: number
  alive: boolean
  isOurs: boolean
  keepOpen: boolean
}

export interface ExportInfo {
  width: number
  height: number
  fps: number
  durationSeconds: number
  estimatedBytes: number
}

export interface AppSettings {
  dataRoot: string
  onboardingStep: number
  onboardingDone: boolean
  sceneThreshold: number
  sceneMinDuration: number
  duplicateThreshold: number
  upscale2k: boolean
  cookieFile: string
  ytdlpPath: string
  chromePath: string
  navDelayMin: number
  navDelayMax: number
  actionTimeoutMs: number
  flowImagesPerScene: number
  flowMaxTabs: number
  /**
   * Model Nano Banana dùng khi chạy Flow, lưu theo nhãn hiển thị trên Flow
   * (ví dụ "Nano Banana 2.1"). Giá trị cũ "2.1"/"3" vẫn được chấp nhận.
   */
  flowModel: string
  fireflyDailyLimit: number
  fireflyBrush: number
  museMaxPerLane: number
  museClipSeconds: number
  museTimeoutMs: number
  geminiMode: 'web' | 'api'
  geminiImageCommand: string
  geminiVideoCommand: string
  removeLogo: boolean
  fireflyUrl: string
  /** Toạ độ góc trên-trái của vùng logo, tính theo % chiều rộng ảnh 9:16. */
  fireflyLogoX: number
  /** Toạ độ góc trên-trái của vùng logo, tính theo % chiều cao ảnh 9:16. */
  fireflyLogoY: number
  /** Chiều rộng vùng logo, tính theo % chiều rộng ảnh 9:16. */
  fireflyLogoW: number
  /** Chiều cao vùng logo, tính theo % chiều cao ảnh 9:16. */
  fireflyLogoH: number
  keepBrowserOpen: boolean
  chromeWindowSize: string
  autoLaunch: boolean
  soundOnAttention: boolean
  logsDays: number
  minFreeGb: number
  exportDir: string
  hardwareEncode: 'auto' | 'nvenc' | 'qsv' | 'cpu'
  theme: 'dark' | 'light'
  gemUrl: string
  flowUrl: string
  /** Kho GitHub phát hành bản mới, dạng "ten-tai-khoan/FoodClip" hoặc link đầy đủ. */
  updateRepo: string
}

export type UpdateState = 'chua_kiem_tra' | 'dang_kiem_tra' | 'moi_nhat' | 'co_ban_moi' | 'dang_tai' | 'san_sang' | 'loi'

export interface UpdateInfo {
  state: UpdateState
  currentVersion: string
  latestVersion: string | null
  configured: boolean
  repo: string
  notes: string | null
  publishedAt: string | null
  assetName: string | null
  assetSize: number | null
  downloadUrl: string | null
  pageUrl: string | null
  percent: number | null
  messageVi: string
  checkedAt: number
}

export interface ToolEnsureResult {
  ytdlpPath: string
  installed: boolean
}

/** Tiến trình tự cài công cụ tải video (yt-dlp). */
export interface ToolProgress {
  stage: 'kiem_tra' | 'dang_tai' | 'xong' | 'loi'
  percent: number | null
  message: string
}

export interface AppError {
  code: string
  messageVi: string
  fixHint?: string
  actionLabel?: string
  details?: Record<string, unknown>
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: AppError }

export interface CreateProjectInput {
  name: string
  productName?: string
  productInfo?: string
  caption?: string
  hashtags?: string
}

/** Kết quả kiểm tra tên dự án khi người dùng đang nhập (không ném lỗi). */
export interface ProjectNameCheck {
  ok: boolean
  /** Tên đã được làm sạch để lưu. */
  value: string
  reason: 'length' | 'invalid' | 'reserved' | 'duplicate' | null
  messageVi: string | null
}

export interface UpdateProjectMetaInput {
  caption?: string | null
  hashtags?: string | null
  productName?: string | null
  productInfo?: string | null
  sourceUrl?: string | null
  templateId?: string | null
  status?: string
}

export interface ExcelRowProjectInput {
  projectId?: string | null
  name: string
  sourceUrl: string | null
  caption: string | null
  hashtags: string | null
  productName: string | null
  productInfo: string | null
  sourceFileName: string | null
  status: string
}

export interface ExcelWriteSuccess {
  ok: true
  file: string
  row: number
}

export interface ExcelWriteFailure {
  ok: false
  errorCode: string
  messageVi: string
}

export type ExcelWriteOutcome = ExcelWriteSuccess | ExcelWriteFailure

export interface ProjectOpenResult {
  project: Project
  scenes: Scene[]
}

export interface SkillCreateInput {
  name: string
  group?: string
}

export interface SkillSaveInput {
  id: string
  name?: string
  group?: string
  gemUrl?: string | null
  accountId?: string | null
  bodyMd?: string
}

export interface AccountCreateInput {
  service: ServiceId
  label: string
  sessionCount?: number
  isPro?: boolean
}

export interface BrowserIsolationReport {
  chromePath: string | null
  sessions: BrowserSessionInfo[]
  foreignPorts: number[]
  ok: boolean
  notes: string[]
  checkedAt: number
}

export interface OnboardingState {
  step: number
  done: boolean
  dataRoot: string | null
}

export interface DiagReport {
  app: { version: string; electron: string; node: string; chrome: string }
  dataRoot: string | null
  userDataDir: string
  resourcesDir: string
  chrome: { ok: boolean; path: string | null }
  ffmpeg: SystemCheck
  ffprobe: SystemCheck
  ytdlp: SystemCheck
  disk: SystemStatus['disk']
  ram: SystemStatus['ram']
  cpu: SystemStatus['cpu']
  workers: Array<{ name: string; status: string; pid: number | null; uptimeMs: number }>
  settings: AppSettings
  notes: string[]
}

export const emptyProjectSummary = (id: string, name: string): ProjectSummary => ({
  id,
  name,
  slug: id,
  stepCurrent: 1,
  stepStatus: [0, 0, 0, 0, 0, 0, 0, 0],
  orderLocked: false,
  coverPath: null,
  coverUrl: null,
  folderPath: '',
  sceneCount: 0,
  exportedAt: null,
  createdAt: Date.now(),
  updatedAt: Date.now()
})
