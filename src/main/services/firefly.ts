import fs from 'node:fs'
import path from 'node:path'
import type { FireflyProgress, FireflyRunAllResult, FireflyRunInput, FlowStatus, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import { projectScenes, chosenSceneImage, saveSceneLogo, resetSceneLogo } from './scenes'
import { openServiceTab, closeTab, navigate, evaluate, waitFor, uploadFiles, fetchImage, saveDataUrl, delay, type BrowserPage } from './browserPage'
import { emitToWindows } from './events'
import { mediaUrlFor } from '../protocol'
import { logger } from './logger'

/** Các tab Firefly đang mở, mỗi cảnh một tab để chạy song song nhẹ nhàng. */
const fireflyTabs = new Map<string, BrowserPage>()

function emitProgress(progress: FireflyProgress): void {
  emitToWindows(IPC.fireflyEvent, progress)
}

function report(
  projectId: string,
  sceneId: string,
  status: FlowStatus,
  message: string,
  percent: number | null,
  imageUrl: string | null
): void {
  emitProgress({ projectId, sceneId, status, message, percent, imageUrl })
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

async function ensureFileInput(page: BrowserPage): Promise<void> {
  const state = await pageState(page)
  if (state.hasFileInput) return
  await clickText(page, ['tải ảnh lên', 'tai anh len', 'upload', 'tải lên', 'tai len', 'chọn ảnh', 'chon anh'])
  await clickText(page, ['tạo mới', 'tao moi', 'new', 'generative fill', 'điền', 'dien', 'sửa ảnh', 'sua anh'])
  await delay(1500)
  const after = await pageState(page)
  if (!after.hasFileInput) {
    throw pageError('Chưa thấy ô nhận ảnh của Firefly')
  }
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

  for (let row = 0; row < rows; row += 1) {
    const y = Math.min(bottom, top + row * step + step / 2)
    for (let col = 0; col < cols; col += 1) {
      const x = Math.min(right, left + col * step + step / 2)
      await page.cdp.send(
        'Input.dispatchMouseEvent',
        { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 },
        page.sessionId
      )
      await page.cdp.send(
        'Input.dispatchMouseEvent',
        { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 },
        page.sessionId
      )
    }
  }
  await delay(800)
}

async function clickGenerate(page: BrowserPage): Promise<void> {
  const clicked = await clickText(page, [
    'tạo',
    'tao',
    'generate',
    'điền',
    'dien',
    'sinh ảnh',
    'sinh anh',
    'áp dụng',
    'ap dung'
  ])
  if (!clicked) throw pageError('Không bấm được nút tạo ảnh của Firefly')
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

async function waitForResult(page: BrowserPage, baseline: number): Promise<ResultImage> {
  const deadline = Date.now() + 300_000
  while (Date.now() < deadline) {
    const images = await listResultImages(page, baseline).catch(() => [] as ResultImage[])
    if (images.length > 0) {
      await delay(1500)
      const latest = await listResultImages(page, baseline).catch(() => images)
      return latest[latest.length - 1] ?? images[images.length - 1]!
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
  report(projectId, sceneId, 'dang_chay', `Đang mở Firefly cho cảnh ${scene.idx}...`, 5, null)

  let page: BrowserPage | null = fireflyTabs.get(sceneId) ?? null
  try {
    if (!page || page.closed) {
      const opened = await openServiceTab('firefly', settings.fireflyUrl || 'https://firefly.adobe.com')
      page = opened.page
      fireflyTabs.set(sceneId, page)
    }
    const state = await pageState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Adobe trong phiên Chrome này',
        fixHint: 'Vào Tài khoản, thêm tài khoản Adobe Firefly và đăng nhập, rồi thử lại.'
      })
    }
    await navigate(page, settings.fireflyUrl || 'https://firefly.adobe.com')
    await delay(2500)
    await ensureFileInput(page)

    report(projectId, sceneId, 'dang_chay', `Đang tải ảnh cảnh ${scene.idx} lên Firefly...`, 20, null)
    await uploadFiles(page, [source])
    await waitForEditor(page)

    report(projectId, sceneId, 'dang_chay', `Đang quét vùng logo cảnh ${scene.idx}...`, 45, null)
    const box = await editorBox(page)
    const baseline = (await listResultImages(page, 0).catch(() => [])).length
    await paintLogoRegion(page, box)

    report(projectId, sceneId, 'dang_chay', `Firefly đang xoá logo cảnh ${scene.idx}...`, 65, null)
    await clickGenerate(page)
    const result = await waitForResult(page, baseline)

    const image = await fetchImage(page, result.src)
    if (!image) throw pageError('Không tải được ảnh kết quả từ Firefly')
    const targetDir = path.join(project.projectDir, '04_anh', '_tamanhxoalogo')
    fs.mkdirSync(targetDir, { recursive: true })
    const target = path.join(targetDir, `canh_${scene.idx}.png`)
    const saved = saveDataUrl(image.dataUrl, target)

    const updated = saveSceneLogo(sceneId, 'xong', saved, `Đã xoá logo vùng ${logoRegionLabel(settings)}.`)
    report(projectId, sceneId, 'xong', `Đã xoá logo cảnh ${scene.idx}.`, 100, mediaUrlFor(saved))
    logger.info('firefly', 'Đã xoá logo bằng Firefly', { projectId, sceneId, saved })
    closeTab(page)
    fireflyTabs.delete(sceneId)
    if (!updated) throw pageError('Không lưu được ảnh đã xoá logo')
    return { ...updated, logoImageUrl: mediaUrlFor(saved) }
  } catch (error) {
    if (page) {
      closeTab(page)
      fireflyTabs.delete(sceneId)
    }
    const message = error instanceof FoodToolError ? error.appError.messageVi : `Không xoá được logo cảnh ${scene.idx}`
    saveSceneLogo(sceneId, 'loi', scene.logoImagePath, message)
    report(projectId, sceneId, 'loi', message, null, null)
    throw error
  }
}

/** Chạy xoá logo cho một cảnh. */
export async function runFireflyScene(input: FireflyRunInput): Promise<Scene> {
  return runScene(input.projectId, input.sceneId)
}

/** Chạy xoá logo cho mọi cảnh còn thiếu ảnh. */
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
  let done = 0
  const errors: string[] = []
  for (const scene of todo) {
    try {
      await runScene(projectId, scene.id)
      done += 1
    } catch (error) {
      errors.push(error instanceof FoodToolError ? error.appError.messageVi : `Cảnh ${scene.idx}: lỗi không rõ`)
    }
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
