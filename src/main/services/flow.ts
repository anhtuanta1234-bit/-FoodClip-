import fs from 'node:fs'
import path from 'node:path'
import type { BrowserSessionInfo, FlowImage, FlowProgress, FlowRunInput, FlowStatus, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import { projectScenes, saveSceneFlow, resetSceneFlow, chooseSceneFlowImage, ensureSceneCombinedSet } from './scenes'
import { listAccounts } from './accounts'
import { openAccountSession } from './chromeSession'
import {
  openTab,
  closeTab,
  evaluate,
  waitFor,
  uploadFiles,
  fetchImage,
  saveDataUrl,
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
      const re = /(da xay ra loi|đã xảy ra lỗi|khong the tao|không thể tạo|khong the hoan tat|không thể hoàn tất|vui long thu lai|vui lòng thử lại|het luot|hết lượt|het credit|hết credit|quota|bi chan|bị chặn|khong duoc phep|không được phép|noi dung vi pham|nội dung vi phạm|that bai|thất bại|something went wrong|error generating|failed to generate)/i;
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

async function clickByAria(page: BrowserPage, patterns: string[]): Promise<boolean> {
  return evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const pats = ${JSON.stringify(patterns)}.map(norm);
    const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="radio"],[role="menuitem"],[role="menuitemradio"]'));
    for (const el of nodes) {
      if (!seen(el)) continue;
      const aria = norm(el.getAttribute('aria-label') || '');
      const text = norm(el.innerText || '');
      if (pats.some((p) => aria.includes(p) || text.includes(p))) { el.click(); return true; }
    }
    return false;
  })()`).catch(() => false)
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
    if (back) await delay(2500)
  }
  // Mở dự án mới theo yêu cầu flow.
  const created = await clickText(page, ['dự án mới', 'du an moi', 'new project', 'tạo dự án', 'create project'])
  if (created) await delay(3000)
}

async function ensureFileInput(page: BrowserPage): Promise<void> {
  const hasInput = async (): Promise<boolean> =>
    evaluate<boolean>(page, `Boolean(document.querySelector('input[type="file"]'))`).catch(() => false)

  if (await hasInput()) return

  // Bấm nút "+" / "Thêm thành phần" ở thanh nhập câu lệnh của Flow.
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="button"],label')).filter(seen);
    const add = nodes.find((el) => /(them thanh phan|thêm thành phần|tai anh len|tải ảnh lên|them anh|thêm ảnh|upload|add image|attach)/.test(labelOf(el))) ||
      nodes.find((el) => {
        const aria = norm(el.getAttribute('aria-label') || '');
        return /(them|thêm)/.test(aria) && !/(du an|dự án|moi|mới)/.test(aria);
      });
    if (add) { add.click(); return true; }
    return false;
  })()`).catch(() => false)
  await delay(900)
  if (await hasInput()) return

  // Menu vừa mở: chọn mục tải ảnh lên.
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="option"],[role="button"],label,li,div')).filter(seen);
    const option = nodes.find((el) => {
      const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (text.length > 40) return false;
      return /(tai anh len|tải ảnh lên|tai hinh anh|tải hình ảnh|tai tep|tải tệp|tai len tu may|tải lên từ máy|upload image|from device|tu thiet bi)/.test(text);
    });
    if (option) { option.click(); return true; }
    return false;
  })()`).catch(() => false)
  await delay(1200)

  // Lần cuối: thử click mọi nút có nhãn tải ảnh.
  if (!(await hasInput())) {
    await clickByAria(page, ['tải ảnh lên', 'tai anh len', 'tải lên', 'upload', 'thêm ảnh'])
    await delay(1000)
  }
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
    const bodyText = norm(document.body ? document.body.innerText : '');
    // Bảng thông số đang mở sẵn thì không bấm lại (bấm lại sẽ đóng).
    if (/cap do tu duy|qua trinh tao se ton|hinh anh\\s+video/.test(bodyText)) return false;
    const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
    const chips = nodes.filter((el) => /nano banana/i.test(labelOf(el)));
    if (chips.length > 0) {
      chips.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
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
  if (opened) await delay(1100)
}

async function closeSettings(page: BrowserPage): Promise<void> {
  await evaluate<boolean>(
    page,
    `(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    })()`
  ).catch(() => false)
  await delay(350)
}

async function choosePortrait(page: BrowserPage): Promise<void> {
  // Mặc định Flow để 16:9 -> mở dropdown tỷ lệ và chọn 9:16.
  await openSettings(page)
  const openedRatio = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="button"],[role="combobox"]')).filter(seen);
    const ratios = nodes.filter((el) => {
      const aria = norm(el.getAttribute('aria-label') || '');
      const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      return /ty le khung hinh|aspect ratio/.test(aria) || /^(16:9|9:16|3:4|4:3|1:1)$/.test(text);
    });
    ratios.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const ratio = ratios[0];
    if (ratio) { ratio.click(); return true; }
    return false;
  })()`).catch(() => false)
  if (openedRatio) await delay(800)
  const chosen = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitemradio"],[role="radio"],[role="option"],[role="menuitem"],button,[role="button"]'));
    for (const el of nodes) {
      if (!seen(el)) continue;
      const text = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      const aria = norm(el.getAttribute('aria-label') || '');
      if (text.startsWith('9:16') || aria.includes('9:16')) { el.click(); return true; }
    }
    return false;
  })()`).catch(() => false)
  if (!chosen) {
    // Fallback cũ.
    await clickText(page, ['9:16', '9 / 16', 'dọc', 'doc', 'portrait'])
  }
  await delay(500)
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
  await delay(400)
}

async function chooseModel(page: BrowserPage, model: '2.1' | '3'): Promise<void> {
  // Mở bảng thông số rồi mở dropdown model trong bảng.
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
      `(() => /nano banana 2 lite/i.test(document.body ? document.body.innerText : ''))()`
    ).catch(() => false)

  const opened = await clickTopChip()
  if (opened) await delay(800)
  if (!(await menuVisible())) {
    await clickTopChip()
    await delay(800)
  }

  const want = model === '3' ? 'nano banana 3' : 'nano banana 2.1'
  const picked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const want = ${JSON.stringify(want)};
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"]')).filter(seen);
    const exact = nodes.filter((el) => {
      const t = norm(el.innerText || '').replace(/\\s+/g, ' ').trim();
      return t.includes(want) && !t.includes('lite');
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
    logger.info('flow', 'Không chọn được model Nano Banana, giữ model hiện tại', { model })
  }
  await delay(500)
}

async function clickGenerate(page: BrowserPage): Promise<void> {
  const clicked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="button"]'));
    const blocked = (value) => /du an moi|new project|tac nhan|agent|nano banana|ty le|thu vien|library/.test(value);
    for (const el of nodes) {
      if (!seen(el)) continue;
      const aria = norm(el.getAttribute('aria-label') || '');
      const text = labelOf(el);
      if (blocked(aria) || blocked(text)) continue;
      if (/bat dau tao|gui cau lenh|gui lenh|generate|tao anh/.test(aria) || /arrow_forward|sender|send/.test(aria)) {
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        el.click();
        return true;
      }
    }
    // Nút gửi thường là nút cuối cùng còn bật ở thanh nhập câu lệnh.
    const tail = nodes.filter((el) => seen(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
    const send = tail[tail.length - 1];
    if (send) { send.click(); return true; }
    return clickText(['tạo ảnh', 'tao anh', 'generate']);
  })()`).catch(() => false)
  if (!clicked) {
    throw pageError('Không bấm được nút tạo ảnh', 'Hãy nhấn cửa sổ Flow và bấm nút tạo ảnh một lần, sau đó quay lại chạy lại.')
  }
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
  onProgress: (images: ResultImage[]) => void
): Promise<ResultImage[]> {
  const timeoutMs = 300_000
  const deadline = Date.now() + timeoutMs
  let lastCount = 0
  while (Date.now() < deadline) {
    const images = await listResultImages(page, baseline).catch(() => [])
    if (images.length > 0) onProgress(images)
    if (images.length === 0) {
      // Flow báo lỗi trên trang (hết lượt, nội dung bị chặn...) thì dừng ngay và báo về tool.
      const flowError = await readFlowError(page)
      if (flowError) {
        throw new FoodToolError(flowErrorCode(flowError), {
          messageVi: `Flow báo lỗi: ${flowError}`,
          fixHint: 'Mở Chrome xem tab Flow để xử lý rồi bấm chạy lại.'
        })
      }
    }
    const pending = images.filter((image) => image.percent !== null && image.percent < 100)
    if (images.length >= 1 && pending.length === 0) return images.slice(0, 4)
    if (images.length >= 4 && images.length === lastCount) return images.slice(0, 4)
    lastCount = images.length
    await delay(2500)
  }
  const final = await listResultImages(page, baseline).catch(() => [])
  if (final.length > 0) return final.slice(0, 4)
  const flowError = await readFlowError(page)
  throw pageError(
    flowError ? `Flow báo lỗi: ${flowError}` : 'Flow chưa trả ảnh',
    'Mở cửa sổ Chrome, xem Flow có báo lỗi hoặc còn đang tạo ảnh không.'
  )
}

async function tryDownload2K(page: BrowserPage, imageIndex: number): Promise<void> {
  // Best-effort: bấm nút tải xuống trên ảnh kết quả và chọn 2K nếu có menu.
  const clicked = await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const images = Array.from(document.querySelectorAll('img')).filter((img) => seen(img) && img.naturalWidth >= 220);
    const target = images[Math.max(0, ${imageIndex})] || images[images.length - 1];
    if (!target) return false;
    const rect = target.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const buttons = Array.from(document.querySelectorAll('button,[role="button"]')).filter((button) => {
      if (!seen(button)) return false;
      const t = labelOf(button);
      return /(tai xuong|download|save|2k|upscale)/.test(t);
    });
    let best = null; let bestD = Infinity;
    for (const b of buttons) {
      const br = b.getBoundingClientRect();
      const d = Math.hypot(br.left + br.width/2 - cx, br.top + br.height/2 - cy);
      if (d < bestD) { best = b; bestD = d; }
    }
    if (best && bestD < 500) { best.click(); return true; }
    return false;
  })()`).catch(() => false)
  if (!clicked) return
  await delay(1200)
  await evaluate<boolean>(page, `(() => {
    ${HELPERS}
    const nodes = Array.from(document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"],button'));
    for (const el of nodes) {
      if (!seen(el)) continue;
      const t = norm(el.innerText || '') + ' ' + norm(el.getAttribute('aria-label') || '');
      if (/2k|2048|tải xuống 2k|download 2k/.test(t)) { el.click(); return true; }
    }
    return false;
  })()`).catch(() => false)
  await delay(1000)
}

function filesForScene(projectId: string, scene: Scene): string[] {
  // Bước 2 đã lưu bộ ảnh kết hợp vào _anhtamkethop; Bước 3 lấy đúng bộ đó tải lên Flow.
  const combined = ensureSceneCombinedSet(projectId, scene)
  if (combined.length > 0) return combined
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

async function saveResults(
  projectId: string,
  scene: Scene,
  images: ResultImage[]
): Promise<FlowImage[]> {
  const project = getProjectById(projectId)
  const dir = path.join(project.projectDir, '_anhtam2K', `canh_${String(scene.idx).padStart(2, '0')}`)
  fs.mkdirSync(dir, { recursive: true })
  const saved: FlowImage[] = []
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index]!
    const target = path.join(dir, `flow_${index + 1}.png`)
    const fetched = await fetchImage(currentPageFor(scene.id), image.src).catch(() => null)
    if (fetched) {
      const finalPath = saveDataUrl(fetched.dataUrl, target)
      saved.push({
        path: finalPath,
        url: mediaUrlFor(finalPath),
        percent: 100,
        chosen: index === 0
      })
    } else {
      saved.push({ path: null, url: image.src, percent: image.percent, chosen: index === 0 })
    }
  }
  return saved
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
  const session: BrowserSessionInfo = sharedSession ?? (await openAccountSession(accounts[0]!.id))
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

    report(projectId, scene.id, 'dang_chay', 'Đang tải ảnh kết hợp của cảnh lên Flow...', [], 0)
    await ensureFileInput(page)
    const baseline = await snapshotSources(page)
    await uploadFiles(page, files)
    await delay(2500)

    report(projectId, scene.id, 'dang_chay', 'Đang dán prompt...', [], 0)
    const typed = await setPageText(page, prompt)
    if (!typed) {
      throw pageError('Không nhập được prompt cho Flow', 'Bấm vào ô mô tả trên cửa sổ Flow một lần rồi chạy lại.')
    }
    await delay(500)

    report(projectId, scene.id, 'dang_chay', 'Đang gửi lệnh tạo ảnh...', [], 0)
    await clickGenerate(page)

    report(projectId, scene.id, 'dang_chay', 'Flow đang tạo ảnh...', [], 0)
    const results = await waitForResults(page, baseline, (images) => {
      const percent = images.length > 0 ? (images[0]?.percent ?? Math.round((images.length / 4) * 100)) : 5
      report(projectId, scene.id, 'dang_chay', 'Flow đang tạo ảnh...', [], percent)
    })

    report(projectId, scene.id, 'dang_chay', 'Đang tải ảnh 2K về...', [], Math.max(...results.map((r) => r.percent ?? 0), 95))
    await tryDownload2K(page, 0).catch(() => undefined)

    report(projectId, scene.id, 'dang_chay', 'Đang lưu ảnh về FoodClip...', [], 99)
    const saved = await saveResults(projectId, scene, results)
    return saved
  } catch (error) {
    // Luôn lấy lỗi thật từ trang Flow/console để báo ngược về tool.
    const detail = await flowFailureDetail(page, browserErrors)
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
    // Giữ tab Flow mở để có thể làm lại bằng mũi tên "sử dụng câu lệnh ở trên".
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
  saveSceneFlow(scene.id, 'dang_chay', [], 'Đang chạy Flow...')
  report(project.id, scene.id, 'dang_chay', 'Đang kết nối với Flow...', [], 0)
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
        await delay(2500)
        const results = await waitForResults(page, baseline, (imgs) => {
          const percent = imgs.length > 0 ? (imgs[0]?.percent ?? 50) : 10
          report(project.id, scene.id, 'dang_chay', 'Flow đang tạo lại ảnh...', [], percent)
        })
        await tryDownload2K(page, 0).catch(() => undefined)
        report(project.id, scene.id, 'dang_chay', 'Đang lưu ảnh về FoodClip...', [], 99)
        images = await saveResults(project.id, scene, results)
      }
    } else {
      if (flowTabs.has(scene.id)) {
        closeTab(flowTabs.get(scene.id)!)
        flowTabs.delete(scene.id)
      }
      images = await runSceneFlow(project.id, scene, sharedSession)
    }
    const updated = saveSceneFlow(scene.id, 'xong', images, `Đã tạo ${images.length} ảnh.`)
    if (updated) report(project.id, scene.id, 'xong', `Đã tạo ${images.length} ảnh.`, images, 100)
    return images
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không chạy được Flow'
    saveSceneFlow(scene.id, 'loi', [], message)
    report(project.id, scene.id, 'loi', message, [], null)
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
  const session = await openAccountSession(accounts[0]!.id)

  let done = 0
  let failed = 0
  const errors: string[] = []
  let cursor = 0

  const worker = async (): Promise<void> => {
    while (cursor < queue.length) {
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
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  logger.info('flow', 'Chạy tất cả Flow xong', { projectId, done, failed, maxTabs })
  return { done, failed, errors }
}

export function closeFlowTabs(): void {
  for (const page of flowTabs.values()) closeTab(page)
  flowTabs.clear()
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

/** Người dùng chọn một ảnh Flow làm ảnh chính của cảnh. */
export function chooseFlowImage(sceneId: string, imageIndex: number): Scene | null {
  return chooseSceneFlowImage(sceneId, imageIndex)
}
