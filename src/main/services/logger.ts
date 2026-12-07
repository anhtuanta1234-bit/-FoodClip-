import fs from 'node:fs'
import path from 'node:path'

type LogLevel = 'info' | 'warn' | 'error' | 'debug'

let logDir: string | null = null

export function initLogger(dir: string): void {
  logDir = dir
  fs.mkdirSync(dir, { recursive: true })
}

function write(level: LogLevel, scope: string, message: string, extra?: unknown): void {
  const stamp = new Date().toISOString()
  const line = `[${stamp}] [${level.toUpperCase()}] [${scope}] ${message}${extra !== undefined ? ' ' + safeJson(extra) : ''}`
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
  if (!logDir) return
  try {
    const day = new Date().toISOString().slice(0, 10)
    fs.appendFileSync(path.join(logDir, `app-${day}.log`), line + '\n', 'utf8')
  } catch {
    // Logging must never crash the app.
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function cleanupOldLogs(dir: string, days: number): void {
  try {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
    for (const name of fs.readdirSync(dir)) {
      if (!name.startsWith('app-') || !name.endsWith('.log')) continue
      const full = path.join(dir, name)
      const stat = fs.statSync(full)
      if (stat.mtimeMs < cutoff) fs.rmSync(full, { force: true })
    }
  } catch {
    // ignore
  }
}

export const logger = {
  info: (scope: string, message: string, extra?: unknown) => write('info', scope, message, extra),
  warn: (scope: string, message: string, extra?: unknown) => write('warn', scope, message, extra),
  error: (scope: string, message: string, extra?: unknown) => write('error', scope, message, extra),
  debug: (scope: string, message: string, extra?: unknown) => write('debug', scope, message, extra)
}
