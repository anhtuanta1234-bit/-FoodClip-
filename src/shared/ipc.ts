export const IPC = {
  appInfo: 'app:info',
  appReload: 'app:reload',
  appRelaunch: 'app:relaunch',
  appChooseDataRoot: 'app:choose-data-root',
  appOpenPath: 'app:open-path',
  appOpenExternal: 'app:open-external',
  appMinimize: 'app:minimize',
  appToggleMaximize: 'app:toggle-maximize',
  appIsMaximized: 'app:is-maximized',
  appClose: 'app:close',

  onboardingGet: 'onboarding:get',
  onboardingSetStep: 'onboarding:set-step',
  onboardingComplete: 'onboarding:complete',

  projectsList: 'projects:list',
  projectsCreate: 'projects:create',
  projectsCheckName: 'projects:check-name',
  projectsOpen: 'projects:open',
  projectsRename: 'projects:rename',
  projectsDuplicate: 'projects:duplicate',
  projectsRemove: 'projects:remove',
  projectsTouchStep: 'projects:touch-step',
  projectsUpdate: 'projects:update',
  projectsSetOrderLocked: 'projects:set-order-locked',
  projectsMarkReviewLater: 'projects:mark-review-later',

  scenesCreate: 'scenes:create',
  scenesUpdate: 'scenes:update',
  scenesDelete: 'scenes:delete',
  scenesReorder: 'scenes:reorder',
  scenesImport: 'scenes:import',
  scenesPrepareSource: 'scenes:prepare-source',
  scenesSmartSort: 'scenes:smart-sort',
  scenesSaveGemPrompt: 'scenes:save-gem-prompt',
  scenesSaveVideoPrompt: 'scenes:save-video-prompt',

  geminiRun: 'gemini:run',
  geminiStop: 'gemini:stop',
  geminiConfirm: 'gemini:confirm',
  geminiEvent: 'gemini:event',

  videoPromptRun: 'video-prompt:run',
  videoPromptConfirm: 'video-prompt:confirm',
  videoPromptEvent: 'video-prompt:event',

  fireflyRun: 'firefly:run',
  fireflyRunAll: 'firefly:run-all',
  fireflyConfirm: 'firefly:confirm',
  fireflyClose: 'firefly:close',
  fireflyReset: 'firefly:reset',
  fireflyPick: 'firefly:pick',
  fireflySwitchAccount: 'firefly:switch-account',
  fireflyStopAll: 'firefly:stop-all',
  fireflyStopScene: 'firefly:stop-scene',
  fireflyResume: 'firefly:resume',
  fireflyEvent: 'firefly:event',

  flowRun: 'flow:run',
  flowRunAll: 'flow:run-all',
  flowChoose: 'flow:choose',
  flowConfirm: 'flow:confirm',
  flowClose: 'flow:close',
  flowCheckModels: 'flow:check-models',
  flowStopAll: 'flow:stop-all',
  flowStopScene: 'flow:stop-scene',
  flowReset: 'flow:reset',
  flowEvent: 'flow:event',

  excelAppend: 'excel:append',
  excelUpdateStatus: 'excel:update-status',

  systemStatus: 'system:status',

  toolsEnsure: 'tools:ensure',
  toolsEvent: 'tools:event',

  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateInstall: 'update:install',
  updateConsumeSuccess: 'update:consume-success',
  updateEvent: 'update:event',

  settingsGetAll: 'settings:get-all',
  settingsSet: 'settings:set',
  settingsResetGroup: 'settings:reset-group',

  skillsList: 'skills:list',
  skillsCreate: 'skills:create',
  skillsSave: 'skills:save',
  skillsCheckGem: 'skills:check-gem',

  accountsList: 'accounts:list',
  accountsCreate: 'accounts:create',
  accountsRename: 'accounts:rename',
  accountsRemove: 'accounts:remove',
  accountsOpenLogin: 'accounts:open-login',
  accountsOpenPlain: 'accounts:open-plain',
  accountsCheck: 'accounts:check',
  accountsConfirmLogin: 'accounts:confirm-login',

  browserSessions: 'browser:sessions',
  browserClose: 'browser:close',
  browserEvent: 'browser:event',

  queueSummary: 'queue:summary',
  queuePause: 'queue:pause',
  queueResume: 'queue:resume',

  diagRun: 'diag:run',
  diagBrowserIsolation: 'diag:browser-isolation',
  diagOpenLogFolder: 'diag:open-log-folder',

  attentionList: 'attention:list',
  attentionMarkRead: 'attention:mark-read',
  attentionClear: 'attention:clear',

  systemTickEvent: 'system:tick',
  jobsEvent: 'job:update',
  attentionEvent: 'attention:new'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
