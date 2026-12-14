import type { AppSettings, ServiceMeta, StepMeta } from './types'

export const APP_NAME = 'FoodClip'
export const APP_TAGLINE = 'Xưởng làm video đồ ăn vặt tự động'
export const PACKAGE_NAME = 'food-clip'
export const APP_ID = 'com.foodclip.app'
// Giữ khớp với trường "version" trong package.json.
export const APP_VERSION = '0.10.2'
export const MIN_WINDOW = { width: 1280, height: 760 }
export const DEFAULT_WINDOW = { width: 1400, height: 900 }

export const POINTER_DIR_NAME = 'FoodClip'
export const LEGACY_POINTER_DIR_NAME = 'FoodTool'
export const POINTER_FILE_NAME = 'goc.json'
export const DEFAULT_DATA_ROOT = 'E:\\FoodClip'
export const LEGACY_DATA_ROOT = 'E:\\FoodTool'

/** Thư mục gốc chứa toàn bộ video/dự án: <nơi lưu>/output/video/<ngày>/... */
export const OUTPUT_FOLDER = 'output'
export const VIDEO_OUTPUT_PARTS = ['output', 'video'] as const

export const DATA_FOLDERS = [
  'App',
  'output',
  'KyNang',
  'TrinhDuyet',
  'Nhac',
  'NhatKy',
  'CauHinh',
  'DuLieuApp',
  'TamThoi',
  'CongCu',
  'SaoLuu'
] as const

/** Thư mục cũ để bắt các chỗ dùng đồ gộp dữ liệu sang bộ cũ mới. */
export const LEGACY_DATA_FOLDERS = ['DuAn', 'Excel'] as const

export const PROJECT_FOLDERS = [
  '01_nguon',
  '02_canh',
  '03_prompt_anh',
  '04_anh',
  '04_anh\\_tamanhxoalogo',
  '04_anh_san_pham',
  '05_prompt_video',
  '05_anh_flow',
  '06_video',
  '07_giong',
  '08_xuat',
  '.thumbs'
] as const

/** Quy trình 7 bước khi tắt xóa logo. */
export const STEPS_7: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'Lấy cảnh', short: 'Lấy cảnh' },
  { id: 2, key: 'promptImage', name: 'Prompt ảnh', short: 'Prompt ảnh' },
  { id: 3, key: 'generateImage', name: 'Tạo ảnh', short: 'Tạo ảnh' },
  { id: 4, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 5, key: 'generateVideo', name: 'Tạo video', short: 'Tạo video' },
  { id: 6, key: 'edit', name: 'Dựng & giọng', short: 'Dựng & giọng' },
  { id: 7, key: 'export', name: 'Xuất video', short: 'Xuất video' }
]

/** Quy trình 8 bước khi bật xóa logo: xóa logo là Bước 4. */
export const STEPS_8: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'Lấy cảnh', short: 'Lấy cảnh' },
  { id: 2, key: 'promptImage', name: 'Prompt ảnh', short: 'Prompt ảnh' },
  { id: 3, key: 'generateImage', name: 'Tạo ảnh', short: 'Tạo ảnh' },
  { id: 4, key: 'removeLogo', name: 'Xóa logo', short: 'Xóa logo' },
  { id: 5, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 6, key: 'generateVideo', name: 'Tạo video', short: 'Tạo video' },
  { id: 7, key: 'edit', name: 'Dựng & giọng', short: 'Dựng & giọng' },
  { id: 8, key: 'export', name: 'Xuất video', short: 'Xuất video' }
]

/** Danh sách bước theo cài đặt xóa logo. */
export function getSteps(removeLogo: boolean): StepMeta[] {
  return removeLogo ? STEPS_8 : STEPS_7
}

/** Giữ tên cũ cho nơi chỉ cần quy trình 7 bước. */
export const STEPS = STEPS_7

export const MAX_STEPS = 8
/**
 * Câu lệnh mặc định gửi Gem. KHÔNG được đổi: đây là lệnh cố định của quy trình.
 *  - Bước 2 (prompt ảnh): @nano-banana-doi-boi-canh-san-pham
 *  - Prompt video:        @prompt-video-review-thực
 */
export const GEMINI_IMAGE_COMMAND = '@nano-banana-doi-boi-canh-san-pham'
export const GEMINI_VIDEO_COMMAND = '@prompt-video-review-thực'

export const SERVICES: ServiceMeta[] = [
  { id: 'gemini', name: 'Gemini', loginUrl: 'https://gemini.google.com/app', color: '#4285F4' },
  { id: 'flow', name: 'Google Flow', loginUrl: 'https://labs.google/fx/vi/tools/flow', color: '#FF7A1A' },
  { id: 'muse', name: 'Muse', loginUrl: 'https://muse.ai', color: '#A78BFA' },
  { id: 'firefly', name: 'Adobe Firefly', loginUrl: 'https://firefly.adobe.com', color: '#FF3D6E' }
]

export const STEP_STATUS = {
  todo: 0,
  doing: 1,
  done: 2,
  review: 3
} as const

export const DEFAULT_SETTINGS: AppSettings = {
  dataRoot: '',
  onboardingStep: 1,
  onboardingDone: false,
  sceneThreshold: 0.25,
  sceneMinDuration: 0.6,
  duplicateThreshold: 0.9,
  upscale2k: true,
  cookieFile: '',
  ytdlpPath: '',
  chromePath: '',
  navDelayMin: 1500,
  navDelayMax: 3500,
  actionTimeoutMs: 20000,
  flowImagesPerScene: 4,
  flowMaxTabs: 4,
  flowModel: 'Nano Banana 2.1',
  fireflyDailyLimit: 3,
  fireflyBrush: 16,
  museMaxPerLane: 4,
  museClipSeconds: 8,
  museTimeoutMs: 600000,
  geminiMode: 'web',
  geminiImageCommand: GEMINI_IMAGE_COMMAND,
  geminiVideoCommand: GEMINI_VIDEO_COMMAND,
  removeLogo: false,
  fireflyUrl: 'https://firefly.adobe.com',
  fireflyLogoX: 80.1,
  fireflyLogoY: 88.9,
  fireflyLogoW: 6.8,
  fireflyLogoH: 3.8,
  keepBrowserOpen: true,
  chromeWindowSize: '1440x920',
  autoLaunch: false,
  soundOnAttention: true,
  logsDays: 14,
  minFreeGb: 10,
  exportDir: '',
  hardwareEncode: 'auto',
  theme: 'dark',
  gemUrl: '',
  flowUrl: 'https://labs.google/fx/vi/tools/flow',
  updateRepo: 'anhtuanta1234-bit/-FoodClip-'
}

/** Danh sách model Nano Banana trên Google Flow mà tool đã biết. */
export const FLOW_MODELS: Array<{ id: string; label: string }> = [
  { id: 'nano-banana-2-lite', label: 'Nano Banana 2 Lite' },
  { id: 'nano-banana-2.1', label: 'Nano Banana 2.1' },
  { id: 'nano-banana-3', label: 'Nano Banana 3' }
]

export const DEFAULT_SKILLS = [
  {
    id: 'skill-prompt-image',
    name: 'Biên kịch ảnh sản phẩm',
    group: 'prompt-image',
    groupLabel: 'Prompt ảnh',
    file: 'bien-kich-anh-san-pham.md'
  },
  {
    id: 'skill-prompt-video',
    name: 'Đạo diễn video',
    group: 'prompt-video',
    groupLabel: 'Prompt video',
    file: 'dao-dien-video.md'
  },
  {
    id: 'skill-voice',
    name: 'Biên tập lời bán hàng',
    group: 'voice',
    groupLabel: 'Giọng đọc',
    file: 'bien-tap-loi-ban-hang.md'
  }
] as const

export const SKILL_GROUPS = [
  { id: 'prompt-image', label: 'Prompt ảnh', tone: 'info' },
  { id: 'prompt-video', label: 'Prompt video', tone: 'accent' },
  { id: 'voice', label: 'Giọng đọc', tone: 'success' }
] as const

export const MUSE_MAX_PER_LANE = 4
export const FIREFLY_DAILY_LIMIT = 3
export const FLOW_MAX_TABS = 4
