import fs from 'node:fs'
import path from 'node:path'
import {
  assertInside,
  dirSizeBytes,
  isPathInside,
  isWritableDir,
  normalizeProjectName,
  pointerFileFor,
  readPointerFile,
  resolveDataRoot,
  slugify,
  uniqueSlug,
  validateProjectName,
  writePointerFile
} from '@shared/paths-core'

export {
  assertInside,
  dirSizeBytes,
  isPathInside,
  isWritableDir,
  normalizeProjectName,
  pointerFileFor,
  readPointerFile,
  resolveDataRoot,
  slugify,
  uniqueSlug,
  validateProjectName,
  writePointerFile
}

export function ensureFolder(dir: string): string {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function folderSize(dir: string): number {
  return dirSizeBytes(dir)
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

export function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}
