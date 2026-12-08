import fs from 'node:fs'
import path from 'node:path'
import type { BrowserSessionInfo, FlowImage, FlowProgress, FlowRunInput, FlowStatus, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { getAllSettings } from './settings'
import { getProjectById, completeStep } from './projects'
import { projectScenes, saveSceneFlow, resetSceneFlow, chooseSceneFlowImage } from './scenes'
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
  const nodes = Array.from(document.querySelectorAll('button,[role="button"],a,label,[role="switch"],[role="checkbox"],input[type="checkbox"]'));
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

async function ensureProject(page: BrowserPage): Promise<void> {
  const state = await flowState(page)
  if (state.loginPage) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa đăng nhập Google trong phiên Chrome của Flow',
      fixHint: 'Vào Tài khoản, bấm “Mở Chrome thường” để đăng nhập Google rồi thử lại.'
    })
  }
  if (state.notFound) {
    const back = await clickText(page, ['quay lại dự án', 'quay lai du an', 'back to project', 'quay lại'])
    if (back) {
      await delay(2500)
    }
  }
  const created = await clickText(page, ['dự án mới', 'du an moi', 'new project', 'tạo dự án', 'create project'])
  if (created) {
    await delay(2500)
  }
}

async function ensureFileInput(page: BrowserPage): Promise<void> {
  const has = await evaluate<boolean>(page, `Boolean(document.querySelector('input[type="file"]'))`).catch(() => false)
  if (has) return
  await clickText(page, ['tải ảnh lên', 'tai anh len', 'upload', 'thêm ảnh', 'them anh', 'add image', 'image', 'ảnh', 'anh'])
  await delay(1200)
}

async function turnOffDefaultAgent(page: BrowserPage): Promise<void> {
  await evaluate<boolean>(
    page,
    `(() => { ${HELPERS};
      const nodes = Array.from(document.querySelectorAll('[role="switch"],[role="checkbox"],input[type="checkbox"]'));
      for (const node of nodes) {
        if (!seen(node)) continue;
        const on = node.getAttribute('aria-checked') === 'true' || node.checked === true;
        if (!on) continue;
        const container = node.closest('label,div,section') || node.parentElement;
        const text = norm((container && container.innerText) || '') + ' ' + labelOf(node);
        if (/(tac nhan|agent|dieu huong|assistant)/.test(text)) {
          node.click();
          return true;
        }
      }
      return false;
    })()`
  ).catch(() => false)
}

async function choosePortrait(page: BrowserPage): Promise<void> {
  await clickText(page, ['tỉ lệ', 'ty le', 'aspect ratio', 'khung hình', 'khung hinh', 'ratio'])
  await delay(700)
  const chosen = await clickText(page, ['9:16', '9 / 16', 'dọc', 'doc', 'portrait', '925 x 1650', '1080 x 1920'])
  if (!chosen) {
    // Một số giao diện đặt sẵn 9:16; không chặn nếu không thấy nút.
    logger.info('flow', 'Không thấy nút chọn tỉ lệ 9:16, tiếp tục với mặc định')
  }
  await delay(400)
}

async function chooseFour(page: BrowserPage): Promise<void> {
  await clickText(page, ['x4', 'x 4', '4 ảnh', '4 anh', '4 images', 'bốn ảnh', 'bon anh'])
  await delay(400)
}

async function clickGenerate(page: BrowserPage): Promise<void> {
  const clicked = await clickText(page, ['tạo ảnh', 'tao anh', 'generate', 'tạo video', 'tao video', 'chạy', 'chay', 'gửi', 'gui'])
  if (!clicked) {
    const submitted = await evaluate<boolean>(
      page,
      `(() => {
        const button = document.querySelector('button[type="submit"]');
        if (!button || button.disabled) return false;
        button.click();
        return true;
      })()`
    )
    if (!submitted) throw pageError('Không bấm được nút tạo ảnh', 'Hãy nhìn cửa sổ Flow và bấm nút tạo ảnh một lần, sau đó quay lại chạy lại.')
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
        // Lấy ảnh nét nhất trong srcset để tải về bản ~2K thay vì ảnh thu nhỏ.
        let bestSrc = src;
        let bestWidth = img.naturalWidth || 0;
        const srcset = img.getAttribute('srcset') || '';
        for (const part of srcset.split(',')) {
          const [candidate, size] = part.trim().split(/\\s+/);
          if (!candidate) continue;
          const width = size ? Number(String(size).replace(/\\D/g, '')) : 0;
          if (width && width > bestWidth) {
            bestWidth = width;
            bestSrc = candidate;
          }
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
    `Array.from(document.querySelectorAll('img')).map((img) => (img.currentSrc || img.src || '')).filter(Boolean).slice(-40)`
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
    const pending = images.filter((image) => image.percent !== null && image.percent < 100)
    if (images.length >= 4 && pending.length === 0) return images.slice(0, 4)
    if (images.length >= 4 && images.length === lastCount) return images.slice(0, 4)
    lastCount = images.length
    await delay(2500)
  }
  const final = await listResultImages(page, baseline).catch(() => [])
  if (final.length > 0) return final.slice(0, 4)
  throw pageError('Flow chưa trả ảnh', 'Mở cửa sổ Chrome, xem Flow có báo lỗi hoặc còn đang tạo ảnh không.')
}

function filesForScene(projectId: string, scene: Scene): string[] {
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
  const dir = path.join(project.projectDir, '05_anh_flow', `canh_${String(scene.idx).padStart(2, '0')}`)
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
        return /(lam lai|tạo lại|tao lai|regenerate|retry|recreate|arrow)/.test(text);
      });
      let best = null;
      let bestDistance = Infinity;
      for (const button of buttons) {
        const b = button.getBoundingClientRect();
        const distance = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy);
        if (distance < bestDistance) { best = button; bestDistance = distance; }
      }
      if (best && bestDistance < 420) {
        best.click();
        return true;
      }
      return false;
    })()`
  ).catch(() => false)
}

async function runSceneFlow(projectId: string, scene: Scene): Promise<FlowImage[]> {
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
  const session: BrowserSessionInfo = await openAccountSession(accounts[0]!.id)
  const page = await openTab(session, settings.flowUrl || 'https://labs.google/fx/vi/tools/flow')
  flowTabs.set(scene.id, page)

  try {
    await waitFor<boolean>(page, `document.body && document.body.innerText.trim().length > 200`, {
      timeoutMs: 45_000,
      description: 'trang Google Flow'
    })
    const state = await flowState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Google trong phiên Chrome của Flow',
        fixHint: 'Vào Tài khoản, bấm “Mở Chrome thường” để đăng nhập Google rồi thử lại.'
      })
    }
    await ensureProject(page)
    await ensureFileInput(page)
    const baseline = await snapshotSources(page)
    await uploadFiles(page, files)
    await delay(2500)
    await turnOffDefaultAgent(page)
    await choosePortrait(page)
    await chooseFour(page)
    const typed = await setPageText(page, prompt)
    if (!typed) {
      throw pageError('Không nhập được prompt cho Flow', 'Bấm vào ô mô tả trên cửa sổ Flow một lần rồi chạy lại.')
    }
    await delay(500)
    await clickGenerate(page)
    report(projectId, scene.id, 'dang_chay', 'Flow đang tạo 4 ảnh...', [], 0)
    const results = await waitForResults(page, baseline, (images) => {
      const percent = images.length >= 4 ? null : Math.round((images.length / 4) * 100)
      report(projectId, scene.id, 'dang_chay', 'Flow đang tạo ảnh...', [], percent)
    })
    const saved = await saveResults(projectId, scene, results)
    return saved
  } finally {
    // Giữ tab Flow mở để người dùng bấm “làm lại” không cần tải ảnh lại.
  }
}

/** Chạy Flow cho một cảnh. Giữ tab lại để bấm “làm lại” không cần tải ảnh lại. */
export async function runFlowScene(input: FlowRunInput): Promise<FlowImage[]> {
  const project = getProjectById(input.projectId)
  const scene = projectScenes(input.projectId).find((item) => item.id === input.sceneId)
  if (!scene) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy cảnh này trong dự án' })
  }
  saveSceneFlow(scene.id, 'dang_chay', [], 'Đang chạy Flow...')
  report(project.id, scene.id, 'dang_chay', 'Đang mở Google Flow...', [], 0)
  try {
    let images: FlowImage[]
    if (input.rerun && input.imageIndex !== undefined && flowTabs.has(scene.id)) {
      const page = currentPageFor(scene.id)
      const clicked = await rerunImageInTab(page, input.imageIndex)
      if (!clicked) throw pageError('Không bấm được nút làm lại trên ảnh', 'Bấm mũi tên làm lại ngay trên ảnh trong cửa sổ Flow rồi thử lại.')
      report(project.id, scene.id, 'dang_chay', 'Đang làm lại ảnh...', [], 0)
      await delay(2500)
      const baseline: string[] = []
      const results = await waitForResults(page, baseline, () => undefined)
      images = await saveResults(project.id, scene, results)
    } else {
      if (flowTabs.has(scene.id)) {
        closeTab(flowTabs.get(scene.id)!)
        flowTabs.delete(scene.id)
      }
      images = await runSceneFlow(project.id, scene)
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

/** Chạy tất cả cảnh còn thiếu, tối đa 4 tab Flow cùng lúc. */
export async function runFlowAll(projectId: string): Promise<{ done: number; failed: number; errors: string[] }> {
  const project = getProjectById(projectId)
  if (!project.orderLocked) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa khoá thứ tự cảnh',
      fixHint: 'Quay lại Bước 1 để khoá thứ tự trước khi chạy Flow.'
    })
  }
  const scenes = projectScenes(projectId)
  const queue = scenes.filter((scene) => scene.flowStatus !== 'xong')
  if (queue.length === 0) return { done: 0, failed: 0, errors: [] }

  const limit = Math.min(4, Math.max(1, getAllSettings().flowMaxTabs || 4))
  let cursor = 0
  let done = 0
  let failed = 0
  const errors: string[] = []

  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor
      cursor += 1
      const scene = queue[index]
      if (!scene) return
      try {
        await runFlowScene({ projectId, sceneId: scene.id })
        done += 1
      } catch (error) {
        failed += 1
        errors.push(error instanceof FoodToolError ? error.appError.messageVi : String(error))
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, () => worker()))
  logger.info('flow', 'Chạy tất cả Flow xong', { projectId, done, failed })
  return { done, failed, errors }
}

export function closeFlowTabs(): void {
  for (const page of flowTabs.values()) closeTab(page)
  flowTabs.clear()
}

/** Xác nhận Bước 3 xong: đánh dấu bước, đóng toàn bộ tab Flow để nhẹ máy. */
export function confirmFlowStep(projectId: string): void {
  const scenes = projectScenes(projectId)
  const done = scenes.filter((scene) => scene.flowStatus === 'xong')
  if (done.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có cảnh nào tạo ảnh Flow xong',
      fixHint: 'Bấm “Chạy tất cả” hoặc chạy từng cảnh trước.'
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

/** Người dùng chọn một trong 4 ảnh Flow làm ảnh chính của cảnh. */
export function chooseFlowImage(sceneId: string, imageIndex: number): Scene | null {
  return chooseSceneFlowImage(sceneId, imageIndex)
}
