import { Readable } from 'node:stream'
import fs from 'node:fs'
import path from 'node:path'
import { protocol } from 'electron'
import { getBootPaths } from './paths'
import { isPathInside } from './path-utils'
import { logger } from './services/logger'

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.txt': 'text/plain; charset=utf-8'
}

export function registerPrivilegedSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'foodtool',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true
      }
    }
  ])
}

function safeFileFromUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl)
    if (url.hostname !== 'media') return null
    const root = getBootPaths().dataRoot
    if (!root) return null
    const relative = decodeURIComponent(url.pathname).replace(/^[/\\]+/, '')
    const resolved = path.resolve(root, relative)
    if (!isPathInside(root, resolved)) return null
    if (!fs.existsSync(resolved)) return null
    const real = fs.realpathSync(resolved)
    if (!isPathInside(root, real)) return null
    const stat = fs.statSync(real)
    if (!stat.isFile()) return null
    return real
  } catch {
    return null
  }
}

function parseRange(range: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!match) return null
  const startRaw = match[1]
  const endRaw = match[2]
  let start = startRaw ? Number(startRaw) : 0
  let end = endRaw ? Number(endRaw) : size - 1
  if (!startRaw && endRaw) {
    start = Math.max(0, size - Number(endRaw))
    end = size - 1
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end: Math.min(end, size - 1) }
}

export function registerMediaProtocol(): void {
  protocol.handle('foodtool', (request) => {
    const file = safeFileFromUrl(request.url)
    if (!file) {
      return new Response('Không tìm thấy tệp', { status: 404 })
    }
    try {
      const stat = fs.statSync(file)
      const ext = path.extname(file).toLowerCase()
      const type = MIME[ext] ?? 'application/octet-stream'
      const rangeHeader = request.headers.get('Range')
      const baseHeaders: Record<string, string> = {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': ext === '.mp4' || ext === '.webm' ? 'no-store' : 'public, max-age=30'
      }
      if (rangeHeader) {
        const range = parseRange(rangeHeader, stat.size)
        if (!range) {
          return new Response('Yêu cầu không hợp lệ', {
            status: 416,
            headers: { 'Content-Range': `bytes */${stat.size}` }
          })
        }
        const stream = fs.createReadStream(file, { start: range.start, end: range.end })
        return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
          status: 206,
          headers: {
            ...baseHeaders,
            'Content-Length': String(range.end - range.start + 1),
            'Content-Range': `bytes ${range.start}-${range.end}/${stat.size}`
          }
        })
      }
      const stream = fs.createReadStream(file)
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 200,
        headers: { ...baseHeaders, 'Content-Length': String(stat.size) }
      })
    } catch (error) {
      logger.warn('protocol', 'Không phục vụ được tệp', { file, error: String(error) })
      return new Response('Lỗi đọc tệp', { status: 500 })
    }
  })
}

export function mediaUrlFor(absolutePath: string | null): string | null {
  if (!absolutePath) return null
  const root = getBootPaths().dataRoot
  if (!root || !isPathInside(root, absolutePath)) return null
  const relative = path.relative(root, absolutePath).split(path.sep).join('/')
  return `foodtool://media/${relative.split('/').map(encodeURIComponent).join('/')}`
}
