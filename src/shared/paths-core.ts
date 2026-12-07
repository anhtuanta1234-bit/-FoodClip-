import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_DATA_ROOT, POINTER_FILE_NAME } from './constants'
import {
  INVALID_NAME_CHARS,
  hasInvalidNameChars,
  normalizeProjectName,
  slugify,
  uniqueSlug,
  validateProjectName
} from './name-utils'

export {
  INVALID_NAME_CHARS,
  hasInvalidNameChars,
  normalizeProjectName,
  slugify,
  uniqueSlug,
  validateProjectName
}

export function isPathInside(root: string, candidate: string): boolean {
  if (!root || !candidate) return false
  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(candidate)
  const rootCmp = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot
  const candidateCmp = process.platform === 'win32' ? resolved.toLowerCase() : resolved
  if (candidateCmp === rootCmp) return true
  return candidateCmp.startsWith(rootCmp.endsWith(path.sep) ? rootCmp : rootCmp + path.sep)
}

export function assertInside(root: string, candidate: string, label = 'đường dẫn'): string {
  if (!isPathInside(root, candidate)) {
    throw new Error(`${label} nằm ngoài thư mục dữ liệu`)
  }
  return path.resolve(candidate)
}

export function isWritableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const probe = path.join(dir, `.foodtool-write-${process.pid}.tmp`)
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe, { force: true })
    return true
  } catch {
    return false
  }
}

export function dirSizeBytes(dir: string): number {
  let total = 0
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      try {
        if (entry.isDirectory()) total += dirSizeBytes(full)
        else if (entry.isFile()) total += fs.statSync(full).size
      } catch {
        // ignore unreadable entries
      }
    }
  } catch {
    // ignore missing folder
  }
  return total
}

export function readPointerFile(pointerFile: string): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(pointerFile, 'utf8')) as { root?: unknown }
    return typeof raw.root === 'string' && raw.root.length > 0 ? raw.root : null
  } catch {
    return null
  }
}

export function writePointerFile(pointerFile: string, root: string): void {
  fs.mkdirSync(path.dirname(pointerFile), { recursive: true })
  const tmp = `${pointerFile}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ root }), 'utf8')
  fs.renameSync(tmp, pointerFile)
}

export function pointerFileFor(appDataDir: string): string {
  return path.join(appDataDir, 'FoodTool', POINTER_FILE_NAME)
}

export function driveRootForLetter(letter: string): string {
  return `${letter.toUpperCase()}:\\`
}

export function driveExists(letter: string): boolean {
  try {
    return fs.existsSync(driveRootForLetter(letter))
  } catch {
    return false
  }
}

export interface ResolveRootOptions {
  appDataDir: string
  envRoot?: string | null
  preferredRoot?: string
  fallbackDriveLetter?: string
  requireWritable?: boolean
}

export interface ResolvedRoot {
  root: string | null
  source: 'env' | 'pointer' | 'default' | 'none'
  needsSetup: boolean
}

export function resolveDataRoot(options: ResolveRootOptions): ResolvedRoot {
  const { appDataDir, envRoot, preferredRoot = DEFAULT_DATA_ROOT, fallbackDriveLetter = 'E', requireWritable = true } = options
  const candidates: Array<{ root: string; source: ResolvedRoot['source'] }> = []
  if (envRoot) candidates.push({ root: envRoot, source: 'env' })
  const pointer = readPointerFile(pointerFileFor(appDataDir))
  if (pointer) candidates.push({ root: pointer, source: 'pointer' })
  if (driveExists(fallbackDriveLetter)) candidates.push({ root: preferredRoot, source: 'default' })

  for (const candidate of candidates) {
    if (!requireWritable || isWritableDir(candidate.root)) {
      return { root: path.resolve(candidate.root), source: candidate.source, needsSetup: false }
    }
  }
  return { root: null, source: 'none', needsSetup: true }
}
