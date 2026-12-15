import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn, type ChildProcess } from 'node:child_process'
import { BrowserWindow } from 'electron'
import type {
  Account,
  BrowserIsolationReport,
  BrowserSessionInfo,
  LoginCheckResult,
  ServiceId
} from '@shared/types'
import { DEFAULT_SETTINGS, SERVICES } from '@shared/constants'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { judgeLogin, type LoginCookie, type LoginProbeData } from '@shared/login-rules'
import { getDb } from '../db'
import { getAllSettings } from './settings'
import { getToolStatus } from './system'
import { CdpConnection } from './cdp'
import {
  commandLineOwnsProfile,
  foreignDebugPorts,
  parseDevToolsActivePort,
  parseNetstatListeners
} from './chrome-utils'
import { killPidTree, listChromeProcesses, listTcpListeners, type WindowsProcess } from './win-processes'
import { getAccount, setAccountLoggedIn } from './accounts'
import { logger } from './logger'

interface SessionRow {
  id: string
  lane_id: string | null
  account_id: string | null
  service: ServiceId
  label: string
  pid: number
  port: number
  profile_dir: string
  opened_at: number
  keep_open: number
}

interface LiveSession {
  info: BrowserSessionInfo
  wsPath: string
  child: ChildProcess | null
}

interface Ownership {
  ok: boolean
  pid: number | null
  reason: 'ok' | 'no-listener' | 'no-process' | 'profile-mismatch'
}

const live = new Map<string, LiveSession>()
let reconcilePromise: Promise<void> | null = null

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function broadcast(): void {
  const snapshot = Array.from(live.values()).map((entry) => entry.info)
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(IPC.browserEvent, snapshot)
  }
}

function portFileFor(profileDir: string): string {
  return path.join(profileDir, 'DevToolsActivePort')
}

function saveRow(info: BrowserSessionInfo): void {
  getDb().run(
    `INSERT INTO browser_sessions (id, lane_id, account_id, service, label, pid, port, profile_dir, opened_at, keep_open)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       pid = excluded.pid, port = excluded.port, label = excluded.label,
       profile_dir = excluded.profile_dir, keep_open = excluded.keep_open`,
    info.id,
    info.laneId,
    info.accountId,
    info.service,
    info.label,
    info.pid,
    info.port,
    info.profileDir,
    info.openedAt,
    info.keepOpen ? 1 : 0
  )
}

function deleteRow(id: string): void {
  try {
    getDb().run('DELETE FROM browser_sessions WHERE id = ?', id)
  } catch {
    // Cơ sở dữ liệu có thể đang đóng khi thoát ứng dụng.
  }
}

async function verifyOwner(profileDir: string, port: number): Promise<Ownership> {
  const [netstat, processes] = await Promise.all([listTcpListeners(), listChromeProcesses()])
  const listenerPid = parseNetstatListeners(netstat).get(port) ?? null
  if (!listenerPid) return { ok: false, pid: null, reason: 'no-listener' }
  const process = processes.find((item) => item.pid === listenerPid)
  if (!process) return { ok: false, pid: listenerPid, reason: 'no-process' }
  if (!commandLineOwnsProfile(process.commandLine, profileDir)) {
    return { ok: false, pid: listenerPid, reason: 'profile-mismatch' }
  }
  return { ok: true, pid: listenerPid, reason: 'ok' }
}

async function readDevtoolsVersion(port: number): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: controller.signal })
    if (!response.ok) return false
    const body = (await response.json()) as { Browser?: string }
    return typeof body.Browser === 'string' && body.Browser.toLowerCase().includes('chrome')
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function profileForAccount(account: Account): { profileDir: string; laneId: string | null } {
  if (account.service === 'muse') {
    const lane = getDb().get<{ id: string; profile_dir: string }>(
      'SELECT id, profile_dir FROM lanes WHERE account_id = ? ORDER BY session_no ASC LIMIT 1',
      account.id
    )
    if (lane) return { profileDir: lane.profile_dir, laneId: lane.id }
  }
  return { profileDir: account.profileDir, laneId: null }
}

function loginUrlFor(service: ServiceId): string {
  return SERVICES.find((item) => item.id === service)?.loginUrl ?? 'https://www.google.com'
}

function chromeWindowSize(): string {
  const size = getAllSettings().chromeWindowSize
  return /^\d{3,4}x\d{3,4}$/.test(size) ? size : DEFAULT_SETTINGS.chromeWindowSize
}

function chromePath(): string {
  const tool = getToolStatus(true).chrome
  if (!tool.ok || !tool.path) throw new FoodToolError('CHROME_NOT_FOUND')
  return tool.path
}

/**
 * Đưa cửa sổ Chrome ra khỏi màn hình khi tool tự chạy, hoặc kéo lại vào màn hình
 * khi người dùng bấm “Đăng nhập”. Dùng DevTools để không phụ thuộc tên cửa sổ Windows.
 */
async function positionSessionWindow(port: number, wsPath: string, hidden: boolean): Promise<void> {
  let cdp: CdpConnection | null = null
  try {
    cdp = await CdpConnection.connect(`ws://127.0.0.1:${port}${wsPath}`, 5000)
    const targets = await cdp.send<{ targetInfos: Array<{ targetId: string; type: string }> }>('Target.getTargets')
    const targetId = targets.targetInfos.find((target) => target.type === 'page')?.targetId
    if (!targetId) return
    const { windowId } = await cdp.send<{ windowId: number }>('Browser.getWindowForTarget', { targetId })
    if (!Number.isFinite(windowId)) return
    if (hidden) {
      // Thu nhỏ khi tool tự chạy để không che FoodClip.
      // Người dùng vẫn bấm được Chrome ở thanh tác vụ để mở xem/đăng nhập.
      await cdp.send('Browser.setWindowBounds', {
        windowId,
        bounds: { windowState: 'minimized' }
      }).catch(() => undefined)
      return
    }
    const [width, height] = chromeWindowSize().split('x').map((value) => Number(value))
    await cdp.send('Browser.setWindowBounds', {
      windowId,
      bounds: { windowState: 'normal', left: 80, top: 60, width: width || 1280, height: height || 900 }
    })
    const attached = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
    await cdp.send('Page.bringToFront', {}, attached.sessionId).catch(() => undefined)
  } catch (error) {
    logger.warn('chrome', 'Không chỉnh được vị trí cửa sổ Chrome', { hidden, error: String(error) })
  } finally {
    cdp?.close()
  }
}

function sessionInfo(
  account: Account,
  laneId: string | null,
  profileDir: string,
  pid: number,
  port: number
): BrowserSessionInfo {
  return {
    id: randomUUID(),
    service: account.service,
    label: account.label,
    accountId: account.id,
    laneId,
    pid,
    port,
    profileDir,
    openedAt: Date.now(),
    alive: true,
    isOurs: true,
    keepOpen: getAllSettings().keepBrowserOpen
  }
}

async function waitForPort(profileDir: string, startedAt: number, child: ChildProcess): Promise<{ port: number; wsPath: string }> {
  const file = portFileFor(profileDir)
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('exited')
    if (fs.existsSync(file)) {
      try {
        const stat = fs.statSync(file)
        const parsed = parseDevToolsActivePort(fs.readFileSync(file, 'utf8'))
        if (parsed && stat.mtimeMs >= startedAt - 2000) return parsed
      } catch {
        // Tệp đang được Chrome ghi, thử lại.
      }
    }
    await delay(250)
  }
  throw new Error('timeout')
}

async function launchSession(
  account: Account,
  profileDir: string,
  laneId: string | null,
  hidden: boolean
): Promise<BrowserSessionInfo> {
  const chrome = chromePath()
  fs.mkdirSync(profileDir, { recursive: true })
  const portFile = portFileFor(profileDir)
  try {
    fs.rmSync(portFile, { force: true })
  } catch {
    // không xoá được thì vẫn thử mở, nhưng phải kiểm tra thời gian tệp
  }

  const args = [
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    // Cửa sổ chạy ngầm bị thu nhỏ: tắt occlusion culling để Chrome vẫn vẽ màn hình full tốc độ cho khung chiếu trực tiếp.
    '--disable-features=CalculateNativeWinOcclusion',
    '--lang=vi',
    `--window-size=${chromeWindowSize()}`,
    // Chạy ngầm: thu nhỏ sau khi mở (xem positionSessionWindow).
    loginUrlFor(account.service)
  ]
  logger.info('chrome', `Mở phiên cho “${account.label}”`, { service: account.service, profileDir })
  const child = spawn(chrome, args, { stdio: 'ignore', windowsHide: false })
  let spawnError: Error | null = null
  child.on('error', (error) => {
    spawnError = error
  })

  const startedAt = Date.now()
  let parsed: { port: number; wsPath: string }
  try {
    parsed = await waitForPort(profileDir, startedAt, child)
  } catch {
    if (spawnError) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Không mở được Google Chrome',
        fixHint: 'Kiểm tra đường dẫn Chrome trong Cài đặt rồi thử lại.'
      })
    }
    const processes = await listChromeProcesses()
    if (processes.some((item) => commandLineOwnsProfile(item.commandLine, profileDir))) {
      throw new FoodToolError('PROFILE_LOCKED')
    }
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chrome mở quá lâu mà chưa sẵn sàng',
      fixHint: 'Đóng cửa sổ Chrome vừa mở (nếu có) rồi thử lại.'
    })
  }

  let ownership = await verifyOwner(profileDir, parsed.port)
  for (let attempt = 0; attempt < 6 && !ownership.ok; attempt += 1) {
    await delay(400)
    ownership = await verifyOwner(profileDir, parsed.port)
  }
  if (!ownership.ok) {
    logger.warn('chrome', 'Cổng không thuộc đúng hồ sơ FoodClip', {
      port: parsed.port,
      reason: ownership.reason,
      profileDir
    })
    throw new FoodToolError('SESSION_MISMATCH')
  }
  if (!(await readDevtoolsVersion(parsed.port))) {
    throw new FoodToolError('SESSION_MISMATCH', {
      messageVi: 'Không xác nhận được trình duyệt vừa mở',
      fixHint: 'Đóng cửa sổ Chrome vừa mở rồi thử lại.'
    })
  }

  const info = sessionInfo(account, laneId, profileDir, ownership.pid as number, parsed.port)
  live.set(info.id, { info, wsPath: parsed.wsPath, child })
  saveRow(info)
  await positionSessionWindow(parsed.port, parsed.wsPath, hidden)
  child.on('exit', () => {
    void (async () => {
      // Chrome đôi khi tách tiến trình trình duyệt khỏi tiến trình vừa gọi.
      // Kiểm tra lại cổng trước khi coi phiên là đã đóng.
      await delay(700)
      const entry = live.get(info.id)
      if (!entry) return
      const current = await verifyOwner(profileDir, parsed.port)
      if (current.ok && current.pid) {
        entry.info.pid = current.pid
        entry.info.alive = true
        entry.info.isOurs = true
        saveRow(entry.info)
        broadcast()
        return
      }
      live.delete(info.id)
      deleteRow(info.id)
      broadcast()
      logger.info('chrome', `Phiên “${info.label}” đã đóng`)
    })()
  })
  broadcast()
  logger.info('chrome', `Phiên đã sẵn sàng cho “${account.label}”`, { pid: info.pid, port: info.port })
  return info
}

async function adoptRow(row: SessionRow): Promise<void> {
  const file = portFileFor(row.profile_dir)
  if (!fs.existsSync(file)) return
  const parsed = parseDevToolsActivePort(fs.readFileSync(file, 'utf8'))
  if (!parsed) return
  const ownership = await verifyOwner(row.profile_dir, parsed.port)
  if (!ownership.ok || !ownership.pid) return
  const info: BrowserSessionInfo = {
    id: row.id,
    service: row.service,
    label: row.label,
    accountId: row.account_id,
    laneId: row.lane_id,
    pid: ownership.pid,
    port: parsed.port,
    profileDir: row.profile_dir,
    openedAt: row.opened_at,
    alive: true,
    isOurs: true,
    keepOpen: Boolean(row.keep_open)
  }
  live.set(info.id, { info, wsPath: parsed.wsPath, child: null })
  saveRow(info)
}

async function reconcileSessions(): Promise<void> {
  const rows = getDb().all<SessionRow>('SELECT * FROM browser_sessions ORDER BY opened_at DESC')
  const seenProfiles = new Set<string>()
  for (const row of rows) {
    const key = row.profile_dir.toLowerCase()
    if (seenProfiles.has(key)) {
      deleteRow(row.id)
      continue
    }
    seenProfiles.add(key)
    try {
      await adoptRow(row)
    } catch (error) {
      logger.warn('chrome', 'Không khôi phục được phiên cũ', { error: String(error) })
    }
    if (!live.has(row.id)) deleteRow(row.id)
  }
  if (rows.length > 0) logger.info('chrome', `Đã kiểm tra ${rows.length} phiên cũ`)
}

export function startReconciliation(): void {
  reconcilePromise = reconcileSessions()
    .catch((error) => logger.warn('chrome', 'Kiểm tra phiên cũ thất bại', { error: String(error) }))
    .finally(() => {
      reconcilePromise = null
      broadcast()
    })
}

/** Mở phiên tuần tự: hai lần mở cùng lúc sẽ tranh khóa hồ sơ Chrome (PROFILE_LOCKED) như khi chạy nhiều cảnh song song. */
let openChain: Promise<unknown> = Promise.resolve()

export function openAccountSession(
  accountId: string,
  options: { hidden?: boolean } = {}
): Promise<BrowserSessionInfo> {
  const run = openChain.then(
    () => openAccountSessionInner(accountId, options),
    () => openAccountSessionInner(accountId, options)
  )
  openChain = run.catch(() => undefined)
  return run
}

async function openAccountSessionInner(
  accountId: string,
  options: { hidden?: boolean } = {}
): Promise<BrowserSessionInfo> {
  if (reconcilePromise) await reconcilePromise
  const hidden = options.hidden ?? true
  const account = getAccount(accountId)
  const profile = profileForAccount(account)

  for (const [id, entry] of live) {
    if (entry.info.profileDir.toLowerCase() !== profile.profileDir.toLowerCase()) continue
    const ownership = await verifyOwner(profile.profileDir, entry.info.port)
    if (ownership.ok && ownership.pid) {
      // Phiên Chrome mở từ bản cũ thiếu cờ tắt occlusion culling sẽ chiếu trực tiếp rất chậm: đóng và mở lại phiên mới.
      const procs = await listChromeProcesses().catch(() => [])
      const proc = procs.find((p) => p.pid === ownership.pid)
      if (proc && !proc.commandLine.includes('CalculateNativeWinOcclusion')) {
        logger.info('chrome', 'Phiên Chrome cũ thiếu cờ chống trễ chiếu, mở lại phiên mới', { label: entry.info.label })
        await closeSession(id).catch(() => undefined)
        break
      }
      entry.info.alive = true
      entry.info.isOurs = true
      entry.info.pid = ownership.pid
      await positionSessionWindow(entry.info.port, entry.wsPath, hidden)
      return entry.info
    }
    live.delete(id)
    deleteRow(id)
  }

  return launchSession(account, profile.profileDir, profile.laneId, hidden)
}

export async function openLogin(accountId: string): Promise<{ label: string; session: BrowserSessionInfo }> {
  const account = getAccount(accountId)
  // Đăng nhập là thao tác tay: luôn kéo cửa sổ Chrome vào màn hình.
  const session = await openAccountSession(account.id, { hidden: false })
  return { label: account.label, session }
}

/**
 * Mở Chrome "thường" (không bật cổng gỡ lỗi) cho bước đăng nhập Google.
 * Google thường chặn đăng nhập khi phát hiện trình duyệt bị điều khiển; mở
 * bằng cửa sổ thường rồi đóng lại, sau đó FoodClip mở lại để kiểm tra phiên.
 */
export async function openPlainLogin(accountId: string): Promise<{ label: string; profileDir: string }> {
  const account = getAccount(accountId)
  const profile = profileForAccount(account)

  for (const [id, entry] of live) {
    if (entry.info.profileDir.toLowerCase() !== profile.profileDir.toLowerCase()) continue
    await closeSession(id).catch(() => undefined)
  }

  const chrome = chromePath()
  fs.mkdirSync(profile.profileDir, { recursive: true })
  const child = spawn(
    chrome,
    [
      `--user-data-dir=${profile.profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
      '--lang=vi',
      `--window-size=${chromeWindowSize()}`,
      loginUrlFor(account.service)
    ],
    { stdio: 'ignore', windowsHide: false }
  )
  let spawnError: Error | null = null
  child.on('error', (error) => {
    spawnError = error
  })
  await delay(1200)
  if (spawnError) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Không mở được Google Chrome',
      fixHint: 'Kiểm tra đường dẫn Chrome trong Cài đặt rồi thử lại.'
    })
  }
  logger.info('chrome', `Mở Chrome thường để đăng nhập “${account.label}”`, { profileDir: profile.profileDir })
  return { label: account.label, profileDir: profile.profileDir }
}

async function readProbe(port: number, wsPath: string, service: ServiceId): Promise<LoginProbeData> {
  const cdp = await CdpConnection.connect(`ws://127.0.0.1:${port}${wsPath}`)
  try {
    const targets = await cdp.send<{ targetInfos: Array<{ targetId: string; type: string; url: string }> }>('Target.getTargets')
    const loginHost = new URL(loginUrlFor(service)).host
    const chosen =
      targets.targetInfos.find((target) => target.type === 'page' && target.url.includes(loginHost)) ??
      targets.targetInfos.find((target) => target.type === 'page' && /^https?:/i.test(target.url))
    let targetId = chosen?.targetId
    if (!targetId) {
      const created = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
      targetId = created.targetId
    }
    const attached = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
    const sessionId = attached.sessionId
    await cdp.send('Page.enable', {}, sessionId)
    await cdp.send('Runtime.enable', {}, sessionId)
    await cdp.send('Page.navigate', { url: loginUrlFor(service) }, sessionId)
    // Chờ trang tải xong bằng readyState thay vì sự kiện, để không đọc nhầm
    // trang cũ khi Chrome phát sự kiện tải của tab trước đó.
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const state = await cdp
        .send<{ result: { value?: string } }>(
          'Runtime.evaluate',
          { expression: 'document.readyState', returnByValue: true },
          sessionId,
          5000
        )
        .catch(() => null)
      if (state?.result.value === 'complete') break
      await delay(300)
    }
    await delay(2000)

    const evaluation = await cdp.send<{
      result: { value?: { url?: string; title?: string; bodyText?: string; hasLoginForm?: boolean; fireflyLoginStatus?: string | null } }
    }>(
      'Runtime.evaluate',
      {
        expression: `(() => {
          const body = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 3000)
          const inputs = Array.from(document.querySelectorAll('input'))
          const hasLoginForm = inputs.some((input) => {
            const type = (input.getAttribute('type') || 'text').toLowerCase()
            const hint = [input.getAttribute('placeholder'), input.getAttribute('name'), input.getAttribute('aria-label')]
              .filter(Boolean).join(' ').toLowerCase()
            return type === 'password' || /email|e-mail|phone|mobile|số điện thoại/.test(hint)
          })
          let fireflyLoginStatus = null
          try { fireflyLoginStatus = window.localStorage.getItem('adobe.dgp.mau.loginStatus.visit.FIREFLY_WEB') } catch {}
          return {
            url: location.href,
            title: document.title,
            bodyText: body,
            hasLoginForm,
            fireflyLoginStatus
          }
        })()`,
        returnByValue: true
      },
      sessionId
    )
    const value = evaluation.result.value ?? {}
    const cookieResponse = await cdp.send<{ cookies: Array<{ name: string; domain: string; expires: number }> }>(
      'Storage.getCookies',
      {},
      undefined,
      8000
    )
    const cookies: LoginCookie[] = cookieResponse.cookies.map((cookie) => ({
      name: cookie.name,
      domain: cookie.domain,
      expired: cookie.expires >= 0 && cookie.expires * 1000 < Date.now()
    }))
    return {
      url: value.url ?? '',
      title: value.title ?? '',
      bodyText: value.bodyText ?? '',
      cookies,
      hasLoginForm: Boolean(value.hasLoginForm),
      fireflyLoginStatus: value.fireflyLoginStatus ?? null
    }
  } finally {
    cdp.close()
  }
}

export async function checkLogin(accountId: string): Promise<LoginCheckResult> {
  const account = getAccount(accountId)
  const session = await openAccountSession(account.id)
  const ownership = await verifyOwner(session.profileDir, session.port)
  if (!ownership.ok) throw new FoodToolError('SESSION_MISMATCH')

  let probe: LoginProbeData
  try {
    const file = fs.readFileSync(portFileFor(session.profileDir), 'utf8')
    const parsed = parseDevToolsActivePort(file)
    if (!parsed || parsed.port !== session.port) throw new Error('missing port')
    probe = await readProbe(session.port, parsed.wsPath, account.service)
  } catch (error) {
    logger.warn('chrome', 'Không đọc được trạng thái đăng nhập', { error: String(error) })
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Không đọc được trạng thái đăng nhập',
      fixHint: 'Đóng cửa sổ Chrome của tài khoản này rồi kiểm tra lại.'
    })
  }

  const verdict = judgeLogin(account.service, probe)
  if (verdict.state === 'da_dang_nhap') setAccountLoggedIn(account.id, true)
  if (verdict.state === 'chua_dang_nhap') setAccountLoggedIn(account.id, false)
  logger.info('chrome', 'Đã kiểm tra đăng nhập', { service: account.service, state: verdict.state })
  return {
    state: verdict.state,
    loggedIn: verdict.state === 'da_dang_nhap' ? true : verdict.state === 'chua_dang_nhap' ? false : null,
    messageVi: verdict.messageVi,
    url: probe.url || null,
    checkedAt: Date.now()
  }
}

export function confirmLogin(accountId: string): Account {
  const account = getAccount(accountId)
  setAccountLoggedIn(account.id, true)
  return getAccount(account.id)
}

/**
 * Lấy địa chỉ WebSocket của đúng phiên Chrome đang mở. Chỉ dùng sau khi đã mở
 * phiên bằng openAccountSession() để bảo đảm đúng thư mục dữ liệu Chrome.
 */
export function sessionWsEndpoint(session: BrowserSessionInfo): string {
  const file = portFileFor(session.profileDir)
  try {
    const parsed = parseDevToolsActivePort(fs.readFileSync(file, 'utf8'))
    if (parsed && parsed.port === session.port) {
      return `ws://127.0.0.1:${parsed.port}${parsed.wsPath}`
    }
  } catch {
    // rơi xuống lỗi bên dưới
  }
  throw new FoodToolError('SESSION_MISMATCH', {
    messageVi: 'Không kết nối được vào cửa sổ Chrome của FoodClip',
    fixHint: 'Đóng cửa sổ Chrome của tài khoản này rồi mở lại.'
  })
}

export async function snapshotSessions(): Promise<BrowserSessionInfo[]> {
  if (live.size === 0) return []
  const [netstat, processes] = await Promise.all([listTcpListeners(), listChromeProcesses()])
  const listeners = parseNetstatListeners(netstat)
  let changed = false
  for (const [id, entry] of live) {
    const listenerPid = listeners.get(entry.info.port) ?? null
    const process = listenerPid ? processes.find((item) => item.pid === listenerPid) : findProcess(processes, entry.info.pid)
    const alive = Boolean(process)
    const isOurs = Boolean(
      listenerPid && listenerPid === entry.info.pid && process && commandLineOwnsProfile(process.commandLine, entry.info.profileDir)
    )
    if (entry.info.alive !== alive || entry.info.isOurs !== isOurs) changed = true
    entry.info.alive = alive
    entry.info.isOurs = isOurs
    if (!alive) {
      live.delete(id)
      deleteRow(id)
      changed = true
    }
  }
  if (changed) broadcast()
  return Array.from(live.values()).map((entry) => entry.info)
}

function findProcess(processes: WindowsProcess[], pid: number): WindowsProcess | undefined {
  return processes.find((item) => item.pid === pid)
}

export async function checkIsolation(): Promise<BrowserIsolationReport> {
  const chrome = getToolStatus(true).chrome
  const sessions = await snapshotSessions()
  const listeners = parseNetstatListeners(await listTcpListeners())
  const ownPorts = sessions.filter((session) => session.alive && session.isOurs).map((session) => session.port)
  const foreignPorts = foreignDebugPorts(listeners, ownPorts)
  const mismatched = sessions.filter((session) => !session.alive || !session.isOurs)
  const notes: string[] = []
  if (!chrome.ok) notes.push('Chưa tìm thấy Chrome. Hãy cài Chrome hoặc chọn đúng đường dẫn trong Cài đặt.')
  if (sessions.length === 0) notes.push('Chưa có phiên Chrome nào đang mở. Mở một tài khoản để kiểm tra cách ly.')
  if (sessions.length > 0 && mismatched.length === 0) {
    notes.push('Mọi phiên đang mở đều thuộc đúng thư mục Chrome của FoodClip.')
  }
  for (const session of mismatched) {
    notes.push(`Phiên “${session.label}” không còn khớp với tiến trình Chrome đang mở. Hãy đóng phiên rồi mở lại.`)
  }
  for (const port of foreignPorts) {
    notes.push(`Cổng ${port} đang do chương trình khác mở. FoodClip không kết nối và không tắt chương trình đó.`)
  }
  return {
    chromePath: chrome.path,
    sessions,
    foreignPorts,
    ok: chrome.ok && mismatched.length === 0,
    notes,
    checkedAt: Date.now()
  }
}

/** Đóng các phiên Chrome đã xác minh của một tài khoản trước khi xoá tài khoản. */
export async function closeSessionsForAccount(accountId: string): Promise<void> {
  const targets = [...live.values()]
    .filter((entry) => entry.info.accountId === accountId)
    .map((entry) => entry.info)
  for (const target of targets) {
    try {
      await closeSession(target.id)
    } catch (error) {
      logger.warn('chrome', `Không đóng được phiên “${target.label}” trước khi xoá tài khoản`, {
        error: String(error)
      })
    }
  }
}

/** Tắt hẳn cửa sổ Chrome của mọi tài khoản thuộc một dịch vụ (Flow/Firefly...). */
export async function closeSessionsForService(service: ServiceId): Promise<void> {
  const targets = [...live.values()]
    .filter((entry) => entry.info.service === service)
    .map((entry) => entry.info)
  for (const target of targets) {
    try {
      await closeSession(target.id)
    } catch (error) {
      logger.warn('chrome', `Không đóng được phiên “${target.label}”`, { error: String(error) })
    }
  }
}

export async function closeSession(id: string): Promise<boolean> {
  const entry = live.get(id)
  if (!entry) {
    deleteRow(id)
    return true
  }
  const ownership = await verifyOwner(entry.info.profileDir, entry.info.port)
  if (!ownership.ok && ownership.reason !== 'no-listener' && ownership.reason !== 'no-process') {
    throw new FoodToolError('SESSION_MISMATCH')
  }
  if (ownership.ok && ownership.pid) {
    await killPidTree(ownership.pid)
    await delay(400)
  }
  live.delete(id)
  deleteRow(id)
  broadcast()
  logger.info('chrome', `Đã đóng phiên “${entry.info.label}”`)
  return true
}
