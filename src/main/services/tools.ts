import fs from 'node:fs'
import path from 'node:path'
import type { ToolEnsureResult, ToolProgress } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getBootPaths } from '../paths'
import { getToolStatus } from './system'
import { emitToWindows } from './events'
import { logger } from './logger'

const YTDLP_LATEST = 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest'
const USER_AGENT = 'FoodClip'

function report(progress: ToolProgress): void {
  emitToWindows(IPC.toolsEvent, progress)
}

function targetPath(): string {
  const root = getBootPaths().dataRoot
  if (!root) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa chọn nơi lưu dữ liệu',
      fixHint: 'Chọn thư mục dữ liệu rồi thử lại.'
    })
  }
  const dir = path.join(root, 'CongCu')
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, 'yt-dlp.exe')
}

function existingYtDlp(): string | null {
  const status = getToolStatus(true)
  if (status.ytdlp.ok && status.ytdlp.path && fs.existsSync(status.ytdlp.path)) return status.ytdlp.path
  const root = getBootPaths().dataRoot
  const local = root ? path.join(root, 'CongCu', 'yt-dlp.exe') : null
  if (local && fs.existsSync(local)) return local
  return null
}

async function latestYtDlpUrl(): Promise<{ url: string; size: number | null; version: string | null }> {
  const response = await fetch(YTDLP_LATEST, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' }
  })
  if (!response.ok) {
    throw new FoodToolError('NETWORK', {
      messageVi: 'Không kiểm tra được công cụ tải video',
      fixHint: 'Kiểm tra kết nối mạng rồi thử lại. FoodClip cần mạng một lần để tải công cụ.'
    })
  }
  const release = (await response.json()) as {
    tag_name?: string
    assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>
  }
  const asset = (release.assets ?? []).find((item) => (item.name ?? '').toLowerCase() === 'yt-dlp.exe')
  if (!asset?.browser_download_url) {
    throw new FoodToolError('NETWORK', {
      messageVi: 'Bản phát hành công cụ chưa có tệp chạy cho Windows',
      fixHint: 'Thử lại sau ít phút. Nếu vẫn lỗi, hãy tải yt-dlp.exe thủ công vào thư mục CongCu trong nơi lưu dữ liệu.'
    })
  }
  return {
    url: asset.browser_download_url,
    size: typeof asset.size === 'number' ? asset.size : null,
    version: release.tag_name ?? null
  }
}

async function download(url: string, destination: string, total: number | null): Promise<void> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(180_000)
  })
  if (!response.ok || !response.body) {
    throw new FoodToolError('NETWORK', {
      messageVi: 'Không tải được công cụ tải video',
      fixHint: 'Kiểm tra kết nối mạng rồi bấm tải lại video.'
    })
  }

  const partial = `${destination}.tai`
  const stream = fs.createWriteStream(partial)
  const reader = response.body.getReader()
  let received = 0
  let lastPercent = -1
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        stream.write(Buffer.from(value))
        received += value.length
        const percent = total && total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null
        if (percent !== null && percent !== lastPercent && percent % 10 === 0) {
          lastPercent = percent
          report({ stage: 'dang_tai', percent, message: `Đang tải công cụ tải video... ${percent}%` })
        }
      }
    }
  } finally {
    await new Promise<void>((resolve) => stream.end(resolve))
  }
  if (!fs.existsSync(partial) || fs.statSync(partial).size <= 0) {
    fs.rmSync(partial, { force: true })
    throw new FoodToolError('NETWORK', {
      messageVi: 'Không tải được công cụ tải video. Hãy kiểm tra kết nối mạng rồi thử lại.',
      fixHint: 'FoodClip cần mạng một lần để tải yt-dlp vào thư mục CongCu.'
    })
  }
  fs.renameSync(partial, destination)
}

/**
 * Bảo đảm máy có yt-dlp để tải video từ link. Nếu thiếu, FoodClip tự tải bản mới nhất
 * vào <nơi lưu dữ liệu>/CongCu, người dùng không phải mở Cài đặt hay cài tay.
 */
export async function ensureYtDlp(): Promise<ToolEnsureResult> {
  const existing = existingYtDlp()
  if (existing) return { ytdlpPath: existing, installed: false }

  const destination = targetPath()
  report({ stage: 'kiem_tra', percent: null, message: 'Đang chuẩn bị công cụ tải video...' })
  try {
    const latest = await latestYtDlpUrl()
    report({
      stage: 'dang_tai',
      percent: 0,
      message: `Đang tải công cụ tải video${latest.version ? ` ${latest.version}` : ''}...`
    })
    await download(latest.url, destination, latest.size)
    getToolStatus(true)
    report({ stage: 'xong', percent: 100, message: 'Đã cài công cụ tải video.' })
    logger.info('tools', 'Đã tự cài yt-dlp', { destination, version: latest.version })
    return { ytdlpPath: destination, installed: true }
  } catch (error) {
    fs.rmSync(`${destination}.tai`, { force: true })
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không cài được công cụ tải video'
    report({ stage: 'loi', percent: null, message })
    throw error
  }
}
