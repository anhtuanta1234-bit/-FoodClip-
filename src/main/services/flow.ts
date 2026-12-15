import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import type {
  BrowserSessionInfo,
  FlowImage,
  FlowModelCheckResult,
  FlowModelOption,
  FlowProgress,
  FlowRunInput,
  FlowStatus,
  Scene
} from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { FLOW_MODELS } from '@shared/constants'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import {
  projectScenes,
  saveSceneFlow,
  resetSceneFlow,
  chooseSceneFlowImage,
  archiveSceneFlowRun
} from './scenes'
import { listAccounts } from './accounts'
import { closeSessionsForService, openAccountSession } from './chromeSession'
import {
  openTab,
  closeTab,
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
import { emitToWindows } from './events'
import { mediaUrlFor } from '../protocol'
import { logger } from './logger'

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
const findClickable = (patterns) => {
  const nodes = Array.from(document.querySelectorAll('button,[role="button"],a,label,[role="switch"],[role="checkbox"],input[type="checkbox"],[role="radio"],[role="menuitem"],[role="menuitemradio"]'));
  for (const el of nodes) {
    if (!seen(el)) continue;
    const text = labelOf(el);
    if (patterns.some((p) => text.includes(norm(p)))) return el;
  }
  return null;
};
const clickText = (patterns) => {
  const el = findClickable(patterns);
  if (!el) return false;
  el.click();
  return true;
};
const setEditorText = (text) => {
  const nodes = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]'));
  const editor = nodes.filter(seen).pop();
  if (!editor) return false;
  editor.focus();
  if (editor.tagName === 'TEXTAREA') {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    descriptor.set.call(editor, text);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    const range = document.createRange();
    range.selectNodeContents(editor);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand('insertText', false, text);
  }
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};
`

interface FlowState {
  href: string
  body: string
  loginPage: boolean
  notFound: boolean
  ready: boolean
}

interface ResultImage {
  src: string
  width: number
  height: number
  percent: number | null
}

const flowTabs = new Map<string, BrowserPage>()

/** Các cảnh/dự án đang bị người dùng bấm dừng chạy Flow. */
const flowStopScenes = new Set<string>()
const flowStopProjects = new Set<string>()

function flowStopped(projectId: string, sceneId: string): boolean {
  return flowStopScenes.has(sceneId) || flowStopProjects.has(projectId)
}

function assertFlowNotStopped(projectId: string, sceneId: string): void {
  if (flowStopped(projectId, sceneId)) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
  }
}

export function stopFlowScene(sceneId: string): boolean {
  flowStopScenes.add(sceneId)
  const page = flowTabs.get(sceneId)
  if (page) {
    closeTab(page)
    flowTabs.delete(sceneId)
  }
  return true
}

export function stopFlowAll(projectId: string): boolean {
  flowStopProjects.add(projectId)
  const ids = new Set(projectScenes(projectId).map((scene) => scene.id))
  for (const [sceneId, page] of [...flowTabs.entries()]) {
    if (!ids.has(sceneId)) continue
    closeTab(page)
    flowTabs.delete(sceneId)
  }
  return true
}

function emitProgress(progress: FlowProgress): void {
  emitToWindows(IPC.flowEvent, progress)
}

function report(projectId: string, sceneId: string, status: FlowStatus, message: string, images: FlowImage[], percent: number | null): void {
  emitProgress({ projectId, sceneId, status, message, images, percent })
}

async function flowState(page: BrowserPage): Promise<FlowState> {
  return evaluate<FlowState>(
    page,
    `(() => {
      const body = document.body ? document.body.innerText : ''
      const href = location.href
      const loginPage = /accounts\\.google\\.com|\\/signin/i.test(href) ||
        (!document.querySelector('textarea, div[contenteditable="true"]') && /(dang nhap|\\u0111ang nh\\u1eadp|sign in)/i.test(body.slice(0, 1500)))
      const notFound = /(khong tim thay du an|kh\\u00f4ng t\\u00ecm th\\u1ea5y d\\u1ef1 \\u00e1n|project not found)/i.test(body)
      const ready = body.trim().length > 400
      return { href, body: body.slice(0, 4000), loginPage, notFound, ready }
    })()`
  )
}

function pageError(step: string, detail?: string): FoodToolError {
  return new FoodToolError('UNKNOWN', {
    messageVi: `Bước 3: ${step}`,
    fixHint: detail ?? 'Cửa sổ Chrome đang mở. Hãy xem trang Flow, kiểm tra đã đăng nhập rồi bấm thử lại.'
  })
}

/** Đọc thông báo lỗi đang hiện trên trang Flow (hết lượt, nội dung bị chặn, tạo thất bại...). */
async function readFlowError(page: BrowserPage): Promise<string | null> {
  return evaluate<string | null>(
    page,
    `(() => {
      ${HELPERS}
      const re = /(da xay ra loi|đã xảy ra lỗi|khong the tao|không thể tạo|khong the hoan tat|không thể hoàn tất|vui long thu lai|vui lòng thử lại|het luot|hết lượt|het credit|hết credit|quota|bi chan|bị chặn|khong duoc phep|không được phép|noi dung vi pham|nội dung vi phạm|that bai|thất bại|something went wrong|error generating|failed to generate|khong thanh cong|không thành công|hoat dong bat thuong|hoạt động bất thường|tien ich trinh duyet|tiện ích trình duyệt|trung tam tro giup|trung tâm trợ giúp)/i;
      const texts = [];
      for (const el of Array.from(document.querySelectorAll('[role="alert"],[role="dialog"],[role="status"],[aria-live]'))) {
        if (!seen(el)) continue;
        const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
        if (t) texts.push(t);
      }
      const lines = (document.body ? document.body.innerText : '')
        .split(/\\n+/)
        .map((line) => line.replace(/\\s+/g, ' ').trim())
        .filter(Boolean);
      for (const t of texts.concat(lines)) {
        if (t.length < 6 || t.length > 240) continue;
        if (re.test(t) || re.test(norm(t))) return t;
      }
      return null;
    })()`
  ).catch(() => null)
}

function flowErrorCode(text: string): string {
  const value = text.toLowerCase()
  if (/hết lượt|het luot|quota|credit|out of/.test(value)) return 'FLOW_QUOTA'
  return 'UNKNOWN'
}

/** Gom lỗi hiển thị trên trang + lỗi console để báo ngược về tool. */
async function flowFailureDetail(page: BrowserPage, browserErrors: string[]): Promise<string | null> {
  const visible = await readFlowError(page)
  const consoleErrors = browserErrors
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter((item) => item.length > 6)
    .slice(-2)
  const detail = [visible, ...consoleErrors].filter(Boolean).join(' · ')
  return detail || null
}

async function clickText(page: BrowserPage, patterns: string[]): Promise<boolean> {
  return evaluate<boolean>(
    page,
    `(() => { ${HELPERS}; return clickText(${JSON.stringify(patterns)}); })()`
  ).catch(() => false)
}

async function setPageText(page: BrowserPage, text: string): Promise<boolean> {
  return evaluate<boolean>(page, `(() => { ${HELPERS}; return setEditorText(${JSON.stringify(text)}); })()`).catch(
    () => false
  )
}

function collapsePromptText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Đọc lại nội dung ô nhập câu lệnh để đối chiếu prompt đã dán. */
async function readEditorText(page: BrowserPage): Promise<string> {
  return evaluate<string>(page, `(() => {
    ${HELPERS}
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    if (!editor) return '';
    return editor.tagName === 'TEXTAREA' ? editor.value || '' : editor.innerText || '';
  })()`).catch(() => '')
}

/**
 * Dán prompt của cảnh vào Flow và tự kiểm tra lại:
 * đọc nội dung ô lệnh sau khi dán, lệch thì dán lại bằng CDP Input.insertText.
 */
async function pastePromptVerified(page: BrowserPage, prompt: string): Promise<boolean> {
  const expected = collapsePromptText(prompt)
  await setPageText(page, prompt)
  await delay(300)
  if (collapsePromptText(await readEditorText(page)) === expected) return true

  // Dự phòng: chọn hết nội dung rồi chèn chữ bằng CDP (đường nhập liệu thật của trình duyệt).
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    if (!editor) return false;
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  })()`).catch(() => false)
  await page.cdp.send('Input.insertText', { text: prompt }, page.sessionId).catch(() => undefined)
  await delay(500)
  return collapsePromptText(await readEditorText(page)) === expected
}


/** Chờ một điều kiện trên trang thành thật rồi mới đi tiếp (nhanh nhưng không làm ẩu). */
async function waitUntil(page: BrowserPage, expression: string, timeoutMs = 5000, intervalMs = 180): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const ok = await evaluate<boolean>(page, expression).catch(() => false)
    if (ok) return true
    await delay(intervalMs)
  }
  return false
}

/** Bấm đúng tab "Dự án" trên thanh Quy trình nhanh | Dự án | Học viện của trang chủ Flow mới. */
async function clickProjectsTab(page: BrowserPage): Promise<boolean> {
  return evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const wanted = norm('Dự án');
      const pick = (els) => {
        const exact = els.filter((el) => norm((el.innerText || el.getAttribute('aria-label') || '').trim()) === wanted);
        const el = exact[exact.length - 1];
        if (!el) return null;
        return el.closest('button,[role="tab"],a,[role="button"]') || el;
      };
      const hit =
        pick(Array.from(document.querySelectorAll('button,[role="tab"],a,[role="button"]')).filter(seen)) ||
        pick(Array.from(document.querySelectorAll('span,div')).filter(seen));
      if (!hit) return false;
      hit.click();
      return true;
    })()`
  ).catch(() => false)
}

async function ensureProject(page: BrowserPage): Promise<void> {
  const state = await flowState(page)
  if (state.loginPage) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa đăng nhập Google trong phiên Chrome của Flow',
      fixHint: 'Vào Tài khoản, bấm "Mở Chrome thường" để đăng nhập Google rồi thử lại.'
    })
  }
  if (state.notFound) {
    const back = await clickText(page, ['quay lại dự án', 'quay lai du an', 'back to project', 'quay lại'])
    if (back) await delay(1200)
  }
  // Giao diện Flow mới: trang chủ có thanh Quy trình nhanh | Dự án | Học viện.
  // Phải bấm vào "Dự án" trước rồi mới thấy nút Dự án mới; đang trong khung soạn của một dự án thì bỏ qua.
  const inEditor = await evaluate<boolean>(
    page,
    `Boolean(document.querySelector('textarea, div[contenteditable="true"], [role="textbox"]')) && /\\/project\\//.test(location.href)`
  ).catch(() => false)
  if (!inEditor) {
    await clickProjectsTab(page)
    await waitUntil(
      page,
      `Array.from(document.querySelectorAll('button,[role="button"],a')).some((el) => (el.innerText || '').toLowerCase().includes('dự án mới'))`,
      8_000,
      250
    )
  }
  // Mở dự án mới theo yêu cầu flow; chờ ô nhập câu lệnh hiện ra rồi đi tiếp.
  const created = await clickText(page, ['dự án mới', 'du an moi', 'new project', 'tạo dự án', 'create project'])
  if (created) {
    // Chờ vào đúng trang dự án (URL /project/); ô nhập trên trang chủ cũng là textbox nên không dùng điều kiện đó.
    await waitUntil(page, `/\\/project\\//.test(location.href)`, 30_000, 300)
  }
}


function mimeForFile(file: string): string {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  return 'image/png'
}

/** Đếm số ảnh đã gắn vào ô nhập câu lệnh của Flow (ảnh "thành phần" trong thanh nhập). */
async function countPromptAttachments(page: BrowserPage): Promise<number> {
  return evaluate<number>(page, `(() => {
    ${HELPERS}
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    if (!editor) return 0;
    let bar = editor;
    for (let i = 0; i < 8 && bar; i += 1) bar = bar.parentElement;
    if (!bar) return 0;
    return Array.from(bar.querySelectorAll('img')).filter((img) => (img.alt || '').includes('Hình ảnh thành phần')).length;
  })()`).catch(() => 0)
}

interface CanvasTile {
  x: number
  y: number
}

/** Vị trí các ảnh đã tải lên trên canvas của dự án + tâm ô nhập câu lệnh. */
async function canvasTiles(page: BrowserPage): Promise<{ tiles: CanvasTile[]; editor: CanvasTile | null }> {
  return evaluate<{ tiles: CanvasTile[]; editor: CanvasTile | null }>(page, `(() => {
    ${HELPERS}
    const tiles = Array.from(document.querySelectorAll('img'))
      .filter((el) => seen(el) && el.alt === 'Ô hiển thị hình ảnh của người dùng')
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), top: r.top, left: r.left };
      })
      .sort((a, b) => (a.top - b.top) || (a.left - b.left))
      .map(({ x, y }) => ({ x, y }));
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editorEl = editors[editors.length - 1];
    let center = null;
    if (editorEl) {
      const r = editorEl.getBoundingClientRect();
      center = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }
    return { tiles, editor: center };
  })()`).catch(() => ({ tiles: [], editor: null }))
}

/** Mở danh sách thành phần bằng dấu + ở ô nhập câu lệnh, chờ ngắn theo nhịp 250ms. */
async function openAssetPicker(page: BrowserPage): Promise<boolean> {
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    if (document.querySelectorAll('flow-add-menu-asset-item').length > 0) return true;
    const add = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen)
      .find((el) => labelOf(el).includes('them thanh phan'));
    if (add) { add.click(); return true; }
    return false;
  })()`).catch(() => false)
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    const hasItems = await evaluate<boolean>(
      page,
      `document.querySelectorAll('flow-add-menu-asset-item').length > 0`
    ).catch(() => false)
    if (hasItems) return true
    await delay(250)
  }
  return false
}

/** Chọn asset theo đúng tên file trong danh sách thành phần. */
async function selectAssetInPicker(page: BrowserPage, name: string): Promise<boolean> {
  return evaluate<boolean>(page, `(() => {
    const items = Array.from(document.querySelectorAll('flow-add-menu-asset-item'));
    const item = items.find((el) => (el.innerText || '').includes(${JSON.stringify(name)}));
    if (!item) return false;
    const btn = item.querySelector('button,[role="option"]') || item;
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return true;
  })()`).catch(() => false)
}

/** Bấm nút "Thêm vào câu lệnh" ngay khi nút hiện; nếu ảnh tự gắn thì dừng sớm. */
async function clickAddToPrompt(page: BrowserPage, attachIndex: number): Promise<boolean> {
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    if ((await countPromptAttachments(page)) > attachIndex) return true
    const clicked = await evaluate<boolean>(page, `(() => {
      ${HELPERS}
      const btn = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen)
        .find((el) => norm(el.innerText || '').trim() === 'them vao cau lenh');
      if (btn) { btn.click(); return true; }
      return false;
    })()`).catch(() => false)
    if (clicked) return true
    await delay(250)
  }
  return (await countPromptAttachments(page)) > attachIndex
}

/**
 * Tải ảnh của cảnh lên Flow theo đúng thao tác tay nhanh:
 * 1) Kéo-thả file vào ô nhập câu lệnh ĐÚNG MỘT LẦN để Flow tải file thành ảnh trong dự án
 *    (flow.google.com không có input[type=file]; thả lên nhiều phần tử sẽ nhân bản ảnh).
 * 2) Chờ tải lên xong, bấm dấu + ở ô "Bạn muốn tạo những gì?", bấm từng ảnh vừa tải
 *    rồi bấm "Thêm vào câu lệnh" để gắn vào câu lệnh. Không kéo chuột ảnh.
 */
async function uploadViaDrop(page: BrowserPage, files: string[]): Promise<boolean> {
  const uniqueFiles = [...new Set(files.filter((file) => fs.existsSync(file)))]
  const uniqueByName = new Map<string, string>()
  for (const file of uniqueFiles) {
    const name = path.basename(file)
    if (!uniqueByName.has(name)) uniqueByName.set(name, file)
  }
  const ordered = [...uniqueByName.values()]
  const payload = ordered.map((file) => ({
    name: path.basename(file),
    type: mimeForFile(file),
    data: fs.readFileSync(file).toString('base64')
  }))
  if (payload.length === 0) return false

  const dropped = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const dt = new DataTransfer();
    for (const item of ${JSON.stringify(payload)}) {
      const bin = atob(item.data);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
      dt.items.add(new File([arr], item.name, { type: item.type }));
    }
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    if (!editor) return false;
    // Chỉ thả MỘT lần lên chính ô nhập; sự kiện nổi bọt sẽ tới vùng nhận thả của Flow.
    for (const type of ['dragenter', 'dragover', 'drop']) {
      editor.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }
    return true;
  })()`).catch(() => false)
  if (!dropped) return false

  // Chờ Flow tải file lên xong: ảnh hiện thành tile trên canvas của dự án.
  const names = payload.map((item) => item.name)
  const uploadDeadline = Date.now() + 45_000
  let uploaded = false
  while (Date.now() < uploadDeadline) {
    const { tiles } = await canvasTiles(page)
    if (tiles.length >= names.length) {
      uploaded = true
      break
    }
    await delay(350)
  }
  if (!uploaded) return false
  await delay(500)

  // Bấm dấu + rồi bấm từng ảnh vừa tải lên và "Thêm vào câu lệnh" để gắn vào ô lệnh.
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index]!
    let attached = false
    for (let attempt = 0; attempt < 3 && !attached; attempt += 1) {
      if ((await countPromptAttachments(page)) > index) {
        attached = true
        break
      }
      if (!(await openAssetPicker(page))) break
      if (!(await selectAssetInPicker(page, name))) {
        await delay(400)
        continue
      }
      await clickAddToPrompt(page, index)
      const attachDeadline = Date.now() + 6000
      while (Date.now() < attachDeadline) {
        if ((await countPromptAttachments(page)) > index) {
          attached = true
          break
        }
        await delay(300)
      }
    }
    if (!attached) return false
  }
  return (await countPromptAttachments(page)) >= names.length
}

/** Tải ảnh cảnh lên Flow và gắn vào câu lệnh; dự phòng ô file truyền thống. */
async function uploadToFlow(page: BrowserPage, files: string[]): Promise<void> {
  if (await uploadViaDrop(page, files)) return
  // Dự phòng cho giao diện Flow khác: nếu có ô file thật thì dùng đường cũ.
  const hasInput = await evaluate<boolean>(page, `Boolean(document.querySelector('input[type="file"]'))`).catch(() => false)
  if (hasInput) {
    await uploadFiles(page, files)
    return
  }
  throw pageError(
    'Chưa gắn được ảnh của cảnh vào câu lệnh trên Flow',
    'Mở Chrome xem tab Flow: bấm dấu + ở ô "Bạn muốn tạo những gì?", chọn ảnh vừa tải lên rồi bấm "Thêm vào câu lệnh" một lần, sau đó bấm chạy lại.'
  )
}

async function turnOffDefaultAgent(page: BrowserPage): Promise<void> {
  // Thử click trực tiếp nút tác nhân Flow (UI mới có aria "Tác nhân Flow").
  const clicked = await evaluate<boolean>(
    page,
    `(() => { ${HELPERS};
      const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="switch"],[role="checkbox"],input[type="checkbox"]'));
      for (const node of nodes) {
        if (!seen(node)) continue;
        const aria = norm(node.getAttribute('aria-label') || '');
        const text = labelOf(node);
        const isAgent = /tac nhan flow|tac nhan|agent/.test(aria) || /tac nhan|agent/.test(text);
        if (!isAgent) continue;
        const pressed = node.getAttribute('aria-pressed');
        const checked = node.getAttribute('aria-checked');
        const on = pressed === 'true' || checked === 'true' || node.checked === true;
        if (on) { node.click(); return true; }
        // Nếu có nhãn "park_off" hoặc đang tắt thì không làm gì.
        if (pressed === 'false' || checked === 'false') return false;
      }
      return false;
    })()`
  ).catch(() => false)
  if (clicked) await delay(400)
}

async function openSettings(page: BrowserPage): Promise<void> {
  // Bấm vào cụm "Nano Banana …" / nút cài đặt ở thanh nhập câu lệnh để mở bảng thông số.
  const opened = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
    // Bảng thông số đang mở sẵn (nhìn thấy nút tỉ lệ) thì không bấm lại (bấm lại sẽ đóng).
    if (nodes.some((el) => /ty le khung hinh|aspect ratio/i.test(norm(el.getAttribute('aria-label') || '')))) return false;
    const chips = nodes.filter((el) => /nano banana/i.test(labelOf(el)));
    if (chips.length > 0) {
      // Ưu tiên đúng chip cài đặt ở thanh lệnh (aria "Điều kiện kích hoạt cài đặt", chữ "crop_... x4"),
      // tránh bấm nhầm thẻ quảng cáo Nano Banana ở phía trên trang.
      const score = (el) => {
        const aria = norm(el.getAttribute('aria-label') || '');
        const text = norm(el.innerText || '');
        return (aria.includes('dieu kien kich hoat') ? 0 : 2) + (text.includes('crop_') ? 0 : 2) + (text.includes('x4') ? 0 : 1);
      };
      chips.sort((a, b) => score(a) - score(b) || a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      chips[0].click();
      return true;
    }
    const byAria = nodes.find((el) => {
      const aria = norm(el.getAttribute('aria-label') || '');
      return /dieu kien kich hoat cai dat|chon nhom mo hinh|ty le khung hinh|aspect ratio/.test(aria);
    });
    if (byAria) { byAria.click(); return true; }
    return false;
  })()`).catch(() => false)
  const aspectVisible = (): string =>
    `(() => Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).some((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && /ty le khung hinh|aspect ratio/i.test((el.getAttribute('aria-label') || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase());
    }))()`
  if (opened) {
    const ok = await waitUntil(page, aspectVisible(), 4000, 150)
    if (!ok) {
      // Lần bấm đầu có thể rơi vào lúc trang chưa gắn handler: bấm chip cài đặt một lần nữa.
      await evaluate<boolean>(
        page,
        `(() => {
          ${HELPERS}
          const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
          const chips = nodes.filter((el) => /nano banana/i.test(labelOf(el)));
          const scored = chips.map((el) => {
            const aria = norm(el.getAttribute('aria-label') || '');
            const text = norm(el.innerText || '');
            return { el, s: (aria.includes('dieu kien kich hoat') ? 0 : 2) + (text.includes('crop_') ? 0 : 2) + (text.includes('x4') ? 0 : 1) };
          });
          scored.sort((a, b) => a.s - b.s);
          if (scored[0]) { scored[0].el.click(); return true; }
          return false;
        })()`
      ).catch(() => false)
      await waitUntil(page, aspectVisible(), 4000, 150)
    }
  }
}

async function closeSettings(page: BrowserPage): Promise<void> {
  await evaluate<boolean>(
    page,
    `(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    })()`
  ).catch(() => false)
  await delay(180)
}

/** Đọc tỉ lệ đang chọn trên Flow qua nút tỉ lệ (aria "Tỷ lệ khung hình: X") hoặc chip cài đặt (crop_X_Y). */
async function readAspectLabel(page: BrowserPage): Promise<string> {
  return evaluate<string>(
    page,
    `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
      const aspectBtn = nodes.find((el) => /ty le khung hinh|aspect ratio/i.test(norm(el.getAttribute('aria-label') || '')));
      if (aspectBtn) {
        const aria = aspectBtn.getAttribute('aria-label') || '';
        const m = aria.match(/\\d+\\s*:\\s*\\d+/);
        if (m) return m[0].replace(/\\s+/g, '');
        const t = (aspectBtn.innerText || '').match(/\\d+\\s*:\\s*\\d+/);
        if (t) return t[0].replace(/\\s+/g, '');
      }
      const chip =
        nodes.find((el) => norm(el.getAttribute('aria-label') || '').includes('dieu kien kich hoat')) ||
        nodes.find((el) => /nano banana/i.test(labelOf(el)) && norm(el.innerText || '').includes('crop_'));
      if (chip) {
        const t = labelOf(chip).match(/crop_(\\d+_\\d+)/);
        if (t) return t[1].replace('_', ':');
        const m2 = (chip.innerText || '').match(/\\d+\\s*:\\s*\\d+/);
        if (m2) return m2[0].replace(/\\s+/g, '');
      }
      return '';
    })()`
  ).catch(() => '')
}

async function choosePortrait(page: BrowserPage): Promise<void> {
  // Mặc định Flow để 16:9 -> mở bảng cài đặt, bấm nút tỉ lệ rồi chọn 9:16.
  // Chọn xong phải đọc lại tỉ lệ hiển thị để chắc chắn đúng 9:16, sai thì thử lại rồi báo lỗi rõ ràng.
  // Chờ thanh nhập câu lệnh của dự án hiện đủ (chip model) rồi mới thao tác, tránh trang còn đang tải.
  await waitUntil(
    page,
    `(() => Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).some((el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      const aria = (el.getAttribute('aria-label') || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
      return aria.includes('dieu kien kich hoat') || /crop_/i.test(el.innerText || '');
    }))()`,
    45_000,
    300
  )
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if ((await readAspectLabel(page)) === '9:16') return
    await openSettings(page)
    const openedRatio = await evaluate<boolean>(page, `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
      const ratios = nodes.filter((el) => {
        const aria = norm(el.getAttribute('aria-label') || '');
        return /ty le khung hinh|aspect ratio/.test(aria);
      });
      ratios.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const ratio = ratios[0];
      if (ratio) { ratio.click(); return true; }
      return false;
    })()`).catch(() => false)
    if (openedRatio) {
      await waitUntil(
        page,
        `(() => Array.from(document.querySelectorAll('button,[role="menuitemradio"],[role="radio"],[role="option"],[role="menuitem"],button,[role="button"]')).some((el) => (el.innerText || '').trim().startsWith('9:16')))()`,
        4000,
        150
      )
    }
    const chosen = await evaluate<boolean>(page, `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="menuitemradio"],[role="radio"],[role="option"],[role="menuitem"],button,[role="button"],span'));
      for (const el of nodes) {
        if (!seen(el)) continue;
        const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
        if (text === '9:16') {
          (el.closest('button,[role="menuitemradio"],[role="radio"],[role="option"],[role="menuitem"]') || el).click();
          return true;
        }
      }
      for (const el of nodes) {
        if (!seen(el)) continue;
        const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
        if (text.startsWith('9:16')) { el.click(); return true; }
      }
      return false;
    })()`).catch(() => false)
    if (!chosen) {
      await clickText(page, ['9:16', '9 / 16', 'dọc', 'doc', 'portrait'])
    }
    await delay(400)
    if ((await readAspectLabel(page)) === '9:16') return
    await delay(800)
  }
  const where = await evaluate<string>(page, `location.href`).catch(() => '?')
  const dump = await evaluate<string>(
    page,
    `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]'));
      const sample = nodes
        .map((el) => {
          const r = el.getBoundingClientRect();
          return '"' + (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 45) + '" aria=' + (el.getAttribute('aria-label') || '') + ' vis=' + seen(el) + ' @' + Math.round(r.top) + ',' + Math.round(r.left) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
        })
        .filter((x) => /nano|crop|ty le|16:9|9:16|aspect/i.test(x))
        .slice(0, 12);
      return JSON.stringify(sample);
    })()`
  ).catch(() => '')
  logger.warn('flow', 'Không chọn được tỉ lệ 9:16', { dump })
  throw pageError(
    'Không chọn được tỉ lệ khung hình 9:16 trên Flow (đang là ' +
      (await readAspectLabel(page).catch(() => '?')) +
      ', trang: ' +
      where +
      ')'
  )
}

async function chooseFour(page: BrowserPage): Promise<void> {
  await openSettings(page)
  const clicked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="radio"],[role="button"]')).filter(seen);
    const options = nodes.filter((el) => {
      const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      const aria = norm(el.getAttribute('aria-label') || '');
      return text === 'x4' || aria === 'x4' || text.startsWith('x4 ');
    });
    options.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    if (options[0]) { options[0].click(); return true; }
    return false;
  })()`).catch(() => false)
  if (!clicked) await clickText(page, ['x4'])
  await delay(250)
}

/** Chuẩn hoá model đã lưu trong tool thành chuỗi tìm trên Flow. */
function modelWant(model: string): string {
  let value = (model ?? '').toLowerCase().trim().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ')
  if (value === '2.1' || value === '2 1') value = 'nano banana 2.1'
  else if (value === '3') value = 'nano banana 3'
  else if (value === '2') value = 'nano banana 2'
  else if (value.startsWith('nano banana')) {
    value = value.replace('nano banana 2 1', 'nano banana 2.1')
  } else if (value) {
    value = `nano banana ${value}`
  }
  return value || 'nano banana 2.1'
}

function modelSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^\w\s.]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
}

async function openModelMenu(page: BrowserPage): Promise<void> {
  await openSettings(page)
  const clickTopChip = async (): Promise<boolean> =>
    evaluate<boolean>(page, `(() => {
      ${HELPERS}
      const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
      const chips = nodes.filter((el) => /nano banana/i.test(labelOf(el)));
      if (chips.length === 0) return false;
      // Nút cao nhất là hàng model trong bảng thông số (nút ở thanh nhập nằm dưới cùng).
      chips.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      chips[0].click();
      return true;
    })()`).catch(() => false)

  const menuVisible = async (): Promise<boolean> =>
    evaluate<boolean>(
      page,
      `(() => {
        const text = document.body ? document.body.innerText.toLowerCase() : '';
        const hits = text.split('nano banana').length - 1;
        return /nano banana 2 lite/.test(text) || hits >= 4;
      })()`
    ).catch(() => false)

  const opened = await clickTopChip()
  if (opened) {
    const visible = await waitUntil(
      page,
      `(() => { const text = document.body ? document.body.innerText.toLowerCase() : ''; return /nano banana 2 lite/.test(text) || text.split('nano banana').length - 1 >= 4; })()`,
      3500,
      180
    )
    if (!visible) {
      await clickTopChip()
      await waitUntil(
        page,
        `(() => { const text = document.body ? document.body.innerText.toLowerCase() : ''; return /nano banana 2 lite/.test(text) || text.split('nano banana').length - 1 >= 4; })()`,
        3500,
        180
      )
    }
  } else if (!(await menuVisible())) {
    await clickTopChip()
    await delay(600)
  }
}

/** Đọc toàn bộ model đang có trên Flow ở thời điểm hiện tại. */
async function readFlowModelLabels(page: BrowserPage): Promise<string[]> {
  await openModelMenu(page)
  const labels = await evaluate<string[]>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"]')).filter(seen);
    const out = [];
    const seenLabels = new Set();
    for (const el of nodes) {
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      const m = t.match(/nano banana\\s+[\\w.]+(?:\\s+lite)?/i);
      if (!m) continue;
      const label = m[0].replace(/\\s+/g, ' ').trim();
      const key = norm(label);
      if (seenLabels.has(key)) continue;
      seenLabels.add(key);
      out.push(label);
    }
    return out;
  })()`).catch(() => [])
  await closeSettings(page)
  return labels
}

async function chooseModel(page: BrowserPage, model: string): Promise<void> {
  // Mở bảng thông số rồi mở dropdown model trong bảng.
  await openModelMenu(page)

  const want = modelWant(model)
  const picked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const want = ${JSON.stringify(want)};
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"]')).filter(seen);
    const liteBlocked = (t) => t.includes('lite') && !want.includes('lite');
    const exact = nodes.filter((el) => {
      const t = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      return t.includes(want) && !liteBlocked(t);
    });
    const target = exact[exact.length - 1];
    if (target) { target.click(); return true; }
    if (want === 'nano banana 2.1') {
      const fallback = nodes.filter((el) => {
        const t = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
        return /nano banana 2/.test(t) && !t.includes('lite');
      });
      const alt = fallback[fallback.length - 1];
      if (alt) { alt.click(); return true; }
    }
    return false;
  })()`).catch(() => false)
  if (!picked) {
    logger.info('flow', 'Không chọn được model Nano Banana, giữ model hiện tại', { model: want })
  }
  await delay(500)
}

interface SendButtonSpot {
  x: number
  y: number
  disabled: boolean
}

/** Tìm mũi tên gửi lệnh ở thanh nhập: nút sáng (enabled) chứa icon arrow_forward / aria "Bắt đầu tạo". */
async function findSendButton(page: BrowserPage): Promise<SendButtonSpot | null> {
  return evaluate<SendButtonSpot | null>(page, `(() => {
    ${HELPERS}
    const blocked = (value) => /du an moi|new project|tac nhan|agent|nano banana|ty le|thu vien|library/.test(value);
    const isSend = (el) => {
      const aria = norm(el.getAttribute('aria-label') || '');
      const text = labelOf(el);
      if (blocked(aria) || blocked(text)) return false;
      return /bat dau tao|gui cau lenh|gui lenh|generate|tao anh/.test(aria) || /arrow_forward/.test(text) || /arrow_forward/.test(aria);
    };
    const toSpot = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        disabled: Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true'
      };
    };
    const all = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    // Ưu tiên nút gửi nằm trong thanh nhập câu lệnh (cùng thanh với ô soạn thảo).
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    if (editor) {
      let bar = editor;
      for (let i = 0; i < 8 && bar; i += 1) {
        const inside = Array.from(bar.querySelectorAll('button,[role="button"]')).filter(seen).filter(isSend);
        if (inside.length > 0) {
          const enabled = inside.find((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true');
          return toSpot(enabled || inside[inside.length - 1]);
        }
        bar = bar.parentElement;
      }
    }
    const global = all.filter(isSend);
    if (global.length > 0) {
      const enabled = global.find((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true');
      return toSpot(enabled || global[global.length - 1]);
    }
    return null;
  })()`).catch(() => null)
}

async function mouseClickAt(page: BrowserPage, x: number, y: number): Promise<void> {
  await page.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, page.sessionId).catch(() => undefined)
  await page.cdp
    .send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, page.sessionId)
    .catch(() => undefined)
  await delay(60)
  await page.cdp
    .send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }, page.sessionId)
    .catch(() => undefined)
}

/**
 * Kiểm tra Flow đã bắt đầu chạy bằng nhiều dấu hiệu, không dùng % trong toàn trang
 * vì chính prompt cũng chứa dấu %:
 * - ô lệnh đã trống (đã gửi đi), hoặc
 * - nút gửi chuyển sang trạng thái tắt/khóa trong lúc ô lệnh vẫn còn prompt (đang tạo), hoặc
 * - thấy % tiến trình trên canvas (ngoài thanh nhập), hoặc đã có ảnh kết quả mới.
 */
async function generationStarted(page: BrowserPage, baseline: string[] = []): Promise<boolean> {
  const byDom = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    let bar = editor;
    for (let i = 0; i < 8 && bar; i += 1) bar = bar.parentElement;
    const editorText = editor
      ? (editor.tagName === 'TEXTAREA' ? editor.value || '' : editor.innerText || '').trim()
      : '';
    if (editor && !editorText) return true;
    // Nút gửi đang khóa trong khi ô lệnh còn prompt => Flow đang tạo (nút tắt khi trống lệnh từ đầu).
    if (editor && editorText) {
      const sendBtns = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen)
        .filter((el) => /bat dau tao|arrow_forward/.test(norm(el.getAttribute('aria-label') || '') + ' ' + norm(el.innerText || '')));
      if (sendBtns.length > 0 && sendBtns.every((el) => el.disabled || el.getAttribute('aria-disabled') === 'true')) return true;
    }
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el.children.length !== 0) continue;
      if (bar && bar.contains(el)) continue;
      if (editor && editor.contains(el)) continue;
      const t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (/\\d{1,3}\\s*%/.test(t) && seen(el)) return true;
    }
    return false;
  })()`).catch(() => false)
  if (byDom) return true
  if (baseline.length > 0) {
    const fresh = await listResultImages(page, baseline).catch(() => [])
    if (fresh.length > 0) return true
  }
  return false
}

/** Quét các % tiến trình đang hiện trên canvas (ngoài ô lệnh), theo thứ tự đọc trái->phải, trên->dưới. */
async function listGenerationPercents(page: BrowserPage): Promise<number[]> {
  return evaluate<number[]>(page, `(() => {
    ${HELPERS}
    const editors = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(seen);
    const editor = editors[editors.length - 1];
    let bar = editor;
    for (let i = 0; i < 8 && bar; i += 1) bar = bar.parentElement;
    const hits = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el.children.length !== 0) continue;
      if (bar && bar.contains(el)) continue;
      if (editor && editor.contains(el)) continue;
      const t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (t.length > 24) continue;
      const m = t.match(/(\\d{1,3})\\s*%/);
      if (!m || !seen(el)) continue;
      const r = el.getBoundingClientRect();
      hits.push({ value: Number(m[1]), top: r.top, left: r.left });
    }
    hits.sort((a, b) => (Math.round(a.top / 40) - Math.round(b.top / 40)) || (a.left - b.left));
    return hits.map((h) => h.value);
  })()`).catch(() => [])
}

async function clickGenerate(page: BrowserPage, baseline: string[] = []): Promise<void> {
  // Chờ mũi tên gửi sáng lên (enabled) rồi mới bấm.
  let spot: SendButtonSpot | null = null
  const deadline = Date.now() + 12_000
  while (Date.now() < deadline) {
    spot = await findSendButton(page)
    if (spot && !spot.disabled) break
    await delay(250)
  }
  if (!spot) {
    throw pageError('Không thấy mũi tên tạo ảnh trên Flow', 'Hãy nhấn cửa sổ Flow và bấm nút tạo ảnh một lần, sau đó quay lại chạy lại.')
  }
  if (spot.disabled) {
    throw pageError(
      'Mũi tên tạo ảnh trên Flow chưa sáng',
      'Kiểm tra ô lệnh đã có prompt và ảnh đính kèm chưa, rồi bấm chạy lại.'
    )
  }

  // Hiện tab này lên trước khi bấm gửi: tab nền trong cửa sổ đang mở bị Chrome bóp nhịp xử lý.
  await page.cdp.send('Page.bringToFront', {}, page.sessionId).catch(() => undefined)
  await delay(300)
  // Chuột thật vào tâm nút trước (đã kiểm chứng ăn trên Flow thật);
  // click trực tiếp phần tử làm dự phòng rồi lặp lại chuột thật.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt !== 1) {
      await mouseClickAt(page, spot.x, spot.y)
    } else {
      await evaluate<boolean>(page, `(() => {
        ${HELPERS}
        const nodes = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
        const btn = nodes.find((el) => {
          const aria = norm(el.getAttribute('aria-label') || '');
          return (/bat dau tao|arrow_forward/.test(aria) || /arrow_forward/.test(labelOf(el))) && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
        });
        if (btn) { btn.click(); return true; }
        return false;
      })()`).catch(() => false)
    }
    const deadline = Date.now() + 8000
    let started = false
    while (Date.now() < deadline) {
      if (await generationStarted(page, baseline)) {
        started = true
        break
      }
      await delay(300)
      const flowErr = await readFlowError(page).catch(() => null)
      if (flowErr) {
        throw pageError(`Flow báo lỗi: ${flowErr}`, 'Mở Chrome xem tab Flow để xử lý rồi bấm chạy lại.')
      }
    }
    if (started) return
    const refreshed = await findSendButton(page)
    if (refreshed && !refreshed.disabled) spot = refreshed
  }
  throw pageError(
    'Bấm mũi tên tạo ảnh rồi nhưng Flow chưa chạy',
    'Mở Chrome xem tab Flow: bấm lại mũi tên sáng ở góc phải ô lệnh một lần, sau đó quay lại chạy lại.'
  )
}

async function listResultImages(page: BrowserPage, baseline: string[]): Promise<ResultImage[]> {
  return evaluate<ResultImage[]>(
    page,
    `(() => {
      ${HELPERS}
      const baseline = new Set(${JSON.stringify(baseline)});
      const images = Array.from(document.querySelectorAll('img')).filter((img) => {
        if (!seen(img)) return false;
        const src = img.currentSrc || img.src || '';
        if (!src || baseline.has(src)) return false;
        if (src.startsWith('data:image/gif')) return false;
        if (img.naturalWidth < 220 || img.naturalHeight < 220) return false;
        return true;
      });
      const unique = [];
      const used = new Set();
      for (const img of images) {
        const src = img.currentSrc || img.src;
        if (used.has(src)) continue;
        used.add(src);
        let bestSrc = src;
        let bestWidth = img.naturalWidth || 0;
        const srcset = img.getAttribute('srcset') || '';
        for (const part of srcset.split(',')) {
          const [candidate, size] = part.trim().split(/\\s+/);
          if (!candidate) continue;
          const width = size ? Number(String(size).replace(/\\D/g, '')) : 0;
          if (width && width > bestWidth) { bestWidth = width; bestSrc = candidate; }
        }
        let percent = null;
        let node = img.parentElement;
        for (let depth = 0; depth < 4 && node; depth += 1) {
          const match = (node.innerText || '').match(/(\\d{1,3})\\s*%/);
          if (match) { percent = Number(match[1]); break; }
          node = node.parentElement;
        }
        unique.push({ src: bestSrc, width: bestWidth, height: img.naturalHeight, percent });
      }
      return unique.slice(-8);
    })()`
  )
}

async function snapshotSources(page: BrowserPage): Promise<string[]> {
  return evaluate<string[]>(
    page,
    `Array.from(document.querySelectorAll('img')).map((img) => (img.currentSrc || img.src || '')).filter(Boolean).slice(-60)`
  ).catch(() => [])
}

async function waitForResults(
  page: BrowserPage,
  baseline: string[],
  onProgress: (images: ResultImage[]) => void,
  shouldStop?: () => boolean
): Promise<ResultImage[]> {
  const timeoutMs = 300_000
  const deadline = Date.now() + timeoutMs
  let lastCount = 0
  let lastLogAt = 0
  while (Date.now() < deadline) {
    if (shouldStop?.()) {
      throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
    }
    const images = await listResultImages(page, baseline).catch(() => [])
    // Báo tiến độ theo từng khung: ảnh thật (nếu có) + % đang chạy trên canvas như Flow.
    const percents = await listGenerationPercents(page)
    const display: ResultImage[] = []
    for (let i = 0; i < 4; i += 1) {
      const img = images[i]
      const pct = img?.percent ?? percents[i] ?? null
      if (img || pct !== null) {
        display.push({ src: img?.src ?? '', width: img?.width ?? 0, height: img?.height ?? 0, percent: pct })
      }
    }
    if (display.length > 0) onProgress(display)
    if (images.length < 4) {
      // Flow báo lỗi trên trang (hết lượt, nội dung bị chặn, tile "Không thành công"...) thì dừng ngay cảnh này,
      // báo về tool và đóng tab, không chờ hết 5 phút.
      const flowError = await readFlowError(page)
      if (flowError) {
        throw new FoodToolError(flowErrorCode(flowError), {
          messageVi: `Flow báo lỗi: ${flowError}`,
          fixHint: 'Mở Chrome xem tab Flow để xử lý rồi bấm chạy lại.'
        })
      }
    }
    if (Date.now() - lastLogAt > 30_000) {
      lastLogAt = Date.now()
      const stateDump = await evaluate<string>(
        page,
        `(() => {
          const tiles = Array.from(document.querySelectorAll('img')).filter((img) => (img.alt || '').includes('Ô hiển thị'));
          const btns = Array.from(document.querySelectorAll('button')).filter((el) => (el.innerText || '').trim()).slice(0, 12).map((el) => (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40));
          return JSON.stringify({ url: location.href, tiles: tiles.length, btns });
        })()`
      ).catch(() => '')
      logger.info('flow', 'Đang chờ ảnh Flow', { images: images.length, percents, flowError: await readFlowError(page).catch(() => null), stateDump })
    }
    const pending =
      images.some((image) => image.percent !== null && image.percent < 100) || percents.some((value) => value < 100)
    // Đủ 4 ảnh và không còn % đang chạy trên canvas thì chốt ngay.
    if (images.length >= 4 && !pending) return images.slice(0, 4)
    // Chưa đủ 4: chỉ chốt khi số ảnh ổn định qua 2 lần kiểm tra liên tiếp và không còn % nào chạy.
    if (images.length >= 1 && !pending && images.length === lastCount && lastCount > 0) {
      return images.slice(0, 4)
    }
    lastCount = images.length
    await delay(1500)
  }
  const final = await listResultImages(page, baseline).catch(() => [])
  if (final.length > 0) return final.slice(0, 4)
  const flowError = await readFlowError(page)
  throw pageError(
    flowError ? `Flow báo lỗi: ${flowError}` : 'Flow chưa trả ảnh',
    'Mở cửa sổ Chrome, xem Flow có báo lỗi hoặc còn đang tạo ảnh không.'
  )
}

/**
 * Tải đúng ảnh kết quả ở mức 2K về thư mục đích:
 * bấm vào ảnh để mở khung xem chi tiết → bấm nút tải xuống (mũi tên xuống)
 * → chọn "2K" trong menu → chờ file rơi vào thư mục _anhtam2K.
 */
async function tryDownload2K(
  page: BrowserPage,
  imageIndex: number,
  baseline: string[],
  dir: string
): Promise<string | null> {
  await setDownloadDir(page, dir)
  const before = new Set(listFilesSafe(dir))

  // 1) Bấm vào đúng ảnh kết quả để mở khung xem chi tiết.
  const opened = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const baseline = new Set(${JSON.stringify(baseline)});
    const images = Array.from(document.querySelectorAll('img')).filter((img) => {
      if (!seen(img)) return false;
      const src = img.currentSrc || img.src || '';
      if (!src || baseline.has(src)) return false;
      return img.naturalWidth >= 220 && img.naturalHeight >= 220;
    });
    const target = images[Math.max(0, Math.min(${imageIndex}, images.length - 1))] || images[images.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  })()`).catch(() => false)
  if (!opened) return null
  // Chờ khung xem chi tiết hiện nút tải xuống rồi mới bấm (nhanh khi máy nhanh, vẫn chắc khi máy chậm).
  await waitUntil(
    page,
    `(() => Array.from(document.querySelectorAll('button,[role="button"]')).some((el) => /(tai xuong|download)/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || ''))))()`,
    4000,
    180
  )

  // 2) Bấm nút tải xuống trong khung xem chi tiết (hoặc thanh nút của ảnh).
  const clickedDownload = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const byLabel = buttons.find((el) => /(tai xuong|download)/.test(labelOf(el)));
    if (byLabel) { byLabel.click(); return true; }
    // Nút tải xuống thường nằm ở cụm nút trên cùng của khung xem chi tiết.
    const topButtons = buttons
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top < window.innerHeight * 0.3 && r.width >= 24 && r.width <= 64;
      })
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const iconButton = topButtons.find((el) => {
      const label = labelOf(el);
      return !/xong|done|close|dong|chia se|share|thich|like|history|nhat ky/.test(label);
    });
    if (iconButton) { iconButton.click(); return true; }
    return false;
  })()`).catch(() => false)
  if (!clickedDownload) {
    await closeImageDetail(page)
    return null
  }
  // Chờ menu tải hiện mục 2K (nếu có) rồi mới chọn; không có menu thì chờ file rơi xuống thư mục.
  await waitUntil(
    page,
    `(() => Array.from(document.querySelectorAll('button,[role="menuitem"],[role="option"],[role="button"]')).some((el) => (el.innerText || '').trim().startsWith('2K')))()`,
    2500,
    180
  )

  // 3) Chọn 2K trong menu vừa mở (menu có thể không xuất hiện nếu tải thẳng).
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"]')).filter(seen);
    const exact = nodes.filter((el) => {
      const t = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      return t.startsWith('2k');
    });
    const target = exact[exact.length - 1];
    if (target) { target.click(); return true; }
    return false;
  })()`).catch(() => false)

  const downloaded = await waitForNewFile(dir, before, 45_000)
  await closeImageDetail(page)
  return downloaded
}

async function closeImageDetail(page: BrowserPage): Promise<void> {
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen);
    const done = nodes.find((el) => /^(xong|done)$/i.test((el.innerText || '').trim()));
    if (done) { done.click(); return true; }
    return false;
  })()`).catch(() => false)
  await delay(500)
}

function filesForScene(projectId: string, scene: Scene): string[] {
  // Tải trực tiếp ảnh gốc của cảnh (đúng bộ ảnh Bước 2 đã sắp xếp) lên Flow,
  // không cần qua thư mục tạm trung gian.
  const scenes = projectScenes(projectId)
  const byIdx = new Map(scenes.map((item) => [item.idx, item]))
  const references = scene.gemImages
    .map((imageNo) => byIdx.get(imageNo)?.thumbPath ?? null)
    .filter((file): file is string => Boolean(file && fs.existsSync(file)))
  if (references.length > 0) return references
  return scene.thumbPath && fs.existsSync(scene.thumbPath) ? [scene.thumbPath] : []
}

function scenePrompt(scene: Scene): string {
  const prompt = (scene.gemPrompt ?? '').trim()
  if (prompt) return prompt
  return (scene.promptImage ?? '').trim()
}

/**
 * Tải file từ các tab Flow song song phải tuần tự: thư mục tải xuống của trình duyệt là dùng chung,
 * chạy song song sẽ làm file của cảnh này rơi vào thư mục của cảnh kia (lẫn ảnh giữa các cảnh).
 */
let downloadChain: Promise<unknown> = Promise.resolve()
function withDownloadLock<T>(task: () => Promise<T>): Promise<T> {
  const run = downloadChain.then(task, task)
  downloadChain = run.catch(() => undefined)
  return run
}

async function saveResults(
  projectId: string,
  scene: Scene,
  images: ResultImage[],
  baseline: string[] = []
): Promise<FlowImage[]> {
  const project = getProjectById(projectId)
  const dir = path.join(project.projectDir, '_anhtam2K', `canh_${String(scene.idx).padStart(2, '0')}`)
  fs.mkdirSync(dir, { recursive: true })
  const settings = getAllSettings()
  const page = flowTabs.get(scene.id) ?? null
  const saved: FlowImage[] = []
  const emitPartial = (): void => {
    const padded: FlowImage[] = [...saved]
    while (padded.length < 4) {
      const src = images[padded.length]?.src ?? null
      padded.push({ path: null, url: src, percent: images[padded.length]?.percent ?? null, chosen: false })
    }
    report(
      projectId,
      scene.id,
      'dang_chay',
      `Đang tải ảnh 2K về thư mục _anhtam2K... (${saved.length}/${images.length})`,
      padded,
      Math.min(99, 92 + saved.length)
    )
  }
  const savedHashes = new Set<string>()
  const hashOf = (file: string): string => {
    try {
      return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    } catch {
      return ''
    }
  }
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index]!
    // Ưu tiên file 2K tải thật từ Flow về _anhtam2K (tải tuần tự để không lẫn file giữa các cảnh song song).
    if (page && settings.upscale2k) {
      let downloaded = await withDownloadLock(() => tryDownload2K(page, index, baseline, dir)).catch(() => null)
      // File tải về trùng hệt một ảnh đã lưu của cảnh (bấm nhầm/trượt ảnh) thì bỏ và tải lại bằng nguồn đúng.
      if (downloaded && fs.existsSync(downloaded)) {
        const h = hashOf(downloaded)
        if (h && savedHashes.has(h)) {
          logger.warn('flow', 'File tải xuống trùng ảnh đã lưu trong cảnh, tải lại bằng nguồn đúng', { scene: scene.idx, index })
          downloaded = null
        }
      }
      if (downloaded && fs.existsSync(downloaded)) {
        const h = hashOf(downloaded)
        if (h) savedHashes.add(h)
        const ext = path.extname(downloaded).toLowerCase() || '.png'
        const finalPath = path.join(dir, `flow_${index + 1}${ext}`)
        if (path.resolve(downloaded) !== path.resolve(finalPath)) fs.copyFileSync(downloaded, finalPath)
        saved.push({ path: finalPath, url: mediaUrlFor(finalPath), percent: 100, chosen: false })
        emitPartial()
        continue
      }
    }
    const target = path.join(dir, `flow_${index + 1}.png`)
    const fetched = page ? await fetchImage(page, image.src).catch(() => null) : null
    if (fetched) {
      const finalPath = saveDataUrl(fetched.dataUrl, target)
      saved.push({
        path: finalPath,
        url: mediaUrlFor(finalPath),
        percent: 100,
        chosen: false
      })
    } else {
      saved.push({ path: null, url: image.src, percent: image.percent, chosen: false })
    }
    emitPartial()
  }
  return saved
}

function progressImages(images: ResultImage[]): FlowImage[] {
  const out: FlowImage[] = images.slice(0, 4).map((image) => ({
    path: null,
    url: image.src,
    percent: image.percent,
    chosen: false
  }))
  while (out.length < 4) {
    out.push({ path: null, url: null, percent: images[0]?.percent ?? null, chosen: false })
  }
  return out
}

function currentPageFor(sceneId: string): BrowserPage {
  const page = flowTabs.get(sceneId)
  if (!page) throw pageError('Mất kết nối tới tab Flow của cảnh này', 'Bấm chạy lại cảnh để mở tab mới.')
  return page
}

async function rerunImageInTab(page: BrowserPage, imageIndex: number): Promise<boolean> {
  // Theo yêu cầu: quay lại đúng tab Flow, bấm mũi tên "dùng lại câu lệnh" ở góc phải ảnh.
  const reused = await evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const images = Array.from(document.querySelectorAll('img')).filter((img) => seen(img) && img.naturalWidth >= 220);
      const target = images[Math.max(0, Math.min(${imageIndex}, images.length - 1))] || images[images.length - 1];
      if (!target) return false;

      const wantsReuse = (el) => /(su dung cau lenh|dung lai cau lenh|cau lenh o tren|use prompt|reuse prompt|reuse|prompt again|lam lai|tao lai|regenerate|recreate)/.test(labelOf(el));
      const blocked = (el) => /(tai xuong|download|chia se|share|thich|like|heart|xoa|delete|more|them)/.test(labelOf(el));

      // Tìm thanh nút nằm trong cùng thẻ ảnh với ảnh kết quả.
      let card = target.parentElement;
      for (let depth = 0; depth < 8 && card; depth += 1) {
        const buttons = Array.from(card.querySelectorAll('button,[role="button"]')).filter(seen);
        if (buttons.length >= 2 && buttons.length <= 8) {
          const reuse = buttons.find((el) => wantsReuse(el) && !blocked(el));
          if (reuse) { reuse.click(); return true; }
        }
        card = card.parentElement;
      }

      // Toàn trang: ưu tiên nút có nhãn dùng lại câu lệnh.
      const globalReuse = Array.from(document.querySelectorAll('button,[role="button"]')).filter(seen).find((el) => wantsReuse(el) && !blocked(el));
      if (globalReuse) { globalReuse.click(); return true; }

      // Cuối cùng: trong thanh 3 nút (tim · dùng lại · menu) chọn nút giữa.
      card = target.parentElement;
      for (let depth = 0; depth < 8 && card; depth += 1) {
        const buttons = Array.from(card.querySelectorAll('button,[role="button"]')).filter(seen);
        if (buttons.length === 3) { buttons[1].click(); return true; }
        card = card.parentElement;
      }
      return false;
    })()`
  ).catch(() => false)
  if (reused) return true

  // Fallback cũ: bấm nút làm lại gần ảnh.
  return evaluate<boolean>(
    page,
    `(() => {
      ${HELPERS}
      const images = Array.from(document.querySelectorAll('img')).filter((img) => seen(img) && img.naturalWidth >= 220);
      const target = images[Math.max(0, ${imageIndex})];
      if (!target) return false;
      const rect = target.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter((button) => {
        if (!seen(button)) return false;
        const text = labelOf(button);
        return /(lam lai|tạo lại|tao lai|regenerate|retry|recreate)/.test(text);
      });
      let best = null;
      let bestDistance = Infinity;
      for (const button of buttons) {
        const b = button.getBoundingClientRect();
        const distance = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy);
        if (distance < bestDistance) { best = button; bestDistance = distance; }
      }
      if (best && bestDistance < 420) { best.click(); return true; }
      return false;
    })()`
  ).catch(() => false)
}

async function runSceneFlow(
  projectId: string,
  scene: Scene,
  sharedSession?: BrowserSessionInfo
): Promise<FlowImage[]> {
  const settings = getAllSettings()
  const prompt = scenePrompt(scene)
  if (!prompt) {
    throw pageError('Cảnh này chưa có prompt', 'Quay lại Bước 2 để lấy prompt từ Gem cho cảnh này.')
  }
  const files = filesForScene(projectId, scene)
  if (files.length === 0) {
    throw pageError('Cảnh này chưa có ảnh', 'Quay lại Bước 1 để tạo ảnh xem trước cho cảnh.')
  }

  const accounts = listAccounts().filter((account) => account.service === 'flow')
  if (accounts.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có tài khoản Google Flow',
      fixHint: 'Vào mục Tài khoản để thêm tài khoản Flow và đăng nhập Google.'
    })
  }

  report(projectId, scene.id, 'dang_chay', 'Đang kết nối với Flow...', [], 0)
  const session: BrowserSessionInfo = sharedSession ?? (await openAccountSession(accounts[0]!.id, { hidden: false }))
  const page = await openTab(session, settings.flowUrl || 'https://labs.google/fx/vi/tools/flow')
  flowTabs.set(scene.id, page)

  const browserErrors: string[] = []
  const offException = page.cdp.on('Runtime.exceptionThrown', (params) => {
    const details = (params as { exceptionDetails?: { text?: string; exception?: { description?: string } } }).exceptionDetails
    const text = details?.exception?.description || details?.text
    if (text) browserErrors.push(String(text).slice(0, 300))
  })
  const offLog = page.cdp.on('Log.entryAdded', (params) => {
    const entry = (params as { entry?: { level?: string; text?: string } }).entry
    if (entry?.level === 'error' && entry.text) browserErrors.push(String(entry.text).slice(0, 300))
  })

  try {
    report(projectId, scene.id, 'dang_chay', 'Đang mở Google Flow...', [], 0)
    await waitFor<boolean>(page, `document.body && document.body.innerText.trim().length > 200`, {
      timeoutMs: 45_000,
      description: 'trang Google Flow'
    })
    const state = await flowState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Google trong phiên Chrome của Flow',
        fixHint: 'Vào Tài khoản, bấm "Mở Chrome thường" để đăng nhập Google rồi thử lại.'
      })
    }

    report(projectId, scene.id, 'dang_chay', 'Đang mở dự án mới...', [], 0)
    await ensureProject(page)

    report(projectId, scene.id, 'dang_chay', 'Đang chọn tỉ lệ 9:16...', [], 0)
    await choosePortrait(page)

    report(projectId, scene.id, 'dang_chay', 'Đang chọn x4 ảnh...', [], 0)
    await chooseFour(page)

    report(projectId, scene.id, 'dang_chay', `Đang chọn model Nano Banana ${settings.flowModel}...`, [], 0)
    await chooseModel(page, settings.flowModel ?? '2.1')

    report(projectId, scene.id, 'dang_chay', 'Đang tắt tác nhân Flow...', [], 0)
    await turnOffDefaultAgent(page)
    await closeSettings(page)

    assertFlowNotStopped(projectId, scene.id)
    report(projectId, scene.id, 'dang_chay', 'Đang tải ảnh của cảnh lên Flow...', [], 0)
    await uploadToFlow(page, files)
    await delay(700)
    assertFlowNotStopped(projectId, scene.id)
    // Chụp baseline SAU khi ảnh đã gắn vào câu lệnh để không nhầm ảnh tải lên là kết quả tạo.
    const baseline = await snapshotSources(page)

    report(projectId, scene.id, 'dang_chay', 'Đang dán prompt...', [], 0)
    const typed = await pastePromptVerified(page, prompt)
    if (!typed) {
      throw pageError(
        'Dán prompt vào Flow chưa đúng',
        'Mở Chrome xem tab Flow: bấm vào ô "Bạn muốn tạo những gì?" một lần rồi bấm chạy lại.'
      )
    }
    await delay(400)

    assertFlowNotStopped(projectId, scene.id)
    report(projectId, scene.id, 'dang_chay', 'Đang gửi lệnh tạo ảnh...', [], 0)
    await clickGenerate(page, baseline)

    report(projectId, scene.id, 'dang_chay', 'Flow đang tạo ảnh...', [], 0)
    const results = await waitForResults(
      page,
      baseline,
      (images) => {
        const percent = images.length > 0 ? (images[0]?.percent ?? Math.round((images.length / 4) * 100)) : 5
        report(projectId, scene.id, 'dang_chay', 'Flow đang tạo ảnh...', progressImages(images), percent)
      },
      () => flowStopped(projectId, scene.id)
    )

    report(projectId, scene.id, 'dang_chay', 'Đang tải ảnh 2K về thư mục _anhtam2K...', progressImages(results), Math.max(...results.map((r) => r.percent ?? 0), 95))
    const saved = await saveResults(projectId, scene, results, baseline)
    return saved
  } catch (error) {
    // Tab lỗi/dừng phải đóng ngay để đỡ tốn RAM/CPU; làm lại sẽ mở tab mới.
    offException()
    offLog()
    closeTab(page)
    flowTabs.delete(scene.id)
    if (flowStopped(projectId, scene.id)) {
      throw new FoodToolError('UNKNOWN', { messageVi: 'Đã dừng theo yêu cầu của bạn.' })
    }
    // Luôn lấy lỗi thật từ trang Flow/console để báo ngược về tool.
    const detail = await flowFailureDetail(page, browserErrors).catch(() => null)
    if (detail) {
      if (error instanceof FoodToolError) {
        throw new FoodToolError(flowErrorCode(detail), {
          ...error.appError,
          messageVi: `${error.appError.messageVi} — Flow: ${detail}`
        })
      }
      throw new FoodToolError(flowErrorCode(detail), {
        messageVi: `Flow báo lỗi: ${detail}`,
        fixHint: 'Mở Chrome xem tab Flow để biết chi tiết, xử lý rồi bấm chạy lại.'
      })
    }
    throw error
  } finally {
    offException()
    offLog()
    // Thành công: giữ tab Flow mở để có thể làm lại từng ảnh bằng mũi tên "sử dụng lại câu lệnh".
  }
}

/** Chạy Flow cho một cảnh. */
export async function runFlowScene(
  input: FlowRunInput,
  sharedSession?: BrowserSessionInfo
): Promise<FlowImage[]> {
  const project = getProjectById(input.projectId)
  const scene = projectScenes(input.projectId).find((item) => item.id === input.sceneId)
  if (!scene) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy cảnh này trong dự án' })
  }
  // Chạy mới hoàn toàn: ảnh cũ chuyển thành "lượt chạy trước đó", 4 khung bắt đầu trống
  // và chạy % theo Flow. Chỉ làm lại từng ảnh (rerun) mới giữ ảnh cũ tới khi có kết quả mới.
  flowStopScenes.delete(scene.id)
  const previousImages = scene.flowImages ?? []
  const isSingleRerun = Boolean(input.rerun && input.imageIndex !== undefined)
  if (!isSingleRerun && previousImages.length > 0) {
    archiveSceneFlowRun(scene.id, previousImages)
  }
  const startImages = isSingleRerun ? previousImages : []
  saveSceneFlow(scene.id, 'dang_chay', startImages, 'Đang chạy Flow...')
  report(project.id, scene.id, 'dang_chay', 'Đang kết nối với Flow...', startImages, 0)
  try {
    let images: FlowImage[]
    if (input.rerun && input.imageIndex !== undefined && flowTabs.has(scene.id)) {
      const page = currentPageFor(scene.id)
      report(project.id, scene.id, 'dang_chay', 'Đang bấm làm lại trên Flow...', [], 0)
      const baseline = await snapshotSources(page)
      const clicked = await rerunImageInTab(page, input.imageIndex)
      if (!clicked) {
        // Nếu không bấm được nút làm lại, chạy lại cảnh từ đầu.
        closeTab(page)
        flowTabs.delete(scene.id)
        images = await runSceneFlow(project.id, scene, sharedSession)
      } else {
        report(project.id, scene.id, 'dang_chay', 'Flow đang tạo lại ảnh...', [], 0)
        await delay(1200)
        const results = await waitForResults(page, baseline, (imgs) => {
          const percent = imgs.length > 0 ? (imgs[0]?.percent ?? 50) : 10
          report(project.id, scene.id, 'dang_chay', 'Flow đang tạo lại ảnh...', progressImages(imgs), percent)
        })
        report(project.id, scene.id, 'dang_chay', 'Đang tải ảnh 2K về thư mục _anhtam2K...', progressImages(results), 97)
        images = await saveResults(project.id, scene, results, baseline)
      }
    } else {
      if (flowTabs.has(scene.id)) {
        closeTab(flowTabs.get(scene.id)!)
        flowTabs.delete(scene.id)
      }
      images = await runSceneFlow(project.id, scene, sharedSession)
    }
    if (isSingleRerun && previousImages.length > 0) {
      archiveSceneFlowRun(scene.id, previousImages)
    }
    const updated = saveSceneFlow(scene.id, 'xong', images, `Đã tạo ${images.length} ảnh.`)
    if (updated) report(project.id, scene.id, 'xong', `Đã tạo ${images.length} ảnh.`, images, 100)
    return images
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không chạy được Flow'
    // Lỗi khi chạy mới: khung mới vẫn trống, ảnh cũ nằm ở "lượt trước".
    // Lỗi khi làm lại từng ảnh: giữ nguyên ảnh hiện tại để còn xem và chọn được.
    const keepImages = isSingleRerun ? previousImages : []
    saveSceneFlow(scene.id, 'loi', keepImages, message)
    report(project.id, scene.id, 'loi', message, keepImages, null)
    throw error
  }
}

/** Chạy lần lượt các cảnh còn thiếu. */
export async function runFlowAll(projectId: string): Promise<{ done: number; failed: number; errors: string[] }> {
  const project = getProjectById(projectId)
  if (!project.orderLocked) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa khóa thứ tự cảnh',
      fixHint: 'Quay lại Bước 1 để khóa thứ tự trước khi chạy Flow.'
    })
  }
  const scenes = projectScenes(projectId)
  const queue = scenes.filter((scene) => scene.flowStatus !== 'xong')
  if (queue.length === 0) return { done: 0, failed: 0, errors: [] }

  const settings = getAllSettings()
  const maxTabs = Math.max(1, Math.min(8, Math.round(settings.flowMaxTabs || 4)))

  // Mở phiên Chrome đúng một lần, sau đó chia cảnh vào các tab Flow chạy song song.
  const accounts = listAccounts().filter((account) => account.service === 'flow')
  if (accounts.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có tài khoản Google Flow',
      fixHint: 'Vào mục Tài khoản để thêm tài khoản Flow và đăng nhập Google.'
    })
  }
  flowStopProjects.delete(projectId)
  const session = await openAccountSession(accounts[0]!.id, { hidden: false })

  let done = 0
  let failed = 0
  const errors: string[] = []
  let cursor = 0

  const worker = async (): Promise<void> => {
    while (cursor < queue.length) {
      if (flowStopProjects.has(projectId)) break
      const scene = queue[cursor]
      cursor += 1
      if (!scene) break
      try {
        await runFlowScene({ projectId, sceneId: scene.id }, session)
        done += 1
      } catch (error) {
        failed += 1
        errors.push(error instanceof FoodToolError ? error.appError.messageVi : String(error))
      }
    }
  }

  const workerCount = Math.min(maxTabs, queue.length)
  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()))
  } finally {
    flowStopProjects.delete(projectId)
  }
  logger.info('flow', 'Chạy tất cả Flow xong', { projectId, done, failed, maxTabs })
  return { done, failed, errors }
}

export function closeFlowTabs(): void {
  for (const page of flowTabs.values()) closeTab(page)
  flowTabs.clear()
}

export function closeFlowSceneTab(sceneId: string): void {
  const page = flowTabs.get(sceneId)
  if (page) {
    closeTab(page)
    flowTabs.delete(sceneId)
  }
}

/** Đóng hẳn cửa sổ Chrome Flow (không chỉ đóng tab) để nhả máy. */
export async function closeFlowChrome(): Promise<void> {
  closeFlowTabs()
  await closeSessionsForService('flow')
}

/** Mở một tab Flow, đọc danh sách model hiện có để phát hiện model mới. */
export async function checkFlowModels(): Promise<FlowModelCheckResult> {
  const settings = getAllSettings()
  const accounts = listAccounts().filter((account) => account.service === 'flow')
  if (accounts.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có tài khoản Google Flow',
      fixHint: 'Vào mục Tài khoản để thêm tài khoản Flow và đăng nhập Google.'
    })
  }
  const session = await openAccountSession(accounts[0]!.id, { hidden: false })
  const page = await openTab(session, settings.flowUrl || 'https://labs.google/fx/vi/tools/flow')
  try {
    await waitFor<boolean>(page, `document.body && document.body.innerText.trim().length > 200`, {
      timeoutMs: 45_000,
      description: 'trang Google Flow'
    })
    const state = await flowState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Google trong phiên Chrome của Flow',
        fixHint: 'Vào Tài khoản, bấm "Mở Chrome thường" để đăng nhập Google rồi thử lại.'
      })
    }
    await ensureProject(page)
    const labels = await readFlowModelLabels(page)
    const models: FlowModelOption[] = labels.map((label) => ({ id: modelSlug(label), label }))
    const known = new Set(FLOW_MODELS.map((item) => modelWant(item.label)))
    const newModels = models.filter((item) => !known.has(modelWant(item.label)))
    logger.info('flow', 'Đã kiểm tra model Flow', { models: models.length, newModels: newModels.length })
    return { models, current: settings.flowModel, newModels }
  } finally {
    closeTab(page)
  }
}

/** Xác nhận Bước 3 xong: đánh dấu bước, đóng tab Flow. */
export function confirmFlowStep(projectId: string): void {
  const scenes = projectScenes(projectId)
  const done = scenes.filter((scene) => scene.flowStatus === 'xong')
  if (done.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có cảnh nào tạo ảnh Flow xong',
      fixHint: 'Bấm "Chạy tất cả" hoặc chạy từng cảnh trước.'
    })
  }
  closeFlowTabs()
  completeStep(projectId, 3, 4)
}

export function resetFlowScene(sceneId: string): void {
  const page = flowTabs.get(sceneId)
  if (page) {
    closeTab(page)
    flowTabs.delete(sceneId)
  }
  resetSceneFlow(sceneId)
}

/** Người dùng chọn một ảnh Flow làm ảnh chính của cảnh; đóng tab Flow của cảnh đó để nhẹ máy. */
export function chooseFlowImage(sceneId: string, imageIndex: number): Scene | null {
  const updated = chooseSceneFlowImage(sceneId, imageIndex)
  closeFlowSceneTab(sceneId)
  return updated
}
