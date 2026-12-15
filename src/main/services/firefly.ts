import fs from 'node:fs'
import path from 'node:path'
import type { FireflyProgress, FireflyRunAllResult, FireflyRunInput, FlowStatus, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import { projectScenes, chosenSceneImage, saveSceneLogo, resetSceneLogo, chooseSceneLogo } from './scenes'
import {
  openTab,
  closeTab,
  navigate,
  evaluate,
  waitFor,
  fetchImage,
  saveDataUrl,
  setDownloadDir,
  listFilesSafe,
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
      ${HELPERS}
      const body = pageText()
      const href = location.href
      const loginPage = /adobe\\.com\\/(login|signin|\\u0111\\u0103ng-nh\\u1eadp)/i.test(href) ||
        (!fileInput() && /(\\u0111\\u0103ng nh\\u1eadp|sign in|log in|login)/i.test(body.slice(0, 1500)))
      return {
        href,
        body: body.slice(0, 3000),
        loginPage,
        hasFileInput: Boolean(fileInput()),
        hasCanvas: Boolean(deepOne((el) => el.tagName === 'CANVAS' && seen(el)))
      }
    })()`
  )
}

/**
 * Helper chạy trong trang Firefly. Toàn bộ giao diện Firefly nằm trong shadow DOM
 * (document.body.innerText trống, querySelector không tới được) nên phải pierce
 * mọi shadow root. DOM có 2 cây trùng nhau nên luôn chọn bản đang hiển thị (seen).
 */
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
const deepAll = (pred) => {
  const out = [];
  const walk = (root, depth) => {
    if (!root || depth > 34) return;
    for (const el of root.querySelectorAll('*')) {
      if (pred(el)) out.push(el);
      if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
    }
  };
  walk(document, 0);
  return out;
};
const deepOne = (pred) => { const a = deepAll(pred); return a[a.length - 1] || null; };
// DOM Firefly có 2 cây trùng nhau: luôn ưu tiên bản đang hiển thị thay vì bản cuối trong DOM.
const byId = (id) => {
  const a = deepAll((el) => el.id === id);
  const vis = a.filter(seen);
  return vis[vis.length - 1] || a[a.length - 1] || null;
};
const labelOf = (el) => norm(
  (el.innerText || '') + ' ' +
  (el.getAttribute('aria-label') || '') + ' ' +
  (el.getAttribute('title') || '') + ' ' +
  (el.getAttribute('data-testid') || '')
);
const pageText = () => deepAll((el) => el.children.length === 0)
  .map((el) => (el.textContent || ''))
  .join(' ')
  .replace(/\\s+/g, ' ')
  .slice(0, 8000);
const fileInput = () => deepOne((el) => el.tagName === 'INPUT' && el.type === 'file');
const isButtonLike = (el) => ['BUTTON', 'SP-BUTTON', 'SP-ACTION-BUTTON', 'SP-ACTION-MENU', 'SP-MENU-ITEM', 'A'].includes(el.tagName) || el.getAttribute('role') === 'button';
const clickText = (patterns) => {
  const nodes = deepAll((el) => isButtonLike(el) && seen(el));
  for (const el of nodes) {
    const text = labelOf(el);
    if (patterns.some((p) => text.includes(norm(p)))) { el.click(); return true; }
  }
  return false;
};
const dismissDialogs = () => {
  // Hộp thoại "Không đủ dung lượng lưu trữ" của Firefly: bấm "Tiếp tục" để làm tiếp.
  if (!/dung lượng lưu trữ|khong du dung luong/i.test(norm(pageText()))) return false;
  return clickText(['Tiếp tục']);
};
`

async function clickText(page: BrowserPage, patterns: string[]): Promise<boolean> {
  return evaluate<boolean>(page, `(() => { ${HELPERS}; return clickText(${JSON.stringify(patterns)}); })()`).catch(
    () => false
  )
}

/** Đọc số lượt Firefly free còn lại hôm nay trên trang ("Hôm nay còn 0 lượt tạo"). */
async function readFreeRemaining(page: BrowserPage): Promise<number | null> {
  return evaluate<number | null>(
    page,
    `(() => {
      ${HELPERS}
      const text = pageText();
      const m = text.match(/còn\\s*(\\d+)\\s*lượt/i) || text.match(/(\\d+)\\s*lượt tạo/i);
      return m ? Number(m[1]) : null;
    })()`
  ).catch(() => null)
}

/** Đóng hộp thoại dung lượng lưu trữ của Firefly nếu đang hiện. */
async function dismissFireflyDialogs(page: BrowserPage): Promise<boolean> {
  return evaluate<boolean>(page, `(() => { ${HELPERS}; return dismissDialogs(); })()`).catch(() => false)
}

async function waitForEditor(page: BrowserPage): Promise<void> {
  try {
    await waitFor<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const canvas = deepOne((el) => el.tagName === 'CANVAS' && seen(el) && el.width > 300 && el.height > 300);
        const removeBtn = byId('remove-button');
        return Boolean((canvas && removeBtn && seen(removeBtn)) || (removeBtn && seen(removeBtn)));
      })()`,
      { timeoutMs: 90_000, description: 'khung sửa ảnh của Firefly' }
    )
  } catch (error) {
    const dump = await evaluate<string>(
      page,
      `(() => {
        ${HELPERS}
        const canvases = deepAll((el) => el.tagName === 'CANVAS').map((c) => {
          const r = c.getBoundingClientRect();
          return (c.className || 'none') + ' ' + c.width + 'x' + c.height + '@' + Math.round(r.width) + 'x' + Math.round(r.height) + ' vis=' + seen(c);
        });
        const removes = deepAll((el) => el.id === 'remove-button').map((el) => 'vis=' + seen(el));
        const texts = [...new Set(deepAll((el) => el.children.length === 0 && seen(el)).map((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean))].slice(0, 25);
        return JSON.stringify({ href: location.href, canvases, removes, texts });
      })()`
    ).catch(() => 'no-dump')
    logger.warn('firefly', 'Chờ khung sửa ảnh quá lâu', { dump })
    throw error
  }
  await delay(400)
}

interface EditorBox {
  x: number
  y: number
  width: number
  height: number
  /** Kích thước ảnh thật (px) để đổi cỡ cọ màn hình theo tỉ lệ zoom. */
  cw?: number
  ch?: number
}

async function editorBox(page: BrowserPage): Promise<EditorBox> {
  const box = await evaluate<EditorBox | null>(
    page,
    `(() => {
      ${HELPERS}
      // Khung ảnh đúng là lớp cọ #brush-interaction-layer / canvas.mask-canvas (ảnh dọc 9:16).
      // Trang còn có canvas ngang trang trí lớn hơn nên không được chọn theo diện tích thuần.
      const layer = deepOne((el) => el.id === 'brush-interaction-layer' && seen(el));
      const mask = deepOne((el) => el.tagName === 'CANVAS' && (el.className || '').includes('mask') && seen(el));
      if (layer || mask) {
        const host = layer || mask;
        const rect = host.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, cw: mask ? mask.width : 0, ch: mask ? mask.height : 0 };
      }
      const candidates = [];
      for (const canvas of deepAll((el) => el.tagName === 'CANVAS' && seen(el))) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 120 && rect.height > 120 && rect.height >= rect.width) candidates.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height, cw: canvas.width, ch: canvas.height });
      }
      for (const img of deepAll((el) => el.tagName === 'IMG' && seen(el))) {
        const rect = img.getBoundingClientRect();
        if (rect.width > 150 && rect.height > 150 && img.naturalWidth > 300 && rect.height >= rect.width) candidates.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height, cw: img.naturalWidth, ch: img.naturalHeight });
      }
      candidates.sort((a, b) => b.width * b.height - a.width * a.height);
      return candidates[0] || null;
    })()`
  )
  if (!box) throw pageError('Chưa thấy khung ảnh để xoá logo')
  return box
}

/** Đưa zoom editor về vừa màn hình (không phóng to): Firefly có thể lưu mức zoom cũ khiến khung chiếu phóng một vùng nhỏ. */
async function fitEditorZoom(page: BrowserPage): Promise<void> {
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const menus = deepAll((el) => el.tagName === 'SP-ACTION-MENU' && seen(el) && /^\\d+%/.test((el.innerText || '').trim()));
      const menu = menus[menus.length - 1];
      if (menu) menu.click();
      return Boolean(menu);
    })()`
  ).catch(() => false)
  await delay(900)
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const items = deepAll((el) => el.tagName === 'SP-MENU-ITEM' && seen(el));
      const fit = items.find((el) => /vừa màn hình/i.test(el.innerText || ''));
      if (fit) { fit.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
  await delay(900)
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
async function paintLogoRegion(
  page: BrowserPage,
  box: EditorBox
): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const settings = getAllSettings()
  const region = logoRegion(settings)
  const left = box.x + region.x * box.width
  const top = box.y + region.y * box.height
  const right = left + region.w * box.width
  const bottom = top + region.h * box.height
  const brush = Math.max(6, Math.min(80, settings.fireflyBrush))
  // Cỡ cọ Firefly tính theo piksel ảnh thật; trên màn hình phải co theo tỉ lệ zoom hiện tại.
  const scale = box.cw && box.cw > 0 ? box.width / box.cw : 1
  const screenBrush = Math.max(1.5, brush * scale)
  const step = Math.max(2, screenBrush * 0.55)
  void step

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

  // Chẩn đoán lớp thật nằm dưới tâm vùng logo để chắc chắn tọa độ chấm đúng canvas cọ.
  const hitInfo = await evaluate<string>(
    page,
    `(() => {
      ${HELPERS}
      const cx = ${JSON.stringify(Math.round((left + right) / 2))}, cy = ${JSON.stringify(Math.round((top + bottom) / 2))};
      const chain = [];
      let root = document;
      for (let i = 0; i < 16; i++) {
        const el = root.elementFromPoint ? root.elementFromPoint(cx, cy) : null;
        if (!el) break;
        chain.push(el.tagName.toLowerCase() + '#' + (el.id || '') + '.' + String(el.className || '').slice(0, 30) + ' pe=' + getComputedStyle(el).pointerEvents);
        if (el.shadowRoot) root = el.shadowRoot; else break;
      }
      const layer = deepOne((el) => el.id === 'brush-interaction-layer');
      const lr = layer ? layer.getBoundingClientRect() : null;
      const mask = deepOne((el) => el.tagName === 'CANVAS' && (el.className || '').includes('mask'));
      const mr = mask ? mask.getBoundingClientRect() : null;
      return JSON.stringify({
        chain,
        layer: lr ? Math.round(lr.x) + ',' + Math.round(lr.y) + ' ' + Math.round(lr.width) + 'x' + Math.round(lr.height) + ' pe=' + getComputedStyle(layer).pointerEvents : 'missing',
        mask: mr ? Math.round(mr.x) + ',' + Math.round(mr.y) + ' ' + Math.round(mr.width) + 'x' + Math.round(mr.height) + ' backing=' + mask.width + 'x' + mask.height : 'missing'
      });
    })()`
  ).catch(() => 'no-hit-info')
  logger.info('firefly', 'Điểm chạm vùng logo', { hitInfo, box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height), cw: box.cw } })

  // Hover vào vùng chấm trước để Firefly khởi tạo con trỏ cọ.
  await mouse('mouseMoved', left, top, 0)
  await delay(200)

  // Chấm đúng 1 chấm cọ vào tâm tọa độ logo đã cài trong tool, không rê cọ qua lại.
  void screenBrush
  const centerX = (left + right) / 2
  const centerY = (top + bottom) / 2
  await mouse('mouseMoved', centerX, centerY, 0)
  await mouse('mousePressed', centerX, centerY, 1)
  await delay(60)
  await mouse('mouseReleased', centerX, centerY, 0)
  await delay(400)

  // Kiểm chứng Firefly đã nhận nét chấm trên mask canvas; nếu chưa, bắn PointerEvent
  // trực tiếp vào lớp tương tác cọ (#brush-interaction-layer trong shadow DOM).
  const painted = await evaluate<number>(
    page,
    `(() => {
      ${HELPERS}
      const c = deepOne((el) => el.tagName === 'CANVAS' && (el.className || '').includes('mask'));
      if (!c) return -2;
      try {
        const ctx = c.getContext('2d');
        if (!ctx) return -3;
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 10) n += 1;
        return n;
      } catch { return -3; }
    })()`
  ).catch(() => -1)
  logger.info('firefly', 'Kết quả chấm vùng logo (số pixel mask)', { painted, step })
  if (painted <= 0) {
    await evaluate<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const layer = deepOne((el) => el.id === 'brush-interaction-layer');
        if (!layer) return false;
        const fire = (type, x, y, buttons) => {
          const opts = { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons, pointerId: 7, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: buttons ? 0.5 : 0 };
          layer.dispatchEvent(new PointerEvent(type, opts));
        };
        const L = ${JSON.stringify(Math.round(left))}, T = ${JSON.stringify(Math.round(top))}, R = ${JSON.stringify(Math.round(right))}, B = ${JSON.stringify(Math.round(bottom))};
        const st = Math.max(2, ${JSON.stringify(Math.round(step))});
        const cx = (L + R) / 2, cy = (T + B) / 2;
        fire('pointerover', cx, cy, 0);
        fire('pointerdown', cx, cy, 1);
        fire('pointerup', cx, cy, 0);
        return true;
      })()`
    ).catch(() => false)
    await delay(400)
  }
  return { left, top, right, bottom }
}

/** Cắt ảnh theo tỉ lệ 9:16: Cắt và mở rộng → Thêm → 9:16 → Cắt. */
async function applyCrop916(page: BrowserPage): Promise<void> {
  const toolClicked = await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const btn = byId('expand-button');
      if (btn && seen(btn)) { btn.click(); return true; }
      return clickText(['Cắt và mở rộng']);
    })()`
  ).catch(() => false)
  if (!toolClicked) return
  await delay(700)

  // sp-picker "Thêm" chứa các tỉ lệ phụ (9:16 nằm trong menu của picker, không lộ ra DOM thường).
  // Đặt thẳng value='9:16' lên picker rồi phát sự kiện change là cách Adobe nhận tỉ lệ.
  const ratioSet = await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const pickers = deepAll((el) => el.tagName === 'SP-PICKER' && (el.getAttribute('aria-label') || '') === 'Thêm' && seen(el));
      const picker = pickers[pickers.length - 1];
      if (!picker) return false;
      if (picker.open) picker.click();
      picker.value = '9:16';
      picker.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      return picker.value === '9:16';
    })()`
  ).catch(() => false)
  await delay(400)
  if (!ratioSet) return

  // Bấm Cắt để áp dụng (sp-button ở thanh dưới, tránh nhầm nút công cụ "Cắt và mở rộng").
  const applied = await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const byExact = deepAll((el) => isButtonLike(el) && seen(el) && (el.innerText || '').trim() === 'Cắt');
      const bottom = byExact.filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.5);
      const btn = bottom[bottom.length - 1] || byExact[byExact.length - 1];
      if (btn) { btn.click(); return true; }
      const gen = byId('generative-expand-generate-button');
      if (gen && seen(gen)) { gen.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
  await delay(600)

  // Nếu Firefly hỏi xác nhận cắt thì xác nhận luôn.
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const ok = deepAll((el) => isButtonLike(el) && seen(el) && (el.innerText || '').trim() === 'Xác nhận cắt');
      const btn = ok[ok.length - 1];
      if (btn) { btn.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
  void applied
  await delay(600)
  await dismissFireflyDialogs(page)

  // Đóng panel cắt nếu còn mở (bấm lại nút công cụ) để panel Chấm sửa không bị che.
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const pickers = deepAll((el) => el.tagName === 'SP-PICKER' && (el.getAttribute('aria-label') || '') === 'Thêm' && seen(el));
      if (pickers.length === 0) return false;
      const btn = byId('expand-button');
      if (btn && seen(btn)) { btn.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
  await delay(250)
}

/** Mở công cụ "Chấm sửa và xóa" và kiểm chứng panel cọ đã hiện; thử lại tối đa 6 lần. */
async function openRemoveTool(page: BrowserPage): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    // Khung hết lượt miễn phí / trang chọn gói đang che giao diện: dừng ngay, báo đổi Gmail ở cảnh này.
    if (await hasQuotaWall(page).catch(() => false)) {
      throw new FoodToolError('FIREFLY_QUOTA', {
        messageVi: 'Gmail hiện tại đã hết lượt Firefly free hôm nay (0 lượt còn lại). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".',
        fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục" để chạy tiếp đúng cảnh này.'
      })
    }
    if (attempt > 0) {
      // Đóng panel thừa (cắt/mô tả) đang che nút công cụ rồi mới bấm lại.
      await page.cdp
        .send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, page.sessionId)
        .catch(() => undefined)
      await page.cdp
        .send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, page.sessionId)
        .catch(() => undefined)
      await delay(400)
    }
    await evaluate<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const btn = byId('remove-button');
        if (btn && seen(btn)) { btn.click(); return true; }
        return clickText(['Chấm sửa và xóa']);
      })()`
    ).catch(() => false)
    await delay(800)
    const opened = await evaluate<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const trig = byId('gen-remove-brush-settings-trigger');
        return Boolean(trig && seen(trig));
      })()`
    ).catch(() => false)
    if (opened) return
    await dismissFireflyDialogs(page)
  }
  throw pageError('Không mở được công cụ Chấm sửa và xóa trên Firefly')
}

/** Đặt cỡ cọ trên Firefly đúng theo thông số trong tool (vd tool để 20px thì Firefly chọn 20px). */
async function setBrushSize(page: BrowserPage, px: number): Promise<void> {
  const target = Math.max(5, Math.min(128, Math.round(px)))
  // Mở popover cài đặt cọ bằng nút trigger đang hiển thị số px hiện tại.
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const trig = byId('gen-remove-brush-settings-trigger');
      if (trig && seen(trig)) { trig.click(); return true; }
      return clickText(['Cài đặt cọ vẽ']);
    })()`
  ).catch(() => false)
  await delay(400)

  const applyOnce = async (): Promise<void> => {
    await evaluate<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const target = ${target};
        // Đường chuẩn: firefly-slider[label="Kích thước cọ"] -> sp-slider -> input[type=range] (đều trong shadow DOM).
        let range = null;
        const sliders = deepAll((el) => el.tagName.toLowerCase() === 'firefly-slider' && el.getAttribute('label') === 'Kích thước cọ');
        for (const s of sliders) {
          const host = s.shadowRoot ? s.shadowRoot.querySelector('sp-slider') : null;
          const input = host && host.shadowRoot ? host.shadowRoot.querySelector('input[type="range"]') : null;
          if (input) range = input;
        }
        if (!range) {
          const ranges = deepAll((el) => el.tagName === 'INPUT' && el.type === 'range');
          range = ranges[0] || null;
        }
        if (!range) return false;
        const max = Number(range.max) || 128;
        const min = Number(range.min) || 5;
        const value = Math.max(min, Math.min(max, target));
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(range, String(value));
        else range.value = String(value);
        range.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        range.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        return true;
      })()`
    ).catch(() => false)
    await delay(250)
  }

  const readActual = async (): Promise<string> =>
    evaluate<string>(
      page,
      `(() => {
        ${HELPERS}
        const trig = byId('gen-remove-brush-settings-trigger');
        if (!trig) return '';
        const aria = trig.getAttribute('aria-label') || '';
        const m = aria.match(/(\\d+)\\s*px/);
        if (m) return m[1];
        const val = deepOne((el) => (el.className || '').toString().includes('brush-size-value'));
        return val ? (val.textContent || '').trim() : '';
      })()`
    ).catch(() => '')

  await applyOnce()
  let actual = await readActual()
  if (actual && Number(actual) !== target) {
    await applyOnce()
    actual = await readActual()
  }
  if (actual && Number(actual) !== target) {
    throw pageError(`Không đặt được cỡ cọ ${target}px trên Firefly (đang là ${actual}px)`)
  }
  // Đóng popover cọ bằng cách bấm lại trigger.
  await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const trig = byId('gen-remove-brush-settings-trigger');
      if (trig && seen(trig)) { trig.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
  await delay(150)
}

/** Bấm nút tạo sinh để Firefly xoá vùng đã chấm (nút hiện trong gen-remove-actions sau khi chấm). */
async function clickEraseGenerate(page: BrowserPage): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const clicked = await evaluate<boolean>(
      page,
      `(() => {
        ${HELPERS}
        const skipIds = ['remove-button', 'remove_background-button', 'remove-background-button', 'upscale-button', 'expand-button'];
        const match = (el) => {
          if (!isButtonLike(el) || !seen(el) || skipIds.includes(el.id)) return false;
          if (el.disabled || el.hasAttribute('disabled')) return false;
          const t = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-testid') || '') + ' ' + (el.id || '')).replace(/\\s+/g, ' ').trim();
          return /xóa tạo sinh|tạo sinh|sinh ảnh|generate|gen-remove.*(run|apply|submit|action)|erase/i.test(t) || t === 'Xóa';
        };
        // Ưu tiên nút trong cụm hành động gen-remove (chỉ xuất hiện khi đã có vùng chọn).
        const host = deepOne((el) => el.tagName.toLowerCase() === 'firefly-image-editor-gen-remove-actions');
        if (host && host.shadowRoot) {
          const inside = Array.from(host.shadowRoot.querySelectorAll('*')).filter(match);
          // Nút có thể lồng thêm một lớp shadow nữa.
          if (inside.length === 0) {
            const walk = (root, d, acc) => { if (!root || d > 6) return; for (const el of root.querySelectorAll('*')) { if (match(el)) acc.push(el); if (el.shadowRoot) walk(el.shadowRoot, d + 1, acc); } };
            walk(host.shadowRoot, 0, inside);
          }
          const btn = inside[inside.length - 1];
          if (btn) { btn.click(); return true; }
          // Cụm actions chỉ xuất hiện khi đã có vùng chọn: nút bấm được nhìn thấy trong đó
          // chính là nút tạo sinh dù nhãn chữ khác dự đoán.
          const anyBtn = Array.from(host.shadowRoot.querySelectorAll('*')).filter((el) => isButtonLike(el) && seen(el) && !el.disabled && !el.hasAttribute('disabled'));
          const last = anyBtn[anyBtn.length - 1];
          if (last) { last.click(); return true; }
        }
        const all = deepAll(match).filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.5);
        const btn = all[all.length - 1];
        if (btn) { btn.click(); return true; }
        return false;
      })()`
    ).catch(() => false)
    if (clicked) {
      await delay(1000)
      return
    }
    await delay(600)
  }
  const dump = await evaluate<string>(
    page,
    `(() => {
      ${HELPERS}
      const less = deepOne((el) => el.getAttribute('data-testid') === 'gen-remove-select-less-button');
      const host = deepOne((el) => el.tagName.toLowerCase() === 'firefly-image-editor-gen-remove-actions');
      const hostInfo = host ? (() => {
        const r = host.getBoundingClientRect();
        const nodes = [];
        const walk = (root, d) => { if (!root || d > 8) return; for (const el of root.querySelectorAll('*')) { const t = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-testid') || '')).replace(/\\s+/g, ' ').trim(); if (t) nodes.push(el.tagName.toLowerCase() + '#' + (el.id || '') + ' "' + t.slice(0, 60) + '"'); if (el.shadowRoot) walk(el.shadowRoot, d + 1); } };
        walk(host.shadowRoot || host, 0);
        return Math.round(r.width) + 'x' + Math.round(r.height) + ' :: ' + [...new Set(nodes)].slice(0, 15).join(' | ');
      })() : 'no-host';
      const bottomBtns = deepAll((el) => isButtonLike(el) && seen(el) && el.getBoundingClientRect().top > window.innerHeight * 0.6)
        .map((el) => el.tagName.toLowerCase() + '#' + (el.id || '') + ' "' + ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim().slice(0, 40) + '" dis=' + (el.disabled || el.hasAttribute('disabled')));
      return JSON.stringify({ lessDisabled: less ? Boolean(less.disabled || less.hasAttribute('disabled')) : 'missing', hostInfo, bottomBtns: [...new Set(bottomBtns)].slice(0, 20) });
    })()`
  ).catch(() => 'no-dump')
  logger.warn('firefly', 'Không thấy nút tạo sinh sau khi chấm', { dump })
  throw pageError('Không thấy nút tạo sinh xóa logo trên Firefly sau khi chấm vùng')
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
      ${HELPERS}
      const images = deepAll((el) => el.tagName === 'IMG' && el.naturalWidth >= 300 && el.naturalHeight >= 300)
        .map((img) => ({ src: img.currentSrc || img.src || '', width: img.naturalWidth, height: img.naturalHeight }))
        .filter((img) => img.src.startsWith('blob:') || img.src.startsWith('data:') || img.src.startsWith('http'));
      return images.slice(${baseline});
    })()`
  )
}

/** Đọc kích thước ảnh từ header PNG/JPEG/WebP để kiểm chứng ảnh tải về đúng định dạng dọc 9:16. */
function readImageSize(file: string): { width: number; height: number } | null {
  try {
    const buf = fs.readFileSync(file)
    if (buf.length > 24 && buf.toString('ascii', 1, 4) === 'PNG') {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
    }
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) break
        const marker = buf[i + 1]!
        const len = buf.readUInt16BE(i + 2)
        if ((marker >= 0xc0 && marker <= 0xcf) || marker === 0xc2) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) }
        }
        i += 2 + len
      }
    }
    if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const kind = buf.toString('ascii', 12, 16)
      if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) }
      if (kind === 'VP8 ' && buf.length > 30) {
        return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff }
      }
    }
  } catch {
    return null
  }
  return null
}

/** Firefly đã hiện dòng hết lượt miễn phí hằng ngày hoặc trang chọn gói Firefly chưa. */
async function hasQuotaWall(page: BrowserPage): Promise<boolean> {
  return evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const nt = norm(pageText());
      return (
        nt.includes('da dung het luot tao mien phi') ||
        nt.includes('quay lai vao ngay mai') ||
        nt.includes('choose the firefly plan') ||
        (nt.includes('firefly standard') && nt.includes('firefly pro'))
      );
    })()`
  ).catch(() => false)
}

/**
 * Chờ một file tải xuống mới hoặc file trùng tên bị ghi đè (Firefly hay tải trùng tên
 * Firefly_multi-edit.png/.webp) nên so theo thời gian sửa, không chỉ theo tên.
 */
async function waitForChangedFile(
  dir: string,
  before: Map<string, number>,
  timeoutMs: number
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const downloading = (() => {
      try {
        return fs.readdirSync(dir).some((name) => name.endsWith('.crdownload'))
      } catch {
        return false
      }
    })()
    const fresh = listFilesSafe(dir).filter((file) => {
      try {
        const st = fs.statSync(file)
        const prev = before.get(file)
        return st.size > 0 && (!prev || st.mtimeMs > prev + 500)
      } catch {
        return false
      }
    })
    if (fresh.length > 0 && !downloading) {
      fresh.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      return fresh[0] ?? null
    }
    await delay(600)
  }
  return null
}

function snapshotFiles(dir: string): Map<string, number> {
  const map = new Map<string, number>()
  for (const file of listFilesSafe(dir)) {
    try {
      map.set(file, fs.statSync(file).mtimeMs)
    } catch {
      // bỏ qua file vừa bị xóa
    }
  }
  return map
}

interface RegionWatch {
  clip: { x: number; y: number; width: number; height: number }
  print: number
}

/** Chụp vùng logo trên màn hình và băm nội dung để phát hiện ảnh đã thay đổi sau tạo sinh. */
async function regionPrint(
  page: BrowserPage,
  clip: { x: number; y: number; width: number; height: number }
): Promise<number> {
  const shot = await page.cdp
    .send<{ data?: string }>('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } }, page.sessionId, 20_000)
    .catch(() => null)
  const data = shot?.data
  if (!data) return -1
  let sum = data.length % 1000000007
  for (let i = 0; i < data.length; i += 997) sum = (sum + data.charCodeAt(i) * 31) % 1000000007
  return sum
}

async function waitForResult(
  page: BrowserPage,
  baseline: number,
  shouldStop?: () => boolean,
  watch?: RegionWatch
): Promise<ResultImage> {
  const deadline = Date.now() + 300_000
  let lastPrint = -1
  let stableCount = 0
  let quotaPolls = 0
  let unchangedPolls = 0
  let pollCount = 0
  while (Date.now() < deadline) {
    if (shouldStop?.()) {
      throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
    }
    const images = await listResultImages(page, baseline).catch(() => [] as ResultImage[])
    if (images.length > 0) {
      await delay(800)
      const latest = await listResultImages(page, baseline).catch(() => images)
      return latest[latest.length - 1] ?? images[images.length - 1]!
    }
    // Firefly báo hoàn tất quá trình tạo sinh / hết lượt free (đọc chữ xuyên shadow DOM).
    const probe = await evaluate<{ done: boolean; quota: boolean; busy: boolean; paywall: boolean }>(
      page,
      `(() => {
        ${HELPERS}
        const t = pageText();
        const nt = norm(t);
        // Hết lượt free thì Firefly hiện khung về tiền/nâng cấp (dialog), không hiện chữ "hết lượt" rõ ràng.
        const paywall = (() => {
          const dialogs = deepAll((el) => {
            if (!seen(el)) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 220 || r.height < 110) return false;
            const kind = el.tagName + ' ' + (el.className || '') + ' ' + (el.id || '');
            return el.getAttribute('role') === 'dialog' || /dialog|modal|paywall|upsell/i.test(kind);
          });
          return dialogs.some((el) => /(het|nang cap|mua them|tin dung|credit|goi tien|goi cuoc|upgrade|mua ngay|thanh toan|pricing)/.test(norm((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || ''))));
        })() || /(hết lượt tạo|hết tín dụng|đã dùng hết.*lượt|nâng cấp để tiếp tục|mua thêm lượt|out of credits|no credits)/i.test(t);
        // Dấu hiệu hết lượt free trên Firefly: dòng "đã dùng hết lượt tạo miễn phí hằng ngày... quay lại vào ngày mai"
        // hoặc trang chọn gói "Choose the Firefly plan that's right for you".
        const banner =
          /đã dùng hết lượt tạo|hết lượt tạo miễn phí|quay lại vào ngày mai/i.test(t) ||
          nt.includes('da dung het luot tao mien phi') ||
          nt.includes('quay lai vao ngay mai');
        const pricing =
          nt.includes('choose the firefly plan') ||
          (nt.includes('firefly standard') && nt.includes('firefly pro'));
        return {
          done: /(quá trình tạo sinh.*hoàn thành|tạo sinh.*hoàn tất|hoàn thành quá trình tạo sinh|generation complete|generative.*complete)/i.test(t),
          quota: /(hết lượt|không còn lượt|đã hết.*lượt tạo|còn\\s*0\\s*lượt)/i.test(t) || banner || pricing,
          busy: /(đang tạo|đang xử lý|vui lòng chờ|đang sinh|generating|processing)/i.test(t),
          paywall: paywall || banner || pricing
        };
      })()`
    ).catch(() => ({ done: false, quota: false, busy: false, paywall: false }))
    if (probe.done) {
      await delay(2000)
      const latest = await listResultImages(page, 0).catch(() => [] as ResultImage[])
      if (latest.length > 0) return latest[latest.length - 1]!
      // Kết quả có thể chỉ nằm trên canvas (không phải <img>); tải xuống vẫn lấy được ảnh mới.
      return { src: '', width: 0, height: 0 }
    }
    // Hết lượt free: Firefly hiện chữ hết lượt mà không có tiến trình tạo sinh nào chạy.
    // Đếm vài vòng chờ liên tiếp rồi báo hết lượt để người dùng đổi Gmail, không báo xong giả.
    if ((probe.quota || probe.paywall) && !probe.busy && !probe.done) {
      quotaPolls += probe.paywall ? 2 : 1
      if (quotaPolls >= 4) {
        throw new FoodToolError('FIREFLY_QUOTA', {
          messageVi: 'Gmail hiện tại đã hết lượt Firefly free hôm nay (0 lượt còn lại). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".',
          fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục" để chạy tiếp đúng cảnh này.'
        })
      }
    } else {
      quotaPolls = 0
    }
    // Dự phòng: vùng logo trên màn hình đã đổi so với trước tạo sinh và đứng yên trở lại.
    pollCount += 1
    if (watch && watch.print >= 0) {
      const printNow = await regionPrint(page, watch.clip).catch(() => -1)
      if (printNow >= 0 && printNow !== watch.print) {
        unchangedPolls = 0
        if (printNow === lastPrint) {
          stableCount += 1
          if (stableCount >= 2) {
            const latest = await listResultImages(page, 0).catch(() => [] as ResultImage[])
            return latest[latest.length - 1] ?? { src: '', width: 0, height: 0 }
          }
        } else {
          stableCount = 0
          lastPrint = printNow
        }
      } else {
        unchangedPolls += 1
      }
    }
    // Ảnh vùng logo đứng yên lâu mà số lượt free đã về 0: Firefly không tạo nữa vì hết lượt.
    if (watch && unchangedPolls >= 8 && pollCount % 4 === 0 && !probe.busy) {
      const rem = await readFreeRemaining(page).catch(() => null)
      if (rem === 0) {
        throw new FoodToolError('FIREFLY_QUOTA', {
          messageVi: 'Gmail hiện tại đã hết lượt Firefly free hôm nay (0 lượt còn lại). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".',
          fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục" để chạy tiếp đúng cảnh này.'
        })
      }
    }
    await delay(2500)
  }
  const dump = await evaluate<string>(
    page,
    `(() => {
      ${HELPERS}
      const t = pageText();
      const hits = [];
      const re = /tạo sinh|lượt|hoàn thành|đang tạo|thất bại|lỗi/gi;
      let m;
      while ((m = re.exec(t)) && hits.length < 12) hits.push(t.slice(Math.max(0, m.index - 30), m.index + 60));
      return JSON.stringify({ hits });
    })()`
  ).catch(() => 'no-dump')
  logger.warn('firefly', 'Chờ ảnh kết quả quá lâu', { dump, baselinePrint: watch?.print })
  throw pageError('Firefly chưa trả ảnh đã xoá logo')
}

/**
 * Đẩy ảnh lên ô tải của Firefly. Ô input[type=file] nằm sâu trong shadow DOM nên
 * DOM.querySelectorAll của CDP không tới được; lấy objectId qua Runtime.evaluate
 * rồi DOM.describeNode -> DOM.setFileInputFiles bằng backendNodeId.
 */
async function uploadFireflyImage(page: BrowserPage, file: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const found = await page.cdp
      .send<{ result?: { objectId?: string } }>(
        'Runtime.evaluate',
        {
          expression: `(() => {
            ${HELPERS}
            const list = deepAll((el) => el.tagName === 'INPUT' && el.type === 'file');
            return list.find((el) => /png/i.test(el.accept || '')) || list[0] || null;
          })()`,
          returnByValue: false
        },
        page.sessionId,
        15_000
      )
      .catch(() => null)
    const objectId = found?.result?.objectId
    if (objectId) {
      const described = await page.cdp
        .send<{ node?: { backendNodeId?: number } }>('DOM.describeNode', { objectId }, page.sessionId, 15_000)
        .catch(() => null)
      const backendNodeId = described?.node?.backendNodeId
      if (backendNodeId) {
        await page.cdp.send('DOM.setFileInputFiles', { backendNodeId, files: [file] }, page.sessionId, 60_000)
        return
      }
    }
    // Chưa thấy ô nhận ảnh: bấm vào vùng tải ảnh của Firefly để nó hiện ô.
    await clickText(page, ['tải ảnh lên', 'upload', 'chọn ảnh', 'tải lên', 'thêm ảnh'])
    await delay(900)
  }
  throw pageError('Chưa thấy ô nhận ảnh của Firefly để tải ảnh lên')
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
    const castQuota = quotaState(getAllSettings().fireflyDailyLimit || 3)
    const off = target.cdp.on('Page.screencastFrame', (params, incomingSession) => {
      if (incomingSession && incomingSession !== target.sessionId) return
      const frame = params as { data?: string; sessionId?: number }
      // Phải ack mọi frame ngay, kể cả frame bị bỏ qua khi throttle, nếu không Chrome ngừng gửi hình (đứng im).
      if (typeof frame.sessionId === 'number') {
        void target.cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }, target.sessionId).catch(() => undefined)
      }
      if (!frame.data) return
      const now = Date.now()
      if (now - lastSent < 33) return
      lastSent = now
      emitProgress({
        projectId,
        sceneId,
        status: lastProgress.status,
        message: lastProgress.message,
        percent: lastProgress.percent,
        imageUrl: null,
        screenUrl: `data:image/jpeg;base64,${frame.data}`,
        freeUsed: quotaState(castQuota.limit).used,
        freeLimit: castQuota.limit
      })
    })
    await target.cdp
      .send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }, target.sessionId)
      .catch(() => undefined)
    screencastStop.current = () => {
      off()
      void target.cdp.send('Page.stopScreencast', {}, target.sessionId).catch(() => undefined)
    }
  }

  const editorUrl =
    settings.fireflyUrl && settings.fireflyUrl.includes('image-editor')
      ? settings.fireflyUrl
      : 'https://firefly.adobe.com/image-editor'

  try {
    if (!page || page.closed) {
      const session = await openAccountSession(accounts[0]!.id, { hidden: false })
      page = await openTab(session, editorUrl)
      fireflyTabs.set(sceneId, page)
    }
    const state = await pageState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Adobe trong phiên Chrome này',
        fixHint: 'Vào Tài khoản, thêm tài khoản Adobe Firefly và đăng nhập, rồi thử lại.'
      })
    }
    await navigate(page, editorUrl)
    await delay(1200)
    await dismissFireflyDialogs(page)
    // Bắt đầu chiếu sau điều hướng để phiên screencast bám đúng trang Firefly, không bị hụt hình khi chuyển trang.
    await startScreencast(page)

    // Đồng bộ số lượt còn lại hiển thị trên Firefly với bộ đếm trong tool (đọc lại vài lần vì chữ đếm lượt tải chậm).
    let remaining = await readFreeRemaining(page)
    for (let attempt = 0; attempt < 10 && remaining === null; attempt += 1) {
      await delay(1200)
      remaining = await readFreeRemaining(page)
    }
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
    await delay(400)
    await dismissFireflyDialogs(page)

    assertFireflyNotStopped(projectId, sceneId)
    emitSceneProgress('dang_chay', `Đang tải ảnh cảnh ${scene.idx} lên Firefly...`, 22)
    await uploadFireflyImage(page, source)
    await waitForEditor(page)
    await dismissFireflyDialogs(page)
    // Firefly chuyển trang khi nhận ảnh tải lên làm đứt phiên chiếu; khởi động lại chiếu cho khớp màn hình thật.
    screencastStop.current?.()
    await startScreencast(page)
    await fitEditorZoom(page)

    emitSceneProgress('dang_chay', `Đang cắt ảnh cảnh ${scene.idx} theo tỉ lệ 9:16...`, 32)
    await applyCrop916(page)
    await waitForEditor(page).catch(() => undefined)

    emitSceneProgress('dang_chay', `Đang chọn công cụ chấm xoá và cỡ cọ ${settings.fireflyBrush}px...`, 40)
    await openRemoveTool(page)
    await setBrushSize(page, settings.fireflyBrush)

    emitSceneProgress('dang_chay', `Đang chấm vùng logo cảnh ${scene.idx}...`, 52)
    const box = await editorBox(page)
    const baseline = (await listResultImages(page, 0).catch(() => [])).length
    const logoPx = await paintLogoRegion(page, box)

    assertFireflyNotStopped(projectId, sceneId)
    // Chạm lượt free trước khi tạo sinh: đủ 3 ảnh/ngày thì ảnh thứ 4 sẽ hết lượt trên Firefly.
    const remainingNow = await readFreeRemaining(page).catch(() => null)
    const quotaWalled = remainingNow === 0 || (await hasQuotaWall(page).catch(() => false))
    if (quotaWalled) {
      throw new FoodToolError('FIREFLY_QUOTA', {
        messageVi: 'Gmail hiện tại đã hết lượt Firefly free hôm nay (0 lượt còn lại). Hãy bấm "Đổi Gmail" rồi bấm "Tiếp tục".',
        fixHint: 'Bấm "Đổi Gmail", đăng nhập Gmail mới rồi bấm "Tiếp tục" để chạy tiếp đúng cảnh này.'
      })
    }
    emitSceneProgress('dang_chay', `Firefly đang xoá logo cảnh ${scene.idx}...`, 68)
    const watch =
      logoPx.right > logoPx.left && logoPx.bottom > logoPx.top
        ? {
            clip: {
              x: Math.max(0, logoPx.left - 30),
              y: Math.max(0, logoPx.top - 30),
              width: logoPx.right - logoPx.left + 60,
              height: logoPx.bottom - logoPx.top + 60
            },
            print: -1
          }
        : undefined
    if (watch) watch.print = await regionPrint(page, watch.clip).catch(() => -1)
    await clickEraseGenerate(page)
    const result = await waitForResult(page, baseline, () => fireflyStopped(projectId, sceneId), watch)

    emitSceneProgress('dang_chay', `Đang tải ảnh đã xoá logo cảnh ${scene.idx} về...`, 84)
    const targetDir = path.join(project.projectDir, '_anhtamxoalogo')
    fs.mkdirSync(targetDir, { recursive: true })
    await setDownloadDir(page, targetDir)
    const beforeDownloads = snapshotFiles(targetDir)
    // Nút "Tải xuống" trên thanh đầu Firefly (tránh nút mũi tên mở menu tùy chọn tải xuống).
    const clickDownload = async (): Promise<boolean> => {
      const p = page
      if (!p) return false
      const clicked = await evaluate<boolean>(
        p,
        `(() => {
          ${HELPERS}
          const btns = deepAll((el) => isButtonLike(el) && seen(el) && el.id !== 'download-options-trigger');
          const btn = btns.find((el) => /tải xuống/i.test(((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ')));
          if (btn) { btn.click(); return true; }
          return false;
        })()`
      ).catch(() => false)
      await delay(1200)
      // Nếu có menu định dạng sau khi bấm tải xuống, chọn PNG/JPG.
      await evaluate<boolean>(
        p,
        `(() => {
          ${HELPERS}
          const nodes = deepAll((el) => isButtonLike(el) && seen(el));
          const option = nodes.find((el) => /^(png|jpg|jpeg)$/i.test((el.innerText || '').trim()) || /\\.png$/i.test((el.innerText || '').trim()));
          if (option) { option.click(); return true; }
          return false;
        })()`
      ).catch(() => false)
      return clicked
    }
    await clickDownload()
    // Firefly tạo file ở máy chủ rồi mới tải về, có thể mất hơn một phút; chờ đủ lâu và không bấm lại khi đang tải dở.
    let downloaded = await waitForChangedFile(targetDir, beforeDownloads, 90_000)
    if (!downloaded) {
      const stillDownloading = fs.readdirSync(targetDir).some((name) => name.endsWith('.crdownload'))
      if (stillDownloading) {
        logger.info('firefly', 'File đang tải dở, chờ thêm mà không bấm Tải xuống lại', {})
        downloaded = await waitForChangedFile(targetDir, beforeDownloads, 90_000)
      } else {
        logger.warn('firefly', 'Chưa thấy file tải xuống, thử bấm Tải xuống lần hai', {
          files: listFilesSafe(targetDir).map((f) => path.basename(f)),
          resultSrc: result.src ? result.src.slice(0, 60) : ''
        })
        await clickDownload()
        downloaded = await waitForChangedFile(targetDir, beforeDownloads, 90_000)
      }
    }

    let saved: string
    if (downloaded && fs.existsSync(downloaded)) {
      const ext = path.extname(downloaded).toLowerCase() || '.png'
      saved = path.join(targetDir, `canh_${scene.idx}${ext}`)
      if (path.resolve(downloaded) !== path.resolve(saved)) fs.copyFileSync(downloaded, saved)
    } else if (result.src) {
      const image = await fetchImage(page, result.src)
      if (!image) throw pageError('Không tải được ảnh kết quả từ Firefly')
      saved = saveDataUrl(image.dataUrl, path.join(targetDir, `canh_${scene.idx}.png`))
    } else {
      // Kết quả chỉ nằm trên canvas: chỉ xuất canvas ảnh đúng khung lớp cọ (tránh canvas trang trí ngang).
      const dataUrl = await evaluate<string>(
        page,
        `(() => {
          ${HELPERS}
          const layer = deepOne((el) => el.id === 'brush-interaction-layer' && seen(el));
          const lr = layer ? layer.getBoundingClientRect() : null;
          const canvases = deepAll((el) => el.tagName === 'CANVAS' && seen(el) && el.height > el.width && !(el.className || '').includes('mask'));
          const scored = canvases.map((c) => {
            const r = c.getBoundingClientRect();
            let score = 0;
            if (lr) score = Math.abs(r.x - lr.x) + Math.abs(r.y - lr.y) + Math.abs(r.width - lr.width) + Math.abs(r.height - lr.height);
            return { c, score, area: c.width * c.height };
          });
          scored.sort((a, b) => (lr ? a.score - b.score || b.area - a.area : b.area - a.area));
          const c = scored[0]?.c;
          if (!c) return '';
          try { return c.toDataURL('image/png'); } catch (e) { return 'ERR:' + String(e && e.message || e); }
        })()`,
        60_000
      ).catch(() => '')
      if (dataUrl.startsWith('ERR:')) logger.warn('firefly', 'Xuất canvas kết quả lỗi', { error: dataUrl.slice(0, 200) })
      if (!dataUrl || dataUrl.startsWith('ERR:')) {
        const dump = await evaluate<string>(
          page,
          `(() => {
            ${HELPERS}
            const canvases = deepAll((el) => el.tagName === 'CANVAS').map((c) => {
              const r = c.getBoundingClientRect();
              return (c.className || 'none') + ' ' + c.width + 'x' + c.height + '@' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' vis=' + seen(c);
            });
            const menus = deepAll((el) => seen(el) && (el.tagName === 'SP-MENU-ITEM' || el.getAttribute('role') === 'menuitem'))
              .map((el) => (el.innerText || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 40));
            const texts = [...new Set(deepAll((el) => el.children.length === 0 && seen(el)).map((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean))].slice(0, 25);
            return JSON.stringify({ canvases, menus: [...new Set(menus)].slice(0, 15), texts });
          })()`
        ).catch(() => 'no-dump')
        logger.warn('firefly', 'Không lấy được ảnh kết quả, trạng thái trang', { dump })
      }
      if (!dataUrl) throw pageError('Không tải được ảnh kết quả từ Firefly')
      saved = saveDataUrl(dataUrl, path.join(targetDir, `canh_${scene.idx}.png`))
    }

    // Kiểm chứng ảnh tải về đúng ảnh dọc 9:16; nếu là ảnh ngang/trang trí thì coi như chưa tạo sinh được (hay hết lượt).
    const dims = readImageSize(saved)
    const fileSize = fs.existsSync(saved) ? fs.statSync(saved).size : 0
    if (!dims || fileSize < 10_000 || dims.height <= dims.width || dims.height / Math.max(1, dims.width) < 1.4 || dims.height / Math.max(1, dims.width) > 2.2) {
      throw pageError('Ảnh tải về không đúng định dạng ảnh dọc 9:16 đã xoá logo (Firefly có thể đã hết lượt tạo hôm nay)')
    }

    bumpFreeUsed()
    // Đồng bộ lại số lượt còn lại Firefly hiển thị để bộ đếm trong tool khớp thực tế.
    const remainingAfter = await readFreeRemaining(page).catch(() => null)
    if (remainingAfter !== null) {
      const lim = settings.fireflyDailyLimit || 3
      freeUsed = Math.max(0, Math.min(lim, lim - remainingAfter))
      freeDay = new Date().toDateString()
    }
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

/** Người dùng xem ảnh xong và bấm "Chọn" cho cảnh này (Bước 4, bước 6). */
export function chooseFireflyScene(sceneId: string): Scene | null {
  return chooseSceneLogo(sceneId)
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
  const unchosen = scenes.filter((scene) => !scene.logoChosen)
  if (unchosen.length > 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Còn ${unchosen.length} cảnh chưa bấm Chọn ảnh đã xoá logo`,
      fixHint: 'Xem từng ảnh ở khung “Ảnh đã xóa logo”, sạch logo rồi bấm Chọn cho cảnh đó.'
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

/** Sau khi đổi Gmail xong: đặt lại lượt free; có sceneId thì chạy tiếp đúng cảnh đó, không thì chạy các cảnh còn thiếu. */
export async function resumeFirefly(projectId: string, sceneId?: string): Promise<FireflyRunAllResult> {
  freeUsed = 0
  freeDay = new Date().toDateString()
  if (switchTab) {
    closeTab(switchTab)
    switchTab = null
  }
  if (sceneId) {
    try {
      await runScene(projectId, sceneId)
      return { done: 1, failed: 0, errors: [] }
    } catch (error) {
      return {
        done: 0,
        failed: 1,
        errors: [error instanceof FoodToolError ? error.appError.messageVi : 'Không xoá được logo cảnh này']
      }
    }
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
