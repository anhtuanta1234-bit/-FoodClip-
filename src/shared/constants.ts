import type { AppSettings, ServiceMeta, StepMeta } from './types'

export const APP_NAME = 'FoodClip'
export const APP_TAGLINE = 'XÆ°á»Ÿng lÃ m video Ä‘á»“ Äƒn váº·t tá»± Ä‘á»™ng'
export const PACKAGE_NAME = 'food-clip'
export const APP_ID = 'com.foodclip.app'
// Giá»¯ khá»›p vá»›i trÆ°á»ng "version" trong package.json.
export const APP_VERSION = '0.4.1'
export const MIN_WINDOW = { width: 1280, height: 760 }
export const DEFAULT_WINDOW = { width: 1400, height: 900 }

export const POINTER_DIR_NAME = 'FoodClip'
export const LEGACY_POINTER_DIR_NAME = 'FoodTool'
export const POINTER_FILE_NAME = 'goc.json'
export const DEFAULT_DATA_ROOT = 'E:\\FoodClip'
export const LEGACY_DATA_ROOT = 'E:\\FoodTool'

/** ThÆ° má»¥c gá»‘c chá»©a toÃ n bá»™ video/dá»± Ã¡n: <nÆ¡i lÆ°u>/output/video/<ngÃ y>/... */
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

/** ThÆ° má»¥c cá»§a bá»‘ cá»¥c cÅ©, chá»‰ dÃ¹ng Ä‘á»ƒ gá»™p dá»¯ liá»‡u sang bá»‘ cá»¥c má»›i. */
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

/** Quy trÃ¬nh 7 bÆ°á»›c khi táº¯t xoÃ¡ logo. */
export const STEPS_7: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'Láº¥y cáº£nh', short: 'Láº¥y cáº£nh' },
  { id: 2, key: 'promptImage', name: 'Prompt áº£nh', short: 'Prompt áº£nh' },
  { id: 3, key: 'generateImage', name: 'Táº¡o áº£nh', short: 'Táº¡o áº£nh' },
  { id: 4, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 5, key: 'generateVideo', name: 'Táº¡o video', short: 'Táº¡o video' },
  { id: 6, key: 'edit', name: 'Dá»±ng & giá»ng', short: 'Dá»±ng & giá»ng' },
  { id: 7, key: 'export', name: 'Xuáº¥t video', short: 'Xuáº¥t video' }
]

/** Quy trÃ¬nh 8 bÆ°á»›c khi báº­t xoÃ¡ logo: xoÃ¡ logo lÃ  BÆ°á»›c 4. */
export const STEPS_8: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'Láº¥y cáº£nh', short: 'Láº¥y cáº£nh' },
  { id: 2, key: 'promptImage', name: 'Prompt áº£nh', short: 'Prompt áº£nh' },
  { id: 3, key: 'generateImage', name: 'Táº¡o áº£nh', short: 'Táº¡o áº£nh' },
  { id: 4, key: 'removeLogo', name: 'XoÃ¡ logo', short: 'XoÃ¡ logo' },
  { id: 5, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 6, key: 'generateVideo', name: 'Táº¡o video', short: 'Táº¡o video' },
  { id: 7, key: 'edit', name: 'Dá»±ng & giá»ng', short: 'Dá»±ng & giá»ng' },
  { id: 8, key: 'export', name: 'Xuáº¥t video', short: 'Xuáº¥t video' }
]

/** Danh sÃ¡ch bÆ°á»›c theo cÃ i Ä‘áº·t xoÃ¡ logo. */
export function getSteps(removeLogo: boolean): StepMeta[] {
  return removeLogo ? STEPS_8 : STEPS_7
}

/** Giá»¯ tÃªn cÅ© cho nÆ¡i chá»‰ cáº§n quy trÃ¬nh 7 bÆ°á»›c. */
export const STEPS = STEPS_7

export const MAX_STEPS = 8
export const GEMINI_IMAGE_COMMAND = '@nano-banana-doi-boi-canh-san-pham'
export const GEMINI_VIDEO_COMMAND = '@prompt-video-review-thá»±c'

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

export const DEFAULT_SKILLS = [
  {
    id: 'skill-prompt-image',
    name: 'BiÃªn ká»‹ch áº£nh sáº£n pháº©m',
    group: 'prompt-image',
    groupLabel: 'Prompt áº£nh',
    file: 'bien-kich-anh-san-pham.md'
  },
  {
    id: 'skill-prompt-video',
    name: 'Äáº¡o diá»…n video',
    group: 'prompt-video',
    groupLabel: 'Prompt video',
    file: 'dao-dien-video.md'
  },
  {
    id: 'skill-voice',
    name: 'BiÃªn táº­p lá»i bÃ¡n hÃ ng',
    group: 'voice',
    groupLabel: 'Giá»ng Ä‘á»c',
    file: 'bien-tap-loi-ban-hang.md'
  }
] as const

export const SKILL_GROUPS = [
  { id: 'prompt-image', label: 'Prompt áº£nh', tone: 'info' },
  { id: 'prompt-video', label: 'Prompt video', tone: 'accent' },
  { id: 'voice', label: 'Giá»ng Ä‘á»c', tone: 'success' }
] as const

export const MUSE_MAX_PER_LANE = 4
export const FIREFLY_DAILY_LIMIT = 3
export const FLOW_MAX_TABS = 4

