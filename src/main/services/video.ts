import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { getToolStatus } from './system'
import { ensureYtDlp } from './tools'
import { FoodToolError } from '@shared/errors'
import { buildScenes, parseFfmpegSceneLog, type SceneSegment } from '@shared/scene-utils'

export interface SourceDownloadResult {
  ok: true
  sourcePath: string
}

export interface SourceDownloadFailure {
  ok: false
  errorCode: string
  messageVi: string
  fixHint?: string
}

export type SourceDownloadOutcome = SourceDownloadResult | SourceDownloadFailure

function resolveTool(name: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  const status = getToolStatus(false)
  const key = name === 'yt-dlp' ? 'ytdlp' : name
  const fromStatus = status[key as keyof typeof status] as { ok?: boolean; detail?: string; path?: string | null } | number
  if (fromStatus && typeof fromStatus === 'object' && fromStatus.ok && typeof fromStatus.path === 'string' && fs.existsSync(fromStatus.path)) {
    return fromStatus.path
  }
  const where = spawnSyncSafe('where', [name])
  const found = where.split(/\r?\n/).map((s) => s.trim()).find(Boolean)
  if (found && fs.existsSync(found)) return found
  const local = process.env.LOCALAPPDATA ?? ''
  const candidates = [
    path.join(local, 'Microsoft', 'WinGet', 'Packages'),
    'C:\\ffmpeg\\bin',
    'C:\\Program Files\\ffmpeg\\bin'
  ]
  for (const base of candidates) {
    if (!fs.existsSync(base)) continue
    try {
      const stack = [base]
      while (stack.length) {
        const cur = stack.pop()!
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, entry.name)
          if (entry.isDirectory()) stack.push(full)
          else if (entry.isFile() && entry.name.toLowerCase() === `${name}.exe`) return full
        }
      }
    } catch {
      // ignore
    }
  }
  return name
}

function missingTool(name: 'yt-dlp' | 'ffmpeg' | 'ffprobe'): FoodToolError {
  return new FoodToolError('TOOL_MISSING', {
    messageVi:
      name === 'yt-dlp'
        ? 'Chưa tải được công cụ tải video từ link'
        : `Máy chưa có ${name} để xử lý video`,
    fixHint:
      name === 'yt-dlp'
        ? 'FoodClip đã thử tự tải công cụ nhưng chưa xong. Kiểm tra mạng rồi bấm tải lại, hoặc kéo thả video từ máy.'
        : 'Hãy cài ffmpeg cho máy rồi thử lại, hoặc kéo thả video đã tải sẵn từ máy.'
  })
}

function requireTool(name: 'yt-dlp' | 'ffmpeg' | 'ffprobe'): string {
  const bin = resolveTool(name)
  if (bin === name) throw missingTool(name)
  return bin
}

function spawnSyncSafe(cmd: string, args: string[]): string {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 4000 })
    if (r.status === 0 && r.stdout) return String(r.stdout)
  } catch {
    // ignore
  }
  return ''
}

function runProcess(args: string[], timeoutMs: number): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(args[0]!, args.slice(1), { windowsHide: true, shell: false })
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (code: number | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      finish(null)
    }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.on('error', () => finish(null))
    child.on('close', (code: number | null) => finish(code))
  })
}

function translateToolError(stderr: string, stdout: string, fallbackCode: string): { errorCode: string; messageVi: string; fixHint?: string } {
  const text = `${stderr}\n${stdout}`.toLowerCase()
  if (text.includes('private') || text.includes('login required') || text.includes('this video is unavailable') || (text.includes('not found') && text.includes('video'))) {
    return { errorCode: 'TIKTOK_PRIVATE', messageVi: 'Video riêng tư hoặc đã bị xoá', fixHint: 'Hãy kiểm tra lại link hoặc chọn video khác.' }
  }
  if (text.includes('403') || text.includes('blocked') || text.includes('captcha') || text.includes('rate limit')) {
    return { errorCode: 'TIKTOK_BLOCKED', messageVi: 'Nền tảng đang chặn tải video này', fixHint: 'Thử lại sau vài phút, hoặc tải video về máy rồi kéo thả vào.' }
  }
  if (text.includes('network') || text.includes('unable to download') || text.includes('connection') || text.includes('timed out') || text.includes('getaddrinfo')) {
    return { errorCode: 'NETWORK', messageVi: 'Mất kết nối mạng khi tải video', fixHint: 'Kiểm tra Wi-Fi/cáp mạng rồi bấm “Tải lại video”.' }
  }
  if (text.includes('ffmpeg') || text.includes('ffmpeg.exe')) {
    return { errorCode: fallbackCode, messageVi: 'Không chạy được ffmpeg để xử lý video', fixHint: 'Hãy cài ffmpeg cho máy rồi thử lại.' }
  }
  return { errorCode: fallbackCode, messageVi: 'Không thể tải hoặc xử lý video', fixHint: 'Thử lại sau. Nếu vẫn lỗi, hãy tải video về máy rồi kéo thả vào.' }
}

function cleanYtDlpError(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^ERROR:\s*/i, '').trim())
    .filter((line) => line && !line.startsWith('[download]') && !line.startsWith('[info]'))
    .slice(-2)
    .join(' ')
    .slice(0, 240)
}

async function hasVideoStream(file: string): Promise<boolean> {
  try {
    const size = fs.existsSync(file) ? fs.statSync(file).size : 0
    if (size <= 0) return false
    const ffprobePath = resolveTool('ffprobe')
    if (ffprobePath === 'ffprobe') return size > 64 * 1024
    const result = await runProcess(
      [ffprobePath, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type', '-of', 'default=noprint_wrappers=1:nokey=1', file],
      20_000
    )
    return result.stdout.toLowerCase().includes('video')
  } catch {
    return false
  }
}

function cleanupSourceFiles(sourceDir: string): void {
  for (const name of fs.readdirSync(sourceDir)) {
    if (name.startsWith('source.')) {
      fs.rmSync(path.join(sourceDir, name), { force: true })
    }
  }
}

async function downloadFileTo(url: string, dest: string, timeoutMs = 120_000): Promise<void> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Referer': 'https://www.tiktok.com/'
      }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 1024) throw new Error('file too small')
    fs.writeFileSync(dest, buf)
  } finally {
    clearTimeout(timer)
  }
}

function pickTikTokVideoUrl(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const obj = data as Record<string, unknown>
  const candidates: string[] = []
  const push = (v: unknown): void => { if (typeof v === 'string' && v.startsWith('http')) candidates.push(v) }
  push(obj.hdplay)
  push(obj.play)
  push(obj.wmplay)
  const nested = obj.data
  if (nested && typeof nested === 'object') {
    const n = nested as Record<string, unknown>
    push(n.hdplay)
    push(n.play)
    push(n.wmplay)
  }
  const video = candidates.find((u) => !/\.mp3(\?|$)/i.test(u))
  return video ?? candidates[0] ?? null
}

async function downloadViaTikwm(sourceUrl: string, outPath: string): Promise<boolean> {
  // Dự phòng miễn phí cho TikTok khi yt-dlp chỉ trả về audio.
  if (!/tiktok\.com\//i.test(sourceUrl)) return false
  const endpoints = [
    `https://www.tikwm.com/api/?url=${encodeURIComponent(sourceUrl)}&hd=1`,
    `https://tikwm.com/api/?url=${encodeURIComponent(sourceUrl)}&hd=1`
  ]
  for (const apiUrl of endpoints) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30000)
      const res = await fetch(apiUrl, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0' } })
      clearTimeout(timer)
      if (!res.ok) continue
      const json = (await res.json()) as Record<string, unknown>
      const videoUrl = pickTikTokVideoUrl(json?.data ?? json)
      if (!videoUrl) continue
      await downloadFileTo(videoUrl, outPath)
      if (await hasVideoStream(outPath)) return true
      const size = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0
      if (size > 256 * 1024) return true
      try { fs.rmSync(outPath, { force: true }) } catch { /* ignore */ }
    } catch {
      // thử endpoint tiếp theo
    }
  }
  return false
}

export async function downloadSourceVideo(sourceUrl: string, sourceDir: string): Promise<string> {
  // TikTok: thử nguồn dự phòng trước vì một số link yt-dlp chỉ trả về audio.
  const mp4Path = path.join(sourceDir, 'source.mp4')
  if (/tiktok\.com\//i.test(sourceUrl)) {
    try { cleanupSourceFiles(sourceDir) } catch { /* ignore */ }
    const ok = await downloadViaTikwm(sourceUrl, mp4Path)
    if (ok && fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) return mp4Path
  }

  let ytdlpBin: string | null = null
  try {
    const ensured = await ensureYtDlp()
    if (ensured.ytdlpPath && fs.existsSync(ensured.ytdlpPath)) ytdlpBin = ensured.ytdlpPath
  } catch {
    // Thử yt-dlp có sẵn trên máy/PATH.
  }
  if (!ytdlpBin) ytdlpBin = resolveTool('yt-dlp')
  if (ytdlpBin === 'yt-dlp') {
    if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) return mp4Path
    throw missingTool('yt-dlp')
  }

  const ffmpegPath = resolveTool('ffmpeg')
  const outTemplate = path.join(sourceDir, 'source.%(ext)s')
  const baseArgs = [
    ytdlpBin,
    sourceUrl,
    '--no-playlist',
    '--newline',
    '--no-warnings',
    '--no-progress',
    '--retries', '5',
    '--fragment-retries', '5',
    '--socket-timeout', '30',
    '--force-overwrites',
    '-o', outTemplate
  ]
  if (ffmpegPath !== 'ffmpeg' && fs.existsSync(ffmpegPath)) {
    baseArgs.push('--ffmpeg-location', path.dirname(ffmpegPath))
  }

  const formatAttempts: string[][] = [
    ['-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4', '--remux-video', 'mp4'],
    ['-f', 'bestvideo*+bestaudio/best', '--merge-output-format', 'mp4'],
    ['-f', 'best[ext=mp4]/best'],
    ['-f', 'best']
  ]

  let lastError: { code: string; message: string; fixHint?: string; stderr: string; stdout: string } | null = null

  for (let i = 0; i < formatAttempts.length; i += 1) {
    try { cleanupSourceFiles(sourceDir) } catch { /* ignore */ }
    const args = [...baseArgs.slice(0, 2), ...formatAttempts[i]!, ...baseArgs.slice(2)]
    const result = await runProcess(args, 10 * 60 * 1000)

    const candidates = fs.existsSync(mp4Path)
      ? [mp4Path]
      : fs.readdirSync(sourceDir)
          .filter((name) => name.startsWith('source.') && !name.endsWith('.part') && !name.endsWith('.ytdl'))
          .map((name) => path.join(sourceDir, name))

    for (const file of candidates) {
      if (!fs.existsSync(file) || fs.statSync(file).size <= 0) continue
      if (await hasVideoStream(file)) {
        if (path.extname(file).toLowerCase() === '.mp4' && file !== mp4Path) {
          try { fs.renameSync(file, mp4Path); return mp4Path } catch { return file }
        }
        return file
      }
    }

    if (result.code !== 0) {
      const translated = translateToolError(result.stderr, result.stdout, 'NETWORK')
      lastError = { code: translated.errorCode, message: translated.messageVi, fixHint: translated.fixHint, stderr: result.stderr, stdout: result.stdout }
      if (translated.errorCode === 'TIKTOK_PRIVATE' || translated.errorCode === 'TIKTOK_BLOCKED') break
    } else {
      lastError = {
        code: 'NETWORK',
        message: 'Link này chỉ tải được âm thanh, chưa lấy được hình ảnh video',
        fixHint: 'Hãy kiểm tra lại link video (không phải link nhạc). Nếu vẫn vậy, tải video về máy rồi kéo thả vào FoodClip.',
        stderr: result.stderr,
        stdout: result.stdout
      }
    }

    if (i < formatAttempts.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }

  // Fallback cuối cho TikTok nếu yt-dlp không cho video.
  if (/tiktok\.com\//i.test(sourceUrl)) {
    try {
      cleanupSourceFiles(sourceDir)
      const ok = await downloadViaTikwm(sourceUrl, mp4Path)
      if (ok && fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) return mp4Path
    } catch { /* ignore */ }
  }

  const detail = cleanYtDlpError(`${lastError?.stderr ?? ''}\n${lastError?.stdout ?? ''}`)
  const baseMessage = lastError?.message ?? 'Không thể tải video từ link này'
  const messageVi = detail ? `${baseMessage}. ${detail}` : baseMessage
  throw new FoodToolError(lastError?.code ?? 'NETWORK', {
    messageVi,
    fixHint: lastError?.fixHint ?? 'Kiểm tra lại link, kết nối mạng, rồi bấm “Tải lại video”. Nếu vẫn lỗi, hãy tải video về máy rồi kéo thả vào.',
    details: { ytDlpStderr: (lastError?.stderr ?? '').trim().slice(-1200), ytDlpStdout: (lastError?.stdout ?? '').trim().slice(-500), sourceUrl }
  })
}

export async function getVideoDuration(sourcePath: string): Promise<number> {
  const ffprobePath = requireTool('ffprobe')
  const result = await runProcess([ffprobePath, '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', sourcePath], 30_000)
  const duration = Number.parseFloat((result.stdout || '').trim())
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Không đọc được thời lượng video. Hãy kiểm tra file.' })
  }
  return duration
}

export async function getVideoResolution(sourcePath: string): Promise<{ width: number; height: number } | null> {
  const ffprobePath = requireTool('ffprobe')
  const result = await runProcess(
    [ffprobePath, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'default=noprint_wrappers=1:nokey=1', sourcePath],
    30_000
  )
  const lines = (result.stdout || '').trim().split(/\r?\n/).map((line) => Number(line.trim())).filter((n) => Number.isFinite(n))
  if (lines.length >= 2) return { width: lines[0]!, height: lines[1]! }
  return null
}

export async function detectScenes(sourcePath: string, threshold: number, minDuration = 0.6): Promise<SceneSegment[]> {
  const ffmpegPath = requireTool('ffmpeg')
  const args = [ffmpegPath, '-i', sourcePath, '-vf', `select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-']
  const result = await runProcess(args, 5 * 60 * 1000)
  const timestamps = parseFfmpegSceneLog(result.stderr)
  const duration = await getVideoDuration(sourcePath)
  return buildScenes(timestamps, duration, minDuration)
}

export async function makeThumbnail(sourcePath: string, timeSeconds: number, outPath: string): Promise<boolean> {
  const ffmpegPath = requireTool('ffmpeg')
  const args = [ffmpegPath, '-y', '-ss', String(Math.max(0, timeSeconds)), '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=720:-2', '-f', 'webp', outPath]
  const result = await runProcess(args, 30_000)
  return result.code === 0 && fs.existsSync(outPath)
}

export async function computeDHash(sourcePath: string, timeSeconds: number): Promise<string | null> {
  const ffmpegPath = requireTool('ffmpeg')
  const args = [ffmpegPath, '-ss', String(Math.max(0, timeSeconds)), '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=9:8,format=gray', '-f', 'rawvideo', '-']
  const result = await runProcessBinary(args, 30_000)
  if (result.code !== 0 || result.stdout.length < 72) return null
  const bytes = result.stdout
  let bits = ''
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = bytes[y * 9 + x]!
      const right = bytes[y * 9 + x + 1]!
      bits += left > right ? '1' : '0'
    }
  }
  let hex = ''
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  return hex
}

function runProcessBinary(args: string[], timeoutMs: number): Promise<{ code: number | null; stdout: Buffer; stderr: Buffer }> {
  return new Promise((resolve) => {
    const child = spawn(args[0]!, args.slice(1), { windowsHide: true, shell: false })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let settled = false
    const finish = (code: number | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) })
    }
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(null) }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.on('error', () => finish(null))
    child.on('close', (code: number | null) => finish(code))
  })
}
