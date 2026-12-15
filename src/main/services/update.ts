import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { app } from 'electron'
import type { UpdateInfo } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getBootPaths } from '../paths'
import { emitToWindows } from './events'
import { logger } from './logger'

const USER_AGENT = 'FoodClip'
const SUCCESS_MARKER = 'cap-nhat-thanh-cong.json'

let current: UpdateInfo | null = null
let downloading = false

interface UpdateSuccessMarker {
  version: string
  updatedAt: number
}

function successMarkerPath(): string | null {
  const root = getBootPaths().dataRoot
  if (!root) return null
  return path.join(root, 'DuLieuApp', SUCCESS_MARKER)
}

function writeSuccessMarker(version: string): void {
  const marker = successMarkerPath()
  if (!marker) return
  fs.mkdirSync(path.dirname(marker), { recursive: true })
  const payload: UpdateSuccessMarker = { version, updatedAt: Date.now() }
  fs.writeFileSync(marker, JSON.stringify(payload), 'utf8')
}

export function consumeUpdateSuccess(): string | null {
  const marker = successMarkerPath()
  if (!marker || !fs.existsSync(marker)) return null
  try {
    const raw = JSON.parse(fs.readFileSync(marker, 'utf8')) as Partial<UpdateSuccessMarker>
    const version = typeof raw.version === 'string' ? raw.version.trim() : ''
    fs.rmSync(marker, { force: true })
    if (!version) return null
    // Chỉ báo khi phiên bản hiện tại khớp hoặc mới hơn bản mục tiêu.
    if (compareVersions(app.getVersion(), version) < 0) return null
    return version
  } catch {
    try { fs.rmSync(marker, { force: true }) } catch { /* ignore */ }
    return null
  }
}

function emptyInfo(): UpdateInfo {
  return {
    state: 'chua_kiem_tra',
    currentVersion: app.getVersion(),
    latestVersion: null,
    configured: false,
    repo: '',
    notes: null,
    publishedAt: null,
    assetName: null,
    assetSize: null,
    downloadUrl: null,
    pageUrl: null,
    percent: null,
    messageVi: 'Chưa kiểm tra phiên bản.',
    checkedAt: Date.now()
  }
}

function publish(info: UpdateInfo): UpdateInfo {
  current = info
  emitToWindows(IPC.updateEvent, info)
  return info
}

/** Chấp nhận "ten-tai-khoan/FoodClip" hoặc link GitHub đầy đủ. */
export function normalizeRepo(raw: string): string | null {
  const value = (raw ?? '').trim().replace(/\.git$/i, '').replace(/\/+$/, '')
  if (!value) return null
  const fromUrl = value.match(/github\.com[/:]([^/]+)\/([^/#?]+)/i)
  if (fromUrl) return `${fromUrl[1]}/${fromUrl[2]}`
  const plain = value.match(/^([\w.-]+)\/([\w.-]+)$/)
  if (plain) return `${plain[1]}/${plain[2]}`
  return null
}

function parts(version: string): number[] {
  return version
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .map((piece) => Number.parseInt(piece, 10))
    .map((value) => (Number.isFinite(value) ? value : 0))
}

/** So sánh phiên bản kiểu 1.2.3; trả về >0 nếu a mới hơn b. */
export function compareVersions(a: string, b: string): number {
  const left = parts(a)
  const right = parts(b)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

interface ReleaseAsset {
  name: string
  size: number
  url: string
}

interface ReleaseInfo {
  tag: string
  notes: string | null
  publishedAt: string | null
  pageUrl: string | null
  assets: ReleaseAsset[]
}

async function fetchLatest(repo: string): Promise<ReleaseInfo> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20_000)
  })
  if (response.status === 404) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa tìm thấy kho phát hành phiên bản',
      fixHint: 'Kiểm tra lại tên kho GitHub trong Cài đặt, hoặc kho chưa có bản phát hành nào.'
    })
  }
  if (!response.ok) {
    throw new FoodToolError('NETWORK', {
      messageVi: 'Không kiểm tra được phiên bản mới',
      fixHint: 'Kiểm tra kết nối mạng rồi thử lại.'
    })
  }
  const data = (await response.json()) as {
    tag_name?: string
    body?: string
    published_at?: string
    html_url?: string
    assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>
  }
  return {
    tag: data.tag_name ?? '0.0.0',
    notes: data.body?.trim() || null,
    publishedAt: data.published_at ?? null,
    pageUrl: data.html_url ?? null,
    assets: (data.assets ?? [])
      .filter((asset): asset is { name: string; size?: number; browser_download_url: string } =>
        Boolean(asset.name && asset.browser_download_url)
      )
      .map((asset) => ({ name: asset.name, size: asset.size ?? 0, url: asset.browser_download_url }))
  }
}

function pickAsset(assets: ReleaseAsset[]): ReleaseAsset | null {
  const exeOrZip = assets.filter((asset) => /\.(zip|exe)$/i.test(asset.name))
  const zip = exeOrZip.find((asset) => /\.zip$/i.test(asset.name))
  if (zip) return zip
  const setup = exeOrZip.find((asset) => /setup|install/i.test(asset.name))
  return setup ?? exeOrZip[0] ?? null
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const settings = getAllSettings()
  const repo = normalizeRepo(settings.updateRepo)
  const base = current ?? emptyInfo()
  if (!repo) {
    return publish({
      ...base,
      state: 'chua_kiem_tra',
      configured: false,
      repo: '',
      latestVersion: null,
      messageVi: 'Chưa khai báo kho cập nhật. Điền tên kho GitHub trong Cài đặt để nhận bản mới.',
      checkedAt: Date.now()
    })
  }

  publish({ ...base, state: 'dang_kiem_tra', configured: true, repo, messageVi: 'Đang kiểm tra phiên bản mới...' })
  try {
    const release = await fetchLatest(repo)
    const asset = pickAsset(release.assets)
    const newer = compareVersions(release.tag, app.getVersion()) > 0
    return publish({
      state: newer ? 'co_ban_moi' : 'moi_nhat',
      currentVersion: app.getVersion(),
      latestVersion: release.tag,
      configured: true,
      repo,
      notes: release.notes,
      publishedAt: release.publishedAt,
      assetName: asset?.name ?? null,
      assetSize: asset?.size ?? null,
      downloadUrl: asset?.url ?? null,
      pageUrl: release.pageUrl,
      percent: null,
      messageVi: newer
        ? `Đã có phiên bản ${release.tag} (bạn đang dùng ${app.getVersion()}).`
        : `Bạn đang dùng phiên bản mới nhất ${app.getVersion()}.`,
      checkedAt: Date.now()
    })
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không kiểm tra được phiên bản mới'
    return publish({
      ...base,
      state: 'loi',
      configured: true,
      repo,
      messageVi: message,
      checkedAt: Date.now()
    })
  }
}

/**
 * Dọn rác cập nhật cũ (mỗi lần cập nhật từng để lại 1 tệp zip ~160 MB + thư mục giải nén).
 * Giữ lại tệp zip mới nhất để có thể cài lại ngay, xoá phần còn lại cho nhẹ ổ đĩa.
 * Chạy lúc khởi động nên không đụng vào tiến trình cập nhật đang chạy.
 */
export function cleanupOldUpdateFiles(): void {
  try {
    if (downloading) return
    const dir = updateDir()
    const zips = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.zip$/i.test(entry.name))
      .map((entry) => ({
        name: entry.name,
        time: fs.statSync(path.join(dir, entry.name)).mtimeMs
      }))
      .sort((a, b) => b.time - a.time)
    for (const zip of zips.slice(1)) {
      fs.rmSync(path.join(dir, zip.name), { force: true })
    }
    fs.rmSync(path.join(dir, 'bo-moi'), { recursive: true, force: true })
    fs.rmSync(path.join(dir, 'cap-nhat.cmd'), { force: true })
    fs.rmSync(path.join(dir, 'cap-nhat.ps1'), { force: true })
  } catch {
    // Dọn rác lỗi không được ảnh hưởng việc mở app.
  }
}

function updateDir(): string {
  const root = getBootPaths().dataRoot
  if (!root) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa chọn nơi lưu dữ liệu',
      fixHint: 'Chọn thư mục dữ liệu rồi thử lại.'
    })
  }
  const dir = path.join(root, 'TamThoi', 'cap-nhat')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function getUpdateInfo(): UpdateInfo {
  return current ?? emptyInfo()
}

export async function downloadUpdate(): Promise<UpdateInfo> {
  if (downloading) return getUpdateInfo()
  const info = current ?? (await checkForUpdate())
  if (info.state !== 'co_ban_moi' || !info.downloadUrl) {
    return info
  }
  downloading = true
  const targetVersion = (info.latestVersion ?? '').replace(/^v/i, '')
  const base = { ...info, state: 'dang_tai' as const, percent: 0, messageVi: `Đang tải phiên bản ${targetVersion}...` }
  publish(base)
  try {
    const assetName = info.assetName ?? `FoodClip-${info.latestVersion ?? 'moi'}.zip`
    const safeName = assetName.replace(/[\\/:*?"<>|]/g, '_')
    const destination = path.join(updateDir(), safeName)
    const partial = `${destination}.tai`
    const response = await fetch(info.downloadUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10 * 60 * 1000)
    })
    if (!response.ok || !response.body) {
      throw new FoodToolError('NETWORK', {
        messageVi: 'Không tải được bản mới',
        fixHint: 'Kiểm tra kết nối mạng rồi bấm “Cập nhật ngay” lần nữa.'
      })
    }
    const total = info.assetSize && info.assetSize > 0 ? info.assetSize : null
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
          const percent = total ? Math.min(99, Math.round((received / total) * 100)) : null
          if (percent !== null && percent !== lastPercent && percent % 5 === 0) {
            lastPercent = percent
            publish({ ...base, percent, messageVi: `Đang tải bản mới... ${percent}%` })
          }
        }
      }
    } finally {
      await new Promise<void>((resolve) => stream.end(resolve))
    }
    fs.renameSync(partial, destination)
    logger.info('update', 'Đã tải bản mới', { destination })
    return publish({
      ...base,
      state: 'san_sang',
      percent: 100,
      messageVi: `Đã tải xong phiên bản ${targetVersion}. Bấm “Cập nhật ngay” để cài đặt.`,
      checkedAt: Date.now()
    })
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không tải được bản mới'
    publish({ ...base, state: 'loi', percent: null, messageVi: message })
    throw error
  } finally {
    downloading = false
  }
}

function extractZip(zipPath: string, targetDir: string): boolean {
  fs.rmSync(targetDir, { recursive: true, force: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${targetDir}' -Force`],
    { windowsHide: true, timeout: 180_000 }
  )
  return result.status === 0
}

/** Chạy cập nhật sau khi app đóng: chép đè thư mục cài đặt rồi mở lại. */
export function installUpdate(): UpdateInfo {
  const info = current
  if (!info || info.state !== 'san_sang') {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có bản mới để cập nhật',
      fixHint: 'Bấm kiểm tra phiên bản mới rồi thử lại.'
    })
  }
  if (!app.isPackaged) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Không cập nhật khi đang chạy bản phát triển',
      fixHint: 'Cập nhật chỉ dùng cho bản đã đóng gói.'
    })
  }
  const assetName = info.assetName ?? ''
  const downloaded = path.join(updateDir(), assetName.replace(/[\\/:*?"<>|]/g, '_'))
  if (!fs.existsSync(downloaded)) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy tệp cập nhật đã tải. Hãy tải lại.' })
  }

  const installDir = path.dirname(app.getPath('exe'))
  const scriptPath = path.join(updateDir(), 'cap-nhat.ps1')
  const exePath = path.join(installDir, 'FoodClip.exe')

  // Cập nhật chạy ngầm hoàn toàn bằng PowerShell ẩn: app đóng sau tối đa 3 giây chờ, chép file rồi tự mở lại app.
  // Không hiện cửa sổ CMD đếm ngược như trước.
  if (/\.zip$/i.test(downloaded)) {
    const extractDir = path.join(updateDir(), 'bo-moi')
    if (!extractZip(downloaded, extractDir)) {
      throw new FoodToolError('UNKNOWN', { messageVi: 'Không mở được tệp cập nhật. Hãy thử tải lại.' })
    }
    // Một số gói nén bọc thêm một thư mục con.
    const nested = path.join(extractDir, 'FoodClip.exe')
    const source = fs.existsSync(nested) ? extractDir : findAppDir(extractDir) ?? extractDir
    const lines = [
      'Start-Sleep -Seconds 3',
      `& robocopy "${source}" "${installDir}" /E /NFL /NDL /NJH /NJS /NP /R:2 /W:1 | Out-Null`,
      'Start-Sleep -Milliseconds 500',
      `Start-Process "${exePath}"`,
      'Remove-Item $PSCommandPath -Force -ErrorAction SilentlyContinue'
    ]
    fs.writeFileSync(scriptPath, lines.join('\r\n'), 'utf8')
  } else {
    const lines = [
      'Start-Sleep -Seconds 3',
      `Start-Process "${downloaded}" -ArgumentList '/S' -Wait`,
      'Start-Sleep -Seconds 1',
      `Start-Process "${exePath}"`,
      'Remove-Item $PSCommandPath -Force -ErrorAction SilentlyContinue'
    ]
    fs.writeFileSync(scriptPath, lines.join('\r\n'), 'utf8')
  }

  const targetVersion = (info.latestVersion ?? app.getVersion()).replace(/^v/i, '')

  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
    { detached: true, windowsHide: true, stdio: 'ignore' }
  )
  child.unref()
  // Ghi dấu sau khi đã chạy script cập nhật để tránh báo "thành công" oan nếu không chạy được script.
  writeSuccessMarker(targetVersion)

  logger.info('update', 'Bắt đầu cập nhật', { installDir, downloaded, targetVersion })
  publish({ ...info, percent: 100, messageVi: `Đã tải xong phiên bản ${targetVersion}. FoodClip sẽ đóng để cập nhật và tự mở lại.` })
  setTimeout(() => app.quit(), 800)
  return getUpdateInfo()
}

function findAppDir(root: string): string | null {
  const stack = [root]
  while (stack.length > 0) {
    const dir = stack.pop()!
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    if (entries.some((entry) => entry.isFile() && entry.name.toLowerCase() === 'foodclip.exe')) return dir
    for (const entry of entries) {
      if (entry.isDirectory()) stack.push(path.join(dir, entry.name))
    }
  }
  return null
}
