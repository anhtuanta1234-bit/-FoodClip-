import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { app } from 'electron'
import type { ServiceHealth, ServiceId, SystemCheck, SystemStatus } from '@shared/types'
import { SERVICES } from '@shared/constants'
import { getBootPaths, resourcesDir } from '../paths'
import { getAllSettings } from './settings'
import { getDb } from '../db'

let cachedTools: { at: number; ffmpeg: SystemCheck; ffprobe: SystemCheck; ytdlp: SystemCheck; chrome: SystemCheck & { path: string | null } } | null = null

function findOnPath(exe: string): string | null {
  const result = spawnSync('where', [exe], { encoding: 'utf8', windowsHide: true, timeout: 4000 })
  if (result.status !== 0 || !result.stdout) return null
  const first = result.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean)
  return first ?? null
}

function fileExists(file: string | null | undefined): file is string {
  return Boolean(file && fs.existsSync(file))
}

function chromeCandidates(override: string): string[] {
  const list = [
    override,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe')
  ].filter(Boolean)
  return list
}

function checkBinary(file: string | null, versionArgs: string[]): SystemCheck {
  if (!file) return { ok: false, detail: 'Chưa tìm thấy', version: null, path: null }
  try {
    const result = spawnSync(file, versionArgs, { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim()
    const version = output.split(/\r?\n/)[0]?.slice(0, 120) ?? null
    return { ok: result.status === 0, detail: version ?? file, version, path: file }
  } catch {
    return { ok: false, detail: 'Không chạy được', version: null, path: file }
  }
}

function toolStatus(force = false): NonNullable<typeof cachedTools> {
  if (!cachedTools || force || Date.now() - cachedTools.at > 30000) {
    const settings = getAllSettings()
    const chromePath = chromeCandidates(settings.chromePath).find(fileExists) ?? null
    const bundledDir = path.join(resourcesDir(), 'bin')
    const ffmpegPath = [path.join(bundledDir, 'ffmpeg.exe'), findOnPath('ffmpeg')].find(fileExists) ?? null
    const ffprobePath = [path.join(bundledDir, 'ffprobe.exe'), findOnPath('ffprobe')].find(fileExists) ?? null
    const rootYtdlp = getBootPaths().dataRoot ? path.join(getBootPaths().dataRoot!, 'CongCu', 'yt-dlp.exe') : null
    const ytdlpPath = [settings.ytdlpPath, rootYtdlp, findOnPath('yt-dlp')].find(fileExists) ?? null
    cachedTools = {
      at: Date.now(),
      chrome: chromePath
        ? { ok: true, detail: 'Đã tìm thấy Chrome', version: null, path: chromePath }
        : { ok: false, detail: 'Chưa tìm thấy Chrome', version: null, path: null },
      ffmpeg: checkBinary(ffmpegPath, ['-version']),
      ffprobe: checkBinary(ffprobePath, ['-version']),
      ytdlp: checkBinary(ytdlpPath, ['--version'])
    }
  }
  return cachedTools
}

let cpuPrev = os.cpus()
let cpuPrevTime = Date.now()
let cpuLastPercent = 0

function readCpuPercent(): number {
  const now = Date.now()
  if (now - cpuPrevTime < 400) return cpuLastPercent
  const current = os.cpus()
  let idle = 0
  let total = 0
  for (let i = 0; i < Math.min(current.length, cpuPrev.length); i += 1) {
    const a = current[i]!.times
    const b = cpuPrev[i]!.times
    const idleDelta = a.idle - b.idle
    const totalDelta = (a.user + a.nice + a.sys + a.idle + a.irq) - (b.user + b.nice + b.sys + b.idle + b.irq)
    idle += Math.max(0, idleDelta)
    total += Math.max(0, totalDelta)
  }
  cpuPrev = current
  cpuPrevTime = now
  cpuLastPercent = total > 0 ? Math.max(0, Math.min(100, Math.round((1 - idle / total) * 100))) : 0
  return cpuLastPercent
}

function diskInfo(root: string | null, minFreeGb: number): SystemStatus['disk'] {
  if (!root) return null
  try {
    const stat = fs.statfsSync(root)
    const freeBytes = stat.bsize * stat.bavail
    const totalBytes = stat.bsize * stat.blocks
    const freeGb = freeBytes / (1024 ** 3)
    return { freeBytes, totalBytes, freeGb, low: freeGb < minFreeGb }
  } catch {
    return null
  }
}

function serviceHealth(): ServiceHealth[] {
  const rows = getDb().all<{ service: ServiceId; label: string }>(
    `SELECT DISTINCT service, label FROM accounts WHERE logged_in = 1 ORDER BY label`
  )
  return SERVICES.map((service) => {
    const match = rows.find((row) => row.service === service.id)
    return {
      id: service.id,
      name: service.name,
      loggedIn: Boolean(match),
      accountLabel: match?.label ?? null,
      ok: Boolean(match)
    }
  })
}

function queueSummary(): { running: number; queued: number; paused: boolean } {
  const running = getDb().get<{ n: number }>(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'dang_chay'`)
  const queued = getDb().get<{ n: number }>(`SELECT COUNT(*) AS n FROM jobs WHERE status IN ('cho', 'xep_hang')`)
  return { running: running?.n ?? 0, queued: queued?.n ?? 0, paused: false }
}

export function getSystemStatus(force = false): SystemStatus {
  const settings = getAllSettings()
  const tools = toolStatus(force)
  const disk = diskInfo(getBootPaths().dataRoot, settings.minFreeGb)
  const total = os.totalmem()
  const free = os.freemem()
  const ramUsedPercent = Math.round((1 - free / total) * 100)
  const sessions = getDb().get<{ n: number }>('SELECT COUNT(*) AS n FROM browser_sessions')?.n ?? 0
  return {
    appVersion: app.getVersion(),
    dataRoot: getBootPaths().dataRoot,
    chrome: tools.chrome,
    ffmpeg: tools.ffmpeg,
    ffprobe: tools.ffprobe,
    ytdlp: tools.ytdlp,
    disk,
    ram: {
      totalBytes: total,
      freeBytes: free,
      usedPercent: ramUsedPercent,
      low: total < 16 * 1024 ** 3 || free < 1.5 * 1024 ** 3
    },
    cpu: { cores: os.cpus().length, usagePercent: readCpuPercent() },
    services: serviceHealth(),
    queue: queueSummary(),
    sessions,
    onboardingDone: settings.onboardingDone,
    checkedAt: Date.now()
  }
}

export function getToolStatus(force = false): ReturnType<typeof toolStatus> {
  return toolStatus(force)
}

export function getQueueSummary(): { running: number; queued: number; paused: boolean } {
  return queueSummary()
}
