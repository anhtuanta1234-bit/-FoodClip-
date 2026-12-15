import { DEFAULT_SETTINGS } from '@shared/constants'
import type { AppSettings } from '@shared/types'
import { getDb } from '../db'

/** Cache cài đặt trong bộ nhớ: đọc lại SQLite mỗi lần gọi (kể cả mỗi frame chiếu) làm main thread giật lag. */
let settingsCache: AppSettings | null = null

export function getAllSettings(): AppSettings {
  if (settingsCache) return structuredClone(settingsCache)
  const rows = getDb().all<{ key: string; value_json: string }>('SELECT key, value_json FROM settings')
  const stored: Record<string, unknown> = {}
  for (const row of rows) {
    try {
      stored[row.key] = JSON.parse(row.value_json)
    } catch {
      // ignore corrupt value
    }
  }
  settingsCache = { ...DEFAULT_SETTINGS, ...stored } as AppSettings
  return structuredClone(settingsCache)
}

export function getSetting<K extends keyof AppSettings>(key: K): AppSettings[K] {
  return getAllSettings()[key]
}

export function setSettings(patch: Partial<AppSettings>): AppSettings {
  settingsCache = null
  const db = getDb()
  db.transaction(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in DEFAULT_SETTINGS)) continue
      db.run(
        'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
        key,
        JSON.stringify(value)
      )
    }
  })
  return getAllSettings()
}

export function resetSettingsGroup(keys: Array<keyof AppSettings>): AppSettings {
  const patch: Partial<AppSettings> = {}
  for (const key of keys) {
    if (key in DEFAULT_SETTINGS) patch[key] = DEFAULT_SETTINGS[key] as never
  }
  return setSettings(patch)
}

export function getOnboarding(): { step: number; done: boolean; dataRoot: string | null } {
  const settings = getAllSettings()
  return {
    step: settings.onboardingStep,
    done: settings.onboardingDone,
    dataRoot: settings.dataRoot || null
  }
}
