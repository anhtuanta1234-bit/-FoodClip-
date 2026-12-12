import fs from 'node:fs'
import path from 'node:path'
import type { BrowserSessionInfo, ServiceId } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { CdpConnection } from './cdp'
import { openAccountSession, sessionWsEndpoint } from './chromeSession'
import { listAccounts } from './accounts'
import { SERVICES } from '@shared/constants'
import { logger } from './logger'

export interface BrowserPage {
  cdp: CdpConnection
  sessionId: string
  targetId: string
  session: BrowserSessionInfo
  closed: boolean
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

interface TargetInfo {
  targetId: string
  type: string
  url: string
  title: string
}

async function listTargets(cdp: CdpConnection): Promise<TargetInfo[]> {
  const result = await cdp.send<{ targetInfos: TargetInfo[] }>('Target.getTargets')
  return result.targetInfos.filter((target) => target.type === 'page')
}

async function attach(cdp: CdpConnection, targetId: string): Promise<string> {
  const attached = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
  return attached.sessionId
}

/**
 * Mở một tab trong Chrome riêng của FoodClip. Mỗi tab Flow cần được gọi riêng để
 * chạy song song tối đa 4 cảnh một lúc.
 */
export async function openTab(
  session: BrowserSessionInfo,
  url: string,
  options: { reuseHost?: string } = {}
): Promise<BrowserPage> {
  const cdp = await CdpConnection.connect(sessionWsEndpoint(session))
  try {
    let targetId: string | null = null
    if (options.reuseHost) {
      const targets = await listTargets(cdp)
      const found = targets.find((target) => {
        try {
          return new URL(target.url).host === options.reuseHost
        } catch {
          return false
        }
      })
      if (found) targetId = found.targetId
    }
    if (!targetId) {
      const created = await cdp.send<{ targetId: string }>('Target.createTarget', { url })
      targetId = created.targetId
    }
    const sessionId = await attach(cdp, targetId)
    await cdp.send('Page.enable', {}, sessionId)
    await cdp.send('Runtime.enable', {}, sessionId)
    await cdp.send('DOM.enable', {}, sessionId)
    await cdp.send('Network.enable', {}, sessionId)
    await cdp.send('Log.enable', {}, sessionId).catch(() => undefined)
    const page: BrowserPage = { cdp, sessionId, targetId, session, closed: false }
    if (options.reuseHost) {
      const current = await evaluate<{ href: string }>(page, '({ href: location.href })').catch(() => null)
      if (!current || current.href !== url) await navigate(page, url)
    } else {
      await waitForLoad(page, 30_000)
    }
    return page
  } catch (error) {
    cdp.close()
    throw error
  }
}

export function closeTab(page: BrowserPage): void {
  if (page.closed) return
  page.closed = true
  void page.cdp.send('Target.closeTarget', { targetId: page.targetId }, undefined, 4000).catch(() => undefined)
  page.cdp.close()
}

export async function navigate(page: BrowserPage, url: string): Promise<void> {
  await page.cdp.send('Page.navigate', { url }, page.sessionId)
  await waitForLoad(page, 45_000)
}

export async function waitForLoad(page: BrowserPage, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const state = await evaluate<{ ready: string; href: string }>(
      page,
      '({ ready: document.readyState, href: location.href })'
    ).catch(() => null)
    if (state?.ready === 'complete') return
    await delay(300)
  }
  throw new FoodToolError('UNKNOWN', {
    messageVi: 'Trang web tải quá lâu',
    fixHint: 'Kiểm tra kết nối mạng rồi thử lại.'
  })
}

export async function evaluate<T>(page: BrowserPage, expression: string, timeoutMs = 20_000): Promise<T> {
  const result = await page.cdp.send<{
    result: { value?: T; description?: string }
    exceptionDetails?: { text?: string; exception?: { description?: string } }
  }>(
    'Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true, userGesture: true },
    page.sessionId,
    timeoutMs
  )
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'lỗi không rõ'
    throw new Error(detail)
  }
  return result.result.value as T
}

export async function waitFor<T>(
  page: BrowserPage,
  expression: string,
  options: { timeoutMs?: number; intervalMs?: number; description: string }
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const intervalMs = options.intervalMs ?? 500
  const deadline = Date.now() + timeoutMs
  let lastError: unknown = null
  while (Date.now() < deadline) {
    try {
      const value = await evaluate<T | null>(page, expression, 8000)
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await delay(intervalMs)
  }
  logger.warn('browser', `Chờ quá lâu: ${options.description}`, { error: String(lastError) })
  throw new FoodToolError('UNKNOWN', {
    messageVi: `Chưa thấy ${options.description}`,
    fixHint: 'Cửa sổ Chrome đang mở. Hãy kiểm tra trang đã đăng nhập và giao diện không thay đổi, rồi thử lại.'
  })
}

/** Chỉ định thư mục tải xuống cho các lượt tải từ Chrome (ảnh 2K của Flow, ảnh Firefly). */
export async function setDownloadDir(page: BrowserPage, dir: string): Promise<void> {
  fs.mkdirSync(dir, { recursive: true })
  await page.cdp
    .send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true })
    .catch(() => undefined)
  await page.cdp
    .send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir }, page.sessionId)
    .catch(() => undefined)
}

export function listFilesSafe(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => !name.endsWith('.crdownload'))
      .map((name) => path.join(dir, name))
  } catch {
    return []
  }
}

/** Chờ một file mới xuất hiện và tải xong (không còn .crdownload) trong thư mục. */
export async function waitForNewFile(
  dir: string,
  before: Set<string>,
  timeoutMs = 60_000
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs
  let candidate: string | null = null
  while (Date.now() < deadline) {
    const downloading = (() => {
      try {
        return fs.readdirSync(dir).some((name) => name.endsWith('.crdownload'))
      } catch {
        return false
      }
    })()
    const fresh = listFilesSafe(dir).filter((file) => !before.has(file))
    if (fresh.length > 0 && !downloading) {
      candidate = fresh.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null
      if (candidate && fs.statSync(candidate).size > 0) return candidate
    }
    await delay(600)
  }
  return candidate
}

/** Gửi danh sách file vào ô chọn file đầu tiên tìm thấy trên trang. */
export async function uploadFiles(page: BrowserPage, files: string[]): Promise<number> {
  const existing = files.filter((file) => fs.existsSync(file))
  if (existing.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Không tìm thấy ảnh để tải lên',
      fixHint: 'Quay lại Bước 1 để lấy cảnh rồi thử lại.'
    })
  }
  let nodeId = 0
  // Ô chọn file của Flow nằm sâu trong cây DOM và có thể xuất hiện chậm
  // sau khi bấm nút đính kèm, nên phải quét toàn bộ tài liệu.
  for (let attempt = 0; attempt < 12 && !nodeId; attempt += 1) {
    const document = await page.cdp.send<{ root: { nodeId: number } }>('DOM.getDocument', { depth: -1 }, page.sessionId)
    const found = await page.cdp.send<{ nodeIds: number[] }>(
      'DOM.querySelectorAll',
      { nodeId: document.root.nodeId, selector: 'input[type="file"]' },
      page.sessionId
    )
    const ids = found.nodeIds ?? []
    if (ids.length > 0) {
      // Ưu tiên ô nhận nhiều ảnh; thường là ô cuối cùng trong thanh nhập câu lệnh.
      let picked = ids[ids.length - 1]!
      for (const id of ids) {
        const attrs = await page.cdp
          .send<{ attributes: string[] }>('DOM.getAttributes', { nodeId: id }, page.sessionId)
          .catch(() => null)
        const list = attrs?.attributes ?? []
        const accept = list[list.findIndex((value) => value.toLowerCase() === 'accept') + 1] ?? ''
        if (/image|png|jpeg|jpg|webp|\*/i.test(accept)) {
          picked = id
          break
        }
      }
      nodeId = picked
    }
    if (!nodeId) await delay(500)
  }
  if (!nodeId) {
    const href = await evaluate<{ href: string }>(page, '({ href: location.href })').catch(() => null)
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Trang chưa có ô nhận ảnh${href?.href ? ` (${href.href})` : ''}`,
      fixHint: 'Mở Chrome, bấm nút "+" cạnh ô nhập câu lệnh rồi chọn "Tải ảnh lên" một lần, sau đó bấm chạy lại.'
    })
  }
  await page.cdp.send('DOM.setFileInputFiles', { nodeId, files: existing }, page.sessionId, 60_000)
  return existing.length
}

export interface PageImage {
  dataUrl: string
  width: number
  height: number
}

/** Tải ảnh bằng chính phiên trang (giữ cookie đăng nhập) rồi trả về data URL. */
export async function fetchImage(page: BrowserPage, url: string, timeoutMs = 45_000): Promise<PageImage | null> {
  if (!url || url.startsWith('data:')) {
    if (url.startsWith('data:')) {
      const size = await imageSizeFromDataUrl(url).catch(() => null)
      return size ? { dataUrl: url, ...size } : null
    }
    return null
  }
  try {
    return await evaluate<PageImage | null>(
      page,
      `(async () => {
        try {
          const response = await fetch(${JSON.stringify(url)}, { credentials: 'include' })
          if (!response.ok) return null
          const blob = await response.blob()
          if (!blob.size || blob.size > 24 * 1024 * 1024) return null
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(blob)
          })
          const size = await new Promise((resolve) => {
            const img = new Image()
            img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
            img.onerror = () => resolve({ width: 0, height: 0 })
            img.src = dataUrl
          })
          return { dataUrl, width: size.width, height: size.height }
        } catch {
          return null
        }
      })()`,
      timeoutMs
    )
  } catch {
    return null
  }
}

function imageSizeFromDataUrl(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const match = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/)
    if (!match) {
      reject(new Error('invalid'))
      return
    }
    // Không giải mã trong main; chỉ trả kích thước 0 và để UI tự hiển thị.
    resolve({ width: 0, height: 0 })
  })
}

export function saveDataUrl(dataUrl: string, target: string): string {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) throw new Error('Ảnh không hợp lệ')
  const ext = match[1]!.includes('jpeg') ? 'jpg' : match[1]!.includes('png') ? 'png' : match[1]!.includes('webp') ? 'webp' : 'png'
  const file = target.replace(/\.[a-zA-Z0-9]+$/, '') + '.' + ext
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(match[2]!, 'base64'))
  return file
}

export function dataUrlExtension(dataUrl: string): string {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,/)
  if (!match) return 'png'
  const type = match[1]!.toLowerCase()
  if (type.includes('jpeg') || type === 'jpg') return 'jpg'
  if (type.includes('webp')) return 'webp'
  return 'png'
}

/** Thêm id tài khoản đang dùng để UI hiển thị khi cần. */
export async function openServiceTab(
  service: ServiceId,
  url: string,
  accountId?: string | null
): Promise<{ page: BrowserPage; accountLabel: string }> {
  const accounts = listAccounts().filter((account) => account.service === service)
  if (accounts.length === 0) {
    const serviceName = SERVICES.find((item) => item.id === service)?.name ?? 'dịch vụ này'
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Chưa có tài khoản ${serviceName}`,
      fixHint: `Vào mục Tài khoản để thêm tài khoản ${serviceName}, đăng nhập rồi quay lại đây.`
    })
  }
  const account = accountId ? accounts.find((item) => item.id === accountId) ?? accounts[0]! : accounts[0]!
  const session = await openAccountSession(account.id)
  let host = 'gemini.google.com'
  try {
    host = new URL(url).host
  } catch {
    // giữ mặc định
  }
  const page = await openTab(session, url, { reuseHost: host })
  return { page, accountLabel: account.label }
}
