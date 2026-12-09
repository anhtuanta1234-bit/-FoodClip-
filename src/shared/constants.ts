import type { AppSettings, ServiceMeta, StepMeta } from './types'

export const APP_NAME = 'FoodClip'
export const APP_TAGLINE = 'XÃ†Â°Ã¡Â»Å¸ng lÃƒ m video Ã„â€˜Ã¡Â»â€œ Ã„Æ’n vÃ¡ÂºÂ·t tÃ¡Â»Â± Ã„â€˜Ã¡Â»â„¢ng'
export const PACKAGE_NAME = 'food-clip'
export const APP_ID = 'com.foodclip.app'
// GiÃ¡Â»Â¯ khÃ¡Â»â€ºp vÃ¡Â»â€ºi trÃ†Â°Ã¡Â»Âng "version" trong package.json.
export const APP_VERSION = '0.4.3'
export const MIN_WINDOW = { width: 1280, height: 760 }
export const DEFAULT_WINDOW = { width: 1400, height: 900 }

export const POINTER_DIR_NAME = 'FoodClip'
export const LEGACY_POINTER_DIR_NAME = 'FoodTool'
export const POINTER_FILE_NAME = 'goc.json'
export const DEFAULT_DATA_ROOT = 'E:\\FoodClip'
export const LEGACY_DATA_ROOT = 'E:\\FoodTool'

/** ThÃ†Â° mÃ¡Â»Â¥c gÃ¡Â»â€˜c chÃ¡Â»Â©a toÃƒ n bÃ¡Â»â„¢ video/dÃ¡Â»Â± ÃƒÂ¡n: <nÃ†Â¡i lÃ†Â°u>/output/video/<ngÃƒ y>/... */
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

/** ThÃ†Â° mÃ¡Â»Â¥c cÃ¡Â»Â§a bÃ¡Â»â€˜ cÃ¡Â»Â¥c cÃ…Â©, chÃ¡Â»â€° dÃƒÂ¹ng Ã„â€˜Ã¡Â»Æ’ gÃ¡Â»â„¢p dÃ¡Â»Â¯ liÃ¡Â»â€¡u sang bÃ¡Â»â€˜ cÃ¡Â»Â¥c mÃ¡Â»â€ºi. */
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

/** Quy trÃƒÂ¬nh 7 bÃ†Â°Ã¡Â»â€ºc khi tÃ¡ÂºÂ¯t xoÃƒÂ¡ logo. */
export const STEPS_7: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'LÃ¡ÂºÂ¥y cÃ¡ÂºÂ£nh', short: 'LÃ¡ÂºÂ¥y cÃ¡ÂºÂ£nh' },
  { id: 2, key: 'promptImage', name: 'Prompt Ã¡ÂºÂ£nh', short: 'Prompt Ã¡ÂºÂ£nh' },
  { id: 3, key: 'generateImage', name: 'TÃ¡ÂºÂ¡o Ã¡ÂºÂ£nh', short: 'TÃ¡ÂºÂ¡o Ã¡ÂºÂ£nh' },
  { id: 4, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 5, key: 'generateVideo', name: 'TÃ¡ÂºÂ¡o video', short: 'TÃ¡ÂºÂ¡o video' },
  { id: 6, key: 'edit', name: 'DÃ¡Â»Â±ng & giÃ¡Â»Âng', short: 'DÃ¡Â»Â±ng & giÃ¡Â»Âng' },
  { id: 7, key: 'export', name: 'XuÃ¡ÂºÂ¥t video', short: 'XuÃ¡ÂºÂ¥t video' }
]

/** Quy trÃƒÂ¬nh 8 bÃ†Â°Ã¡Â»â€ºc khi bÃ¡ÂºÂ­t xoÃƒÂ¡ logo: xoÃƒÂ¡ logo lÃƒ  BÃ†Â°Ã¡Â»â€ºc 4. */
export const STEPS_8: StepMeta[] = [
  { id: 1, key: 'scenes', name: 'LÃ¡ÂºÂ¥y cÃ¡ÂºÂ£nh', short: 'LÃ¡ÂºÂ¥y cÃ¡ÂºÂ£nh' },
  { id: 2, key: 'promptImage', name: 'Prompt Ã¡ÂºÂ£nh', short: 'Prompt Ã¡ÂºÂ£nh' },
  { id: 3, key: 'generateImage', name: 'TÃ¡ÂºÂ¡o Ã¡ÂºÂ£nh', short: 'TÃ¡ÂºÂ¡o Ã¡ÂºÂ£nh' },
  { id: 4, key: 'removeLogo', name: 'XoÃƒÂ¡ logo', short: 'XoÃƒÂ¡ logo' },
  { id: 5, key: 'promptVideo', name: 'Prompt vid', short: 'Prompt vid' },
  { id: 6, key: 'generateVideo', name: 'TÃ¡ÂºÂ¡o video', short: 'TÃ¡ÂºÂ¡o video' },
  { id: 7, key: 'edit', name: 'DÃ¡Â»Â±ng & giÃ¡Â»Âng', short: 'DÃ¡Â»Â±ng & giÃ¡Â»Âng' },
  { id: 8, key: 'export', name: 'XuÃ¡ÂºÂ¥t video', short: 'XuÃ¡ÂºÂ¥t video' }
]

/** Danh sÃƒÂ¡ch bÃ†Â°Ã¡Â»â€ºc theo cÃƒ i Ã„â€˜Ã¡ÂºÂ·t xoÃƒÂ¡ logo. */
export function getSteps(removeLogo: boolean): StepMeta[] {
  return removeLogo ? STEPS_8 : STEPS_7
}

/** GiÃ¡Â»Â¯ tÃƒÂªn cÃ…Â© cho nÃ†Â¡i chÃ¡Â»â€° cÃ¡ÂºÂ§n quy trÃƒÂ¬nh 7 bÃ†Â°Ã¡Â»â€ºc. */
export const STEPS = STEPS_7

export const MAX_STEPS = 8
export const GEMINI_IMAGE_COMMAND = '@nano-banana-doi-boi-canh-san-pham'
export const GEMINI_VIDEO_COMMAND = '@prompt-video-review-thÃ¡Â»Â±c'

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
    name: 'BiÃƒÂªn kÃ¡Â»â€¹ch Ã¡ÂºÂ£nh sÃ¡ÂºÂ£n phÃ¡ÂºÂ©m',
    group: 'prompt-image',
    groupLabel: 'Prompt Ã¡ÂºÂ£nh',
    file: 'bien-kich-anh-san-pham.md'
  },
  {
    id: 'skill-prompt-video',
    name: 'Ã„ÂÃ¡ÂºÂ¡o diÃ¡Â»â€¦n video',
    group: 'prompt-video',
    groupLabel: 'Prompt video',
    file: 'dao-dien-video.md'
  },
  {
    id: 'skill-voice',
    name: 'BiÃƒÂªn tÃ¡ÂºÂ­p lÃ¡Â»Âi bÃƒÂ¡n hÃƒ ng',
    group: 'voice',
    groupLabel: 'GiÃ¡Â»Âng Ã„â€˜Ã¡Â»Âc',
    file: 'bien-tap-loi-ban-hang.md'
  }
] as const

export const SKILL_GROUPS = [
  { id: 'prompt-image', label: 'Prompt Ã¡ÂºÂ£nh', tone: 'info' },
  { id: 'prompt-video', label: 'Prompt video', tone: 'accent' },
  { id: 'voice', label: 'GiÃ¡Â»Âng Ã„â€˜Ã¡Â»Âc', tone: 'success' }
] as const

export const MUSE_MAX_PER_LANE = 4
export const FIREFLY_DAILY_LIMIT = 3
export const FLOW_MAX_TABS = 4


