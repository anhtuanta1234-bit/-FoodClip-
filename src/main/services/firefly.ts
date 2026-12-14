import fs from 'node:fs'
import path from 'node:path'
import type { FireflyProgress, FireflyRunAllResult, FireflyRunInput, FlowStatus, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import { projectScenes, chosenSceneImage, saveSceneLogo, resetSceneLogo } from './scenes'
import {
  openTab,
  closeTab,
  navigate,
  evaluate,
  waitFor,
  uploadFiles,
  fetchImage,
  saveDataUrl,
  setDownloadDir,
  listFilesSafe,
  waitForNewFile,
  delay,
  type BrowserPage
} from './browserPage'
import { listAccounts } from './accounts'
import { closeSessionsForService, openAccountSession } from './chromeSession'
import { emitToWindows } from './events'
import { mediaUrlFor } from '../protocol'
import { logger } from './logger'

/** Các tab Firefly đang mở, mỗi cảnh một tab riêng để chạy song song. */
const fireflyTabs = new Map<string, BrowserPage>()

/** Các cảnh/dự án đang bị người dùng bấm dừng xóa logo. */
const fireflyStopScenes = new Set<string>()
const fireflyStopProjects = new Set<string>()

function fireflyStopped(projectId: string, sceneId: string): boolean {
  return fireflyStopScenes.has(sceneId) || fireflyStopProjects.has(projectId)
}

function assertFireflyNotStopped(projectId: string, sceneId: string): void {
  if (fireflyStopped(projectId, sceneId)) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
  }
}

export function stopFireflyScene(sceneId: string): boolean {
  fireflyStopScenes.add(sceneId)
  const page = fireflyTabs.get(sceneId)
  if (page) {
    closeTab(page)
    fireflyTabs.delete(sceneId)
  }
  return true
}

export function stopFireflyAll(projectId: string): boolean {
  fireflyStopProjects.add(projectId)
  const ids = new Set(projectScenes(projectId).map((scene) => scene.id))
  for (const [sceneId, page] of [...fireflyTabs.entries()]) {
    if (!ids.has(sceneId)) continue
    closeTab(page)
    fireflyTabs.delete(sceneId)
  }
  return true
}

/** Tab mở khi bấm "Đổi Gmail" để người dùng tự đăng nhập Gmail mới. */
let switchTab: BrowserPage | null = null

/** Số lượt Firefly free đã dùng trong ngày của Gmail hiện tại (mặc định 3 lượt/ngày). */
let freeUsed = 0
let freeDay = new Date().toDateString()

function quotaState(limit: number): { used: number; limit: number } {
  const today = new Date().toDateString()
  if (freeDay !== today) {
    freeDay = today
    freeUsed = 0
  }
  return { used: freeUsed, limit: Math.max(1, limit || 3) }
}

function bumpFreeUsed(): void {
  const today = new Date().toDateString()
  if (freeDay !== today) {
    freeDay = today
    freeUsed = 0
  }
  freeUsed += 1
}

function emitProgress(progress: FireflyProgress): void {
  emitToWindows(IPC.fireflyEvent, progress)
}

function report(
  projectId: string,
  sceneId: string,
  status: FlowStatus,
  message: string,
  percent: number | null,
  imageUrl: string | null,
  extra?: Partial<FireflyProgress>
): void {
  const settings = getAllSettings()
  const quota = quotaState(settings.fireflyDailyLimit || 3)
  emitProgress({
    projectId,
    sceneId,
    status,
    message,
    percent,
    imageUrl,
    freeUsed: extra?.freeUsed ?? quota.used,
    freeLimit: extra?.freeLimit ?? quota.limit,
    needSwitchAccount: extra?.needSwitchAccount ?? false,
    screenUrl: extra?.screenUrl ?? null
  })
}

function pageError(step: string): FoodToolError {
  return new FoodToolError('UNKNOWN', {
    messageVi: step,
    fixHint:
      'Cửa sổ Chrome đang mở. Hãy xem trang Adobe Firefly, kiểm tra đã đăng nhập rồi bấm thử lại. Nếu giao diện Adobe thay đổi, hãy làm tay một ảnh để xem các bước.'
  })
}

interface PageState {
  href: string
  body: string
  loginPage: boolean
  hasFileInput: boolean
  hasCanvas: boolean
}

async function pageState(page: BrowserPage): Promise<PageState> {
  return evaluate<PageState>(
    page,
    `(() => {
      const body = document.body ? document.body.innerText : ''
      const href = location.href
      const loginPage = /adobe\\.com\\/(login|signin|\\u0111\\u0103ng-nh\\u1eadp)/i.test(href) ||
        (!document.querySelector('input[type="file"]') && /(\\u0111\\u0103ng nh\\u1eadp|sign in|log in|login)/i.test(body.slice(0, 1500)))
      return {
        href,
        body: body.slice(0, 3000),
        loginPage,
        hasFileInput: Boolean(document.querySelector('input[type="file"]')),
        hasCanvas: Boolean(document.querySelector('canvas'))
      }
    })()`
  )
}

const HELPERS = `
const norm = (s) => (s || '')
  .normalize('NFD')
  .replace(/[\\u0300-\\u036f]/g, '')
  .replace(/\\u0111/g, 'd')
  .replace(/\\u0110/g, 'D')
  .toLowerCase();
const seen = (el) => {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return rect.width > 1 && rect.height > 1 && style.visibility !== 'hidden' && style.display !== 'none';
};
const labelOf = (el) => norm(
  (el.innerText || '') + ' ' +
  (el.getAttribute('aria-label') || '') + ' ' +
  (el.getAttribute('title') || '') + ' ' +
  (el.getAttribute('data-testid') || '')
);
const clickText = (patterns) => {
  const nodes = Array.from(document.querySelectorAll('button,[role="button"],a,label,[role="tab"],li'));
  for (const el of nodes) {
    if (!seen(el)) continue;
    const text = labelOf(el);
    if (patterns.some((p) => text.includes(norm(p)))) { el.click(); return true; }
  }
  return false;
};
`

async function clickText(page: BrowserPage, patterns: string[]): Promise<boolean> {
  return evaluate<boolean>(page, `(() => { ${HELPERS}; return clickText(${JSON.stringify(patterns)}); })()`).catch(
    () => false
  )
}

/** Vào màn hình "Chỉnh sửa hình ảnh": bấm Hình ảnh ở thanh trái rồi chọn Chỉnh sửa hình ảnh. */
async function openImageEditor(page: BrowserPage): Promise<void> {
  const state = await pageState(page)
  if (/chỉnh sửa ảnh/i.test(state.body) && /tải lên/i.test(state.body)) return
  await clickText(page, ['Hình ảnh', 'Hinh anh'])
  await delay(1200)
  await clickText(page, ['Chỉnh sửa hình ảnh', 'Chinh sua hinh anh', 'Edit image'])
  await delay(2500)
}

async function ensureFileInput(page: BrowserPage): Promise<void> {
  const state = await pageState(page)
  if (state.hasFileInput) return
  await clickText(page, ['tải ảnh lên', 'tai anh len', 'upload', 'tải lên', 'tai len', 'chọn ảnh', 'chon anh'])
  await delay(1500)
  const after = await pageState(page)
  if (!after.hasFileInput) {
    throw pageError('Chưa thấy ô nhận ảnh của Firefly')
  }
}

/** Đọc số lượt Firefly free còn lại hôm nay trên trang ("Hôm nay còn 0 lượt tạo"). */
async function readFreeRemaining(page: BrowserPage): Promise<number | null> {
  return evaluate<number | null>(
    page,
    `(() => {
      const text = document.body ? document.body.innerText : '';
      const m = text.match(/còn\\s*(\\d+)\\s*lượt/i) || text.match(/(\\d+)\\s*lượt tạo/i);
      return m ? Number(m[1]) : null;
    })()`
  ).catch(() => null)
}

async function waitForEditor(page: BrowserPage): Promise<void> {
  await waitFor<boolean>(
    page,
    `(() => {
      const canvas = document.querySelector('canvas');
      const images = Array.from(document.querySelectorAll('img')).filter((img) => img.naturalWidth > 200);
      return Boolean(canvas) || images.length > 0;
    })()`,
    { timeoutMs: 60_000, description: 'khung sửa ảnh của Firefly' }
  )
  await delay(2000)
}

interface EditorBox {
  x: number
  y: number
  width: number
  height: number
}

async function editorBox(page: BrowserPage): Promise<EditorBox> {
  const box = await evaluate<EditorBox | null>(
    page,
    `(() => {
      const candidates = [];
      for (const canvas of document.querySelectorAll('canvas')) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 120 && rect.height > 120) candidates.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      }
      for (const img of document.querySelectorAll('img')) {
        const rect = img.getBoundingClientRect();
        if (rect.width > 200 && rect.height > 200 && img.naturalWidth > 300) candidates.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      }
      candidates.sort((a, b) => b.width * b.height - a.width * a.height);
      return candidates[0] || null;
    })()`
  )
  if (!box) throw pageError('Chưa thấy khung ảnh để xoá logo')
  return box
}

function clampPercent(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback
}

/**
 * Vùng logo tính theo % ảnh 9:16. x, y là góc trên-trái; w, h là kích thước vùng.
 * Giá trị được chặn trong khung ảnh để không quét ra ngoài.
 */
function logoRegion(settings: {
  fireflyLogoX: number
  fireflyLogoY: number
  fireflyLogoW: number
  fireflyLogoH: number
}): { x: number; y: number; w: number; h: number } {
  const x = clampPercent(settings.fireflyLogoX, 80.1) / 100
  const y = clampPercent(settings.fireflyLogoY, 88.9) / 100
  const w = Math.min(100 - x * 100, clampPercent(settings.fireflyLogoW, 6.8)) / 100
  const h = Math.min(100 - y * 100, clampPercent(settings.fireflyLogoH, 3.8)) / 100
  return { x, y, w: Math.max(0.005, w), h: Math.max(0.005, h) }
}

/** Mô tả vùng logo để hiện trong nhật ký và giao diện. */
export function logoRegionLabel(settings: {
  fireflyLogoX: number
  fireflyLogoY: number
  fireflyLogoW: number
  fireflyLogoH: number
}): string {
  return `x ${settings.fireflyLogoX}% · y ${settings.fireflyLogoY}% · ${settings.fireflyLogoW}% × ${settings.fireflyLogoH}%`
}

/**
 * Quét vùng logo cố định bằng chuột thật trên khung ảnh Firefly.
 * Vùng logo được khai báo ngay trong Bước 3 nên mọi ảnh dùng cùng một vị trí.
 */
async function paintLogoRegion(page: BrowserPage, box: EditorBox): Promise<void> {
  const settings = getAllSettings()
  const region = logoRegion(settings)
  const left = box.x + region.x * box.width
  const top = box.y + region.y * box.height
  const right = left + region.w * box.width
  const bottom = top + region.h * box.height
  const brush = Math.max(6, Math.min(80, settings.fireflyBrush))
  const step = Math.max(6, brush * 0.55)
  const rows = Math.max(1, Math.ceil((bottom - top) / step))
  const cols = Math.max(1, Math.ceil((right - left) / step))

  const mouse = async (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    x: number,
    y: number,
    buttons: number
  ): Promise<void> => {
    await page.cdp.send(
      'Input.dispatchMouseEvent',
      { type, x, y, button: 'left', buttons, clickCount: 1 },
      page.sessionId
    )
  }

  // Quét từng hàng bằng nét cọ liền như tay người dùng, đúng vùng logo đã khai báo.
  for (let row = 0; row < rows; row += 1) {
    const y = Math.min(bottom, top + row * step + step / 2)
    await mouse('mousePressed', left, y, 1)
    const moves = Math.max(2, cols)
    for (let col = 1; col <= moves; col += 1) {
      const x = Math.min(right, left + (col / moves) * Math.max(1, right - left))
      await mouse('mouseMoved', x, y, 1)
    }
    await mouse('mouseReleased', right, y, 0)
  }
  // Chấm thêm một điểm ở tâm vùng logo cho chắc chắn.
  await mouse('mousePressed', (left + right) / 2, (top + bottom) / 2, 1)
  await mouse('mouseReleased', (left + right) / 2, (top + bottom) / 2, 0)
  await delay(800)
}

/** Cắt ảnh theo tỉ lệ 9:16: Cắt và mở rộng → Thêm → 9:16 → Cắt. */
async function applyCrop916(page: BrowserPage): Promise<void> {
  const toolClicked = await clickText(page, ['Cắt và mở rộng', 'Cat va mo rong', 'Crop and expand', 'crop'])
  if (!toolClicked) return
  await delay(1000)

  // Bấm nút "Thêm" ở thanh dưới cùng để mở danh sách tỉ lệ.
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const bottom = buttons.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top > window.innerHeight * 0.55 && (el.innerText || '').trim().startsWith('Thêm');
    });
    const add = bottom[bottom.length - 1];
    if (add) { add.click(); return true; }
    return false;
  })()`).catch(() => false)
  await delay(1000)

  const ratioPicked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="option"],[role="button"],label,div')).filter(seen);
    const option = nodes.find((el) => (el.innerText || '').trim() === '9:16');
    if (option) { option.click(); return true; }
    return clickText(['9:16']);
  })()`).catch(() => false)
  await delay(800)
  if (!ratioPicked) return

  // Bấm Cắt để áp dụng (nút ở thanh dưới cùng, tránh nhầm nút công cụ cùng tên).
  const applied = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const bottom = buttons.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top > window.innerHeight * 0.55 && (el.innerText || '').trim() === 'Cắt';
    });
    const apply = bottom[bottom.length - 1];
    if (apply) { apply.click(); return true; }
    return false;
  })()`).catch(() => false)
  if (!applied) await clickText(page, ['Áp dụng', 'Hoàn tất', 'Xong', 'Done'])
  await delay(1500)
}

/** Đặt cỡ cọ trên Firefly đúng theo thông số trong tool (vd tool để 20px thì Firefly chọn 20px). */
async function setBrushSize(page: BrowserPage, px: number): Promise<void> {
  // Mở bảng cỡ cọ bằng nút đang hiển thị số px hiện tại.
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const sizeBtn = buttons.find((el) => /brush|cọ|kich thuoc co/.test(labelOf(el))) ||
      buttons.find((el) => /^\\d+(\\s*px)?$/i.test((el.innerText || '').trim()));
    if (sizeBtn) { sizeBtn.click(); return true; }
    return false;
  })()`).catch(() => false)
  await delay(700)

  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const target = ${px};
    const ranges = Array.from(document.querySelectorAll('input[type="range"]')).filter(seen);
    if (ranges.length === 0) return false;
    // Thanh trượt đầu tiên trong bảng cỡ cọ là "Kích thước cọ".
    const range = ranges[0];
    const max = Number(range.max) || 256;
    const value = Math.max(Number(range.min) || 1, Math.min(max, target));
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(range, String(value));
    else range.value = String(value);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`).catch(() => false)
  await delay(500)
}

/** Bấm nút Xóa để Firefly tạo sinh xoá vùng đã đánh dấu. */
async function clickEraseGenerate(page: BrowserPage): Promise<void> {
  const clicked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const bottom = buttons.filter((el) => {
      const r = el.getBoundingClientRect();
      const t = (el.innerText || '').trim();
      return r.top > window.innerHeight * 0.55 && t === 'Xóa';
    });
    const erase = bottom[bottom.length - 1];
    if (erase) { erase.click(); return true; }
    return false;
  })()`).catch(() => false)
  if (!clicked) {
    const fallback = await clickText(page, ['Xóa', 'sinh ảnh', 'tạo', 'generate'])
    if (!fallback) throw pageError('Không bấm được nút Xóa trên Firefly')
  }
  await delay(1500)
}

interface ResultImage {
  src: string
  width: number
  height: number
}

async function listResultImages(page: BrowserPage, baseline: number): Promise<ResultImage[]> {
  return evaluate<ResultImage[]>(
    page,
    `(() => {
      const images = Array.from(document.querySelectorAll('img'))
        .filter((img) => img.naturalWidth >= 300 && img.naturalHeight >= 300)
        .filter((img) => {
          const src = img.currentSrc || img.src || '';
          return src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('http');
        })
        .map((img) => ({ src: img.currentSrc || img.src, width: img.naturalWidth, height: img.naturalHeight }));
      return images.slice(${baseline});
    })()`
  )
}

async function waitForResult(
  page: BrowserPage,
  baseline: number,
  shouldStop?: () => boolean
): Promise<ResultImage> {
  const deadline = Date.now() + 300_000
  while (Date.now() < deadline) {
    if (shouldStop?.()) {
      throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
    }
    const images = await listResultImages(page, baseline).catch(() => [] as ResultImage[])
    if (images.length > 0) {
      await delay(1500)
      const latest = await listResultImages(page, baseline).catch(() => images)
      return latest[latest.length - 1] ?? images[images.length - 1]!
    }
    // Firefly báo hoàn tất quá trình tạo sinh xoá logo.
    const doneText = await evaluate<boolean>(
      page,
      `(() => /(quá trình.*hoàn tất|tạo sinh.*hoàn tất|hoàn tất quá trình|generation complete|complete)/i.test(document.body ? document.body.innerText : ''))()`
    ).catch(() => false)
    if (doneText) {
      await delay(2000)
      const latest = await listResultImages(page, 0).catch(() => [] as ResultImage[])
      if (latest.length > 0) return latest[latest.length - 1]!
    }
    await delay(2500)
  }
  throw pageError('Firefly chưa trả ảnh đã xoá logo')
}

async function runScene(projectId: string, sceneId: string): Promise<Scene> {
  const project = getProjectById(projectId)
  const scenes = projectScenes(projectId)
  const scene = scenes.find((item) => item.id === sceneId)
  if (!scene) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy cảnh này', fixHint: 'Tải lại dự án rồi thử lại.' })
  }
  const source = chosenSceneImage(scene)
  if (!source) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Cảnh ${scene.idx} chưa có ảnh để xoá logo`,
      fixHint: 'Quay lại Bước 3, chạy Flow và chọn ảnh cho cảnh này trước.'
    })
  }

  const settings = getAllSettings()
  fireflyStopScenes.delete(sceneId)
  report(projectId, sceneId, 'dang_chay', `Đang mở Firefly cho cảnh ${scene.idx}...`, 5, null)

  // Kiểm tra lượt free trong ngày trước khi mở tab.
  const quota = quotaState(settings.fireflyDailyLimit || 3)
  if (quota.used >= quota.limit) {
    const message = `Gmail hiện tại đã hết ${quota.limit} lượt Firefly free hôm nay (${quota.used}/${quota.limit}). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".`
    saveSceneLogo(sceneId, 'loi', scene.logoImagePath, message)
    report(projectId, sceneId, 'loi', message, null, null, { needSwitchAccount: true, freeUsed: quota.used, freeLimit: quota.limit })
    throw new FoodToolError('FIREFLY_QUOTA', { messageVi: message, fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục".' })
  }

  const accounts = listAccounts().filter((account) => account.service === 'firefly')
  if (accounts.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có tài khoản Adobe Firefly',
      fixHint: 'Vào mục Tài khoản để thêm tài khoản Firefly và đăng nhập, rồi thử lại.'
    })
  }

  let page: BrowserPage | null = fireflyTabs.get(sceneId) ?? null
  const screencastStop: { current: (() => void) | null } = { current: null }
  let lastProgress: { status: FlowStatus; message: string; percent: number | null } = {
    status: 'dang_chay',
    message: `Đang mở Firefly cho cảnh ${scene.idx}...`,
    percent: 5
  }
  const emitSceneProgress = (status: FlowStatus, message: string, percent: number | null, imageUrl: string | null = null, extra?: Partial<FireflyProgress>): void => {
    lastProgress = { status, message, percent }
    report(projectId, sceneId, status, message, percent, imageUrl, extra)
  }

  const startScreencast = async (target: BrowserPage): Promise<void> => {
    let lastSent = 0
    const off = target.cdp.on('Page.screencastFrame', (params, incomingSession) => {
      if (incomingSession && incomingSession !== target.sessionId) return
      const now = Date.now()
      if (now - lastSent < 500) return
      lastSent = now
      const frame = params as { data?: string; sessionId?: number }
      if (!frame.data) return
      emitProgress({
        projectId,
        sceneId,
        status: lastProgress.status,
        message: lastProgress.message,
        percent: lastProgress.percent,
        imageUrl: null,
        screenUrl: `data:image/jpeg;base64,${frame.data}`,
        freeUsed: quotaState(getAllSettings().fireflyDailyLimit || 3).used,
        freeLimit: quotaState(getAllSettings().fireflyDailyLimit || 3).limit
      })
      if (typeof frame.sessionId === 'number') {
        void target.cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }, target.sessionId).catch(() => undefined)
      }
    })
    await target.cdp
      .send('Page.startScreencast', { format: 'jpeg', quality: 68, maxWidth: 1152, maxHeight: 720, everyNthFrame: 3 }, target.sessionId)
      .catch(() => undefined)
    screencastStop.current = () => {
      off()
      void target.cdp.send('Page.stopScreencast', {}, target.sessionId).catch(() => undefined)
    }
  }

  try {
    if (!page || page.closed) {
      const session = await openAccountSession(accounts[0]!.id)
      page = await openTab(session, settings.fireflyUrl || 'https://firefly.adobe.com')
      fireflyTabs.set(sceneId, page)
    }
    await startScreencast(page)
    const state = await pageState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Adobe trong phiên Chrome này',
        fixHint: 'Vào Tài khoản, thêm tài khoản Adobe Firefly và đăng nhập, rồi thử lại.'
      })
    }
    await navigate(page, settings.fireflyUrl || 'https://firefly.adobe.com')
    await delay(2500)

    // Đồng bộ số lượt còn lại hiển thị trên Firefly với bộ đếm trong tool.
    const remaining = await readFreeRemaining(page)
    if (remaining !== null) {
      const limit = settings.fireflyDailyLimit || 3
      freeUsed = Math.max(0, Math.min(limit, limit - remaining))
      freeDay = new Date().toDateString()
      if (remaining <= 0) {
        throw new FoodToolError('FIREFLY_QUOTA', {
          messageVi: `Gmail hiện tại đã hết lượt Firefly free hôm nay (0 còn lại). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".`,
          fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục" để chạy tiếp đúng cảnh này.'
        })
      }
    }

    emitSceneProgress('dang_chay', `Đang vào Chỉnh sửa hình ảnh cảnh ${scene.idx}...`, 12)
    await openImageEditor(page)
    await ensureFileInput(page)

    assertFireflyNotStopped(projectId, sceneId)
    emitSceneProgress('dang_chay', `Đang tải ảnh cảnh ${scene.idx} lên Firefly...`, 22)
    await uploadFiles(page, [source])
    await waitForEditor(page)

    emitSceneProgress('dang_chay', `Đang cắt ảnh cảnh ${scene.idx} theo tỉ lệ 9:16...`, 32)
    await applyCrop916(page)

    emitSceneProgress('dang_chay', `Đang chọn công cụ chấm xoá và cỡ cọ ${settings.fireflyBrush}px...`, 40)
    await clickText(page, ['Chấm sửa và xóa', 'Cham sua va xoa', 'Generative Remove', 'Remove'])
    await delay(800)
    await setBrushSize(page, settings.fireflyBrush)

    emitSceneProgress('dang_chay', `Đang chấm vùng logo cảnh ${scene.idx}...`, 52)
    const box = await editorBox(page)
    const baseline = (await listResultImages(page, 0).catch(() => [])).length
    await paintLogoRegion(page, box)

    assertFireflyNotStopped(projectId, sceneId)
    emitSceneProgress('dang_chay', `Firefly đang xoá logo cảnh ${scene.idx}...`, 68)
    await clickEraseGenerate(page)
    const result = await waitForResult(page, baseline, () => fireflyStopped(projectId, sceneId))

    emitSceneProgress('dang_chay', `Đang tải ảnh đã xoá logo cảnh ${scene.idx} về...`, 84)
    const targetDir = path.join(project.projectDir, '_anhtamxoalogo')
    fs.mkdirSync(targetDir, { recursive: true })
    await setDownloadDir(page, targetDir)
    const beforeDownloads = new Set(listFilesSafe(targetDir))
    await clickText(page, ['Tải xuống', 'Tai xuong', 'Download'])
    await delay(900)
    // Nếu có menu định dạng sau khi bấm tải xuống, chọn mục đầu tiên.
    await evaluate<boolean>(page, `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="option"]')).filter(seen);
      const option = nodes.find((el) => /png|jpg|jpeg/i.test((el.innerText || '').trim()));
      if (option) { option.click(); return true; }
      return false;
    })()`).catch(() => false)
    const downloaded = await waitForNewFile(targetDir, beforeDownloads, 45_000)

    let saved: string
    if (downloaded && fs.existsSync(downloaded)) {
      const ext = path.extname(downloaded).toLowerCase() || '.png'
      saved = path.join(targetDir, `canh_${scene.idx}${ext}`)
      if (path.resolve(downloaded) !== path.resolve(saved)) fs.copyFileSync(downloaded, saved)
    } else {
      const image = await fetchImage(page, result.src)
      if (!image) throw pageError('Không tải được ảnh kết quả từ Firefly')
      saved = saveDataUrl(image.dataUrl, path.join(targetDir, `canh_${scene.idx}.png`))
    }

    bumpFreeUsed()
    const updatedSettings = getAllSettings()
    const afterQuota = quotaState(updatedSettings.fireflyDailyLimit || 3)
    const updated = saveSceneLogo(sceneId, 'xong', saved, `Đã xoá logo vùng ${logoRegionLabel(updatedSettings)}. Lượt free đã dùng ${afterQuota.used}/${afterQuota.limit}.`)
    emitSceneProgress('xong', `Đã xoá logo cảnh ${scene.idx}.`, 100, mediaUrlFor(saved), {
      freeUsed: afterQuota.used,
      freeLimit: afterQuota.limit,
      needSwitchAccount: afterQuota.used >= afterQuota.limit
    })
    logger.info('firefly', 'Đã xoá logo bằng Firefly', { projectId, sceneId, saved })
    screencastStop.current?.()
    closeTab(page)
    fireflyTabs.delete(sceneId)
    if (!updated) throw pageError('Không lưu được ảnh đã xoá logo')
    return { ...updated, logoImageUrl: mediaUrlFor(saved) }
  } catch (error) {
    screencastStop.current?.()
    if (page) {
      closeTab(page)
      fireflyTabs.delete(sceneId)
    }
    const stopped = fireflyStopped(projectId, sceneId)
    const message = stopped
      ? 'Đã dừng theo yêu cầu của bạn.'
      : error instanceof FoodToolError
        ? error.appError.messageVi
        : `Không xoá được logo cảnh ${scene.idx}`
    const isQuota = error instanceof FoodToolError && error.appError.code === 'FIREFLY_QUOTA'
    saveSceneLogo(sceneId, 'loi', scene.logoImagePath, message)
    report(projectId, sceneId, 'loi', message, null, null, { needSwitchAccount: isQuota })
    throw error
  }
}

/** Chạy xoá logo cho một cảnh. */
export async function runFireflyScene(input: FireflyRunInput): Promise<Scene> {
  return runScene(input.projectId, input.sceneId)
}

/** Chạy xoá logo cho mọi cảnh còn thiếu ảnh: tối đa 3 tab Firefly chạy song song. */
export async function runFireflyAll(projectId: string): Promise<FireflyRunAllResult> {
  const project = getProjectById(projectId)
  if (!project.orderLocked) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa khoá thứ tự cảnh',
      fixHint: 'Vào Bước 1, bấm “Khoá thứ tự” để cố định đúng thứ tự 1..n.'
    })
  }
  const scenes = projectScenes(projectId)
  const todo = scenes.filter((scene) => scene.logoStatus !== 'xong' || !scene.logoImagePath)
  if (todo.length === 0) return { done: 0, failed: 0, errors: [] }

  const quota = quotaState(getAllSettings().fireflyDailyLimit || 3)
  for (const scene of todo) {
    report(projectId, scene.id, 'chua', `Cảnh ${scene.idx}: đang xếp hàng...`, null, null, {
      freeUsed: quota.used,
      freeLimit: quota.limit
    })
  }

  fireflyStopProjects.delete(projectId)
  let done = 0
  const errors: string[] = []
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < todo.length) {
      if (fireflyStopProjects.has(projectId)) break
      const scene = todo[cursor]
      cursor += 1
      if (!scene) break
      try {
        await runScene(projectId, scene.id)
        done += 1
      } catch (error) {
        errors.push(error instanceof FoodToolError ? error.appError.messageVi : `Cảnh ${scene.idx}: lỗi không rõ`)
      }
    }
  }
  const workerCount = Math.min(3, todo.length)
  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()))
  } finally {
    fireflyStopProjects.delete(projectId)
  }
  return { done, failed: errors.length, errors }
}

/** Người dùng đã kiểm tra ảnh xoá logo rồi xác nhận sang bước Prompt video. */
export function confirmFireflyStep(projectId: string): ReturnType<typeof getProjectById> {
  const scenes = projectScenes(projectId)
  const done = scenes.filter((scene) => scene.logoStatus === 'xong' && scene.logoImagePath && fs.existsSync(scene.logoImagePath))
  if (done.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có ảnh xoá logo để xác nhận',
      fixHint: 'Bấm “Chạy tất cả” ở Bước 4, đợi Firefly xoá logo rồi hãy xác nhận.'
    })
  }
  const missing = scenes.length - done.length
  if (missing > 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Còn ${missing} cảnh chưa xoá logo`,
      fixHint: 'Chạy lại các cảnh còn thiếu để đủ ảnh trước khi sang bước tiếp theo.'
    })
  }
  completeStep(projectId, 4, 5)
  return getProjectById(projectId)
}

/** Đóng toàn bộ tab Firefly để nhẹ máy. */
export function closeFireflyTabs(): void {
  for (const page of fireflyTabs.values()) closeTab(page)
  fireflyTabs.clear()
  if (switchTab) {
    closeTab(switchTab)
    switchTab = null
  }
}

/** Đóng hẳn cửa sổ Chrome Firefly (không chỉ đóng tab). */
export async function closeFireflyChrome(): Promise<void> {
  closeFireflyTabs()
  await closeSessionsForService('firefly')
}

/**
 * Mở Chrome Firefly hiện lên màn hình để người dùng tự đổi Gmail,
 * đồng thời đặt lại bộ đếm lượt free cho Gmail mới khi bấm Tiếp tục.
 */
export async function switchFireflyAccount(projectId: string): Promise<boolean> {
  closeFireflyTabs()
  await closeSessionsForService('firefly')
  const accounts = listAccounts().filter((account) => account.service === 'firefly')
  if (accounts.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có tài khoản Adobe Firefly',
      fixHint: 'Vào mục Tài khoản để thêm tài khoản Firefly rồi thử lại.'
    })
  }
  void projectId
  const session = await openAccountSession(accounts[0]!.id, { hidden: false })
  switchTab = await openTab(session, getAllSettings().fireflyUrl || 'https://firefly.adobe.com')
  return true
}

/** Sau khi đổi Gmail xong: đặt lại lượt free và chạy tiếp đúng các cảnh còn thiếu. */
export async function resumeFirefly(projectId: string): Promise<FireflyRunAllResult> {
  freeUsed = 0
  freeDay = new Date().toDateString()
  if (switchTab) {
    closeTab(switchTab)
    switchTab = null
  }
  return runFireflyAll(projectId)
}

/** Làm lại một cảnh: xoá kết quả cũ để chạy lại từ ảnh nguồn. */
export function resetFireflyScene(sceneId: string): Scene | null {
  const page = fireflyTabs.get(sceneId)
  if (page) {
    closeTab(page)
    fireflyTabs.delete(sceneId)
  }
  return resetSceneLogo(sceneId)
}
