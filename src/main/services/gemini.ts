import fs from 'node:fs'
import type { GeminiProgress, GeminiRunResult, Project, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { validateGemUrl } from '@shared/gem'
import { parseGemResponse, type GemRow } from '@shared/gem-table'
import { getAllSettings } from './settings'
import { getProjectById, setGemState, completeStep } from './projects'
import { listScenes, saveSceneGem, setSceneProductImage, projectScenes } from './scenes'
import { getSkill, listSkills } from './skills'
import { openServiceTab, closeTab, navigate, evaluate, waitFor, uploadFiles, delay, type BrowserPage } from './browserPage'
import { emitToWindows } from './events'
import { logger } from './logger'

const COMPOSER_SELECTOR =
  'rich-textarea div[contenteditable="true"], div[contenteditable="true"][role="textbox"], div.ql-editor[contenteditable="true"], textarea'

function emit(projectId: string, state: GeminiProgress['state'], message: string, sceneIndex: number, total: number): void {
  const progress: GeminiProgress = { projectId, state, message, sceneIndex, total }
  emitToWindows(IPC.geminiEvent, progress)
}

function resolveGemUrl(project: Project, skillId?: string | null): { url: string; accountId: string | null; skillName: string } {
  const settings = getAllSettings()
  const wanted = skillId ?? project.templateId
  if (wanted) {
    const skill = getSkill(wanted)
    if (skill.gemUrl) {
      const check = validateGemUrl(skill.gemUrl)
      if (check.ok) return { url: skill.gemUrl.trim(), accountId: skill.accountId, skillName: skill.name }
    }
  }
  const withUrl = listSkills().filter((skill) => {
    if (!skill.gemUrl) return false
    return validateGemUrl(skill.gemUrl).ok
  })
  if (withUrl.length > 0) {
    const skill = withUrl[0]!
    return { url: skill.gemUrl!.trim(), accountId: skill.accountId, skillName: skill.name }
  }
  if (settings.gemUrl && validateGemUrl(settings.gemUrl).ok) {
    return { url: settings.gemUrl.trim(), accountId: null, skillName: 'Gem trong Cài đặt' }
  }
  throw new FoodToolError('UNKNOWN', {
    messageVi: 'Chưa có link Gem để chạy Bước 2',
    fixHint: 'Vào mục Kỹ năng, mở một kỹ năng và dán link Gem (dạng gemini.google.com/gem/...).'
  })
}

async function currentState(page: BrowserPage): Promise<{
  href: string
  hasComposer: boolean
  loginPage: boolean
  bodyText: string
}> {
  return evaluate<{ href: string; hasComposer: boolean; loginPage: boolean; bodyText: string }>(
    page,
    `(() => {
      const body = document.body && document.body.innerText ? document.body.innerText : ''
      const composer = document.querySelector(${JSON.stringify(COMPOSER_SELECTOR)})
      const visible = (el) => {
        if (!el) return false
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      }
      const href = location.href
      const loginPage = /accounts\\.google\\.com|\\/signin/i.test(href) ||
        (!composer && /(đăng nhập|sign in|login)/i.test(body.slice(0, 1200)))
      return { href, hasComposer: visible(composer), loginPage, bodyText: body.slice(0, 2000) }
    })()`
  )
}

async function waitForComposer(page: BrowserPage): Promise<void> {
  await waitFor<boolean>(page, `(() => {
    const el = document.querySelector(${JSON.stringify(COMPOSER_SELECTOR)})
    if (!el) return false
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  })()`, { timeoutMs: 45_000, description: 'ô nhập câu lệnh của Gemini' })
}

async function fillComposer(page: BrowserPage, text: string): Promise<void> {
  const ok = await evaluate<boolean>(
    page,
    `(() => {
      const candidates = Array.from(document.querySelectorAll(${JSON.stringify(COMPOSER_SELECTOR)}))
      const editor = candidates.filter((el) => {
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      }).pop()
      if (!editor) return false
      editor.focus()
      if (editor.tagName === 'TEXTAREA') {
        const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
        descriptor.set.call(editor, ${JSON.stringify(text)})
        editor.dispatchEvent(new Event('input', { bubbles: true }))
      } else {
        const range = document.createRange()
        range.selectNodeContents(editor)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        document.execCommand('insertText', false, ${JSON.stringify(text)})
      }
      editor.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  if (!ok) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Không nhập được câu lệnh vào Gemini',
      fixHint: 'Bấm vào ô nhập câu lệnh trên cửa sổ Chrome một lần rồi thử lại.'
    })
  }
  await delay(600)
}

async function sendComposer(page: BrowserPage): Promise<void> {
  const clicked = await evaluate<boolean>(
    page,
    `(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => {
        const label = ((item.getAttribute('aria-label') || '') + ' ' + (item.innerText || '') + ' ' + (item.getAttribute('data-test-id') || '')).toLowerCase()
        return /send|gửi|gui/.test(label) && !item.disabled
      })
      const iconButton = document.querySelector('[data-test-id="send-button"], button[aria-label*="Send"], button[aria-label*="Gửi"]')
      const target = button || iconButton
      if (!target) return false
      target.click()
      return true
    })()`
  )
  if (clicked) return
  await evaluate<boolean>(page, `(() => {
    const candidates = Array.from(document.querySelectorAll(${JSON.stringify(COMPOSER_SELECTOR)}))
    const editor = candidates.filter((el) => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }).pop()
    if (editor) editor.focus()
    return Boolean(editor)
  })()`)
  await page.cdp.send(
    'Input.dispatchKeyEvent',
    { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 },
    page.sessionId
  )
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 }, page.sessionId)
}

interface GeminiAnswer {
  text: string
  tableText: string
  busy: boolean
}

async function readAnswer(page: BrowserPage): Promise<GeminiAnswer> {
  return evaluate<GeminiAnswer>(
    page,
    `(() => {
      const roots = Array.from(document.querySelectorAll('model-response .markdown, model-response message-content, .model-response-text, .response-content, .markdown'))
        .filter((el) => el && el.innerText && el.innerText.trim().length > 0)
      const root = roots.length > 0 ? roots[roots.length - 1] : null
      const tableScope = root || document
      const tables = Array.from(tableScope.querySelectorAll('table'))
      const tableText = tables.map((table) => Array.from(table.rows).map((row) =>
        '| ' + Array.from(row.cells).map((cell) => (cell.innerText || '').replace(/\\s+/g, ' ').trim()).join(' | ') + ' |'
      ).join('\\n')).join('\\n')
      const text = root ? root.innerText : (document.body ? document.body.innerText.slice(-6000) : '')
      const body = document.body ? document.body.innerText : ''
      const busy = /(đang tạo|đang viết|đang xử lý|generating|thinking|stop response|dừng phản hồi)/i.test(body.slice(-1500)) ||
        Boolean(document.querySelector('button[aria-label*="Stop"], button[aria-label*="Dừng"], .thinking-indicator'))
      return { text: text.slice(0, 20000), tableText, busy }
    })()`
  )
}

async function waitForAnswer(page: BrowserPage, timeoutMs: number): Promise<{ answer: GeminiAnswer; rows: GemRow[] }> {
  const deadline = Date.now() + timeoutMs
  let best: { answer: GeminiAnswer; rows: GemRow[] } | null = null
  let lastText = ''
  let stableCount = 0
  while (Date.now() < deadline) {
    const answer = await readAnswer(page).catch(() => null)
    if (answer) {
      const parsed = parseGemResponse(answer.tableText ? `${answer.tableText}\n${answer.text}` : answer.text)
      if (parsed.rows.length > 0) {
        const same = answer.text === lastText
        stableCount = same ? stableCount + 1 : 0
        lastText = answer.text
        best = { answer, rows: parsed.rows }
        if (!answer.busy && stableCount >= 1) return best
      }
    }
    await delay(1500)
  }
  if (best) return best
  throw new FoodToolError('UNKNOWN', {
    messageVi: 'Gem chưa trả về bảng cảnh',
    fixHint: 'Mở cửa sổ Chrome đang chạy, kiểm tra Gem đã trả lời chưa. Bạn có thể bấm chạy lại sau.'
  })
}

function productImageForRow(row: GemRow, byIdx: Map<number, Scene>): string | null {
  for (const imageNo of row.images) {
    const scene = byIdx.get(imageNo)
    if (scene?.thumbPath && fs.existsSync(scene.thumbPath)) return scene.thumbPath
  }
  return null
}

function applyRows(projectId: string, rows: GemRow[]): { updated: number; missing: number } {
  const scenes = listScenes(projectId)
  const byIdx = new Map(scenes.map((scene) => [scene.idx, scene]))
  let updated = 0
  for (const row of rows) {
    const scene = byIdx.get(row.sceneNo)
    if (!scene) continue
    const prompt = row.prompt ?? row.name ?? null
    saveSceneGem(scene.id, prompt, row.images)
    const productImage = productImageForRow(row, byIdx)
    setSceneProductImage(scene.id, productImage)
    updated += 1
  }
  return { updated, missing: Math.max(0, scenes.length - updated) }
}

/**
 * Chạy Bước 2: mở Gem trong Chrome riêng, tải toàn bộ ảnh cảnh theo đúng thứ tự,
 * gửi câu lệnh bắt đầu, đọc bảng Gem trả về rồi lưu prompt + ảnh đính kèm.
 */
export async function runGeminiStep(projectId: string, skillId?: string | null): Promise<GeminiRunResult> {
  const project = getProjectById(projectId)
  const scenes = listScenes(projectId)
  if (scenes.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có cảnh nào để chạy Bước 2',
      fixHint: 'Quay lại Bước 1 để lấy cảnh trước.'
    })
  }
  if (!project.orderLocked) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa khoá thứ tự cảnh',
      fixHint: 'Vào Bước 1, bấm “Khoá thứ tự” để cố định đúng thứ tự 1..n.'
    })
  }
  const missingThumbs = scenes.filter((scene) => !scene.thumbPath || !fs.existsSync(scene.thumbPath))
  if (missingThumbs.length > 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Thiếu ảnh của ${missingThumbs.length} cảnh`,
      fixHint: 'Vào Bước 1 chạy lại “Lấy cảnh” để tạo đủ ảnh xem trước.'
    })
  }

  const gem = resolveGemUrl(project, skillId)
  const command = (getAllSettings().geminiStartCommand || 'bắt đầu làm').trim()

  setGemState(projectId, 'dang_chay', 'Đang mở Gem và tải ảnh...')
  emit(projectId, 'dang_chay', 'Đang mở Gem và tải ảnh...', 0, scenes.length)

  let page: BrowserPage | null = null
  try {
    const opened = await openServiceTab('gemini', gem.url, gem.accountId)
    page = opened.page
    const state = await currentState(page)
    if (state.loginPage) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Chưa đăng nhập Google trong phiên Chrome này',
        fixHint: 'Vào Tài khoản, bấm “Mở Chrome thường” để đăng nhập Google rồi thử lại.'
      })
    }
    await navigate(page, gem.url)
    await waitForComposer(page)

    emit(projectId, 'dang_chay', `Đang tải ${scenes.length} ảnh lên Gem...`, 0, scenes.length)
    const files = scenes.map((scene) => scene.thumbPath!).filter((file) => fs.existsSync(file))
    const uploaded = await uploadFiles(page, files)
    await delay(2500)
    emit(projectId, 'dang_chay', `Đã tải ${uploaded} ảnh. Đang gửi “${command}”...`, 0, scenes.length)

    await fillComposer(page, command)
    await sendComposer(page)
    emit(projectId, 'dang_chay', 'Gem đang đọc ảnh và viết prompt...', 0, scenes.length)

    const { rows } = await waitForAnswer(page, 240_000)
    const { updated, missing } = applyRows(projectId, rows)
    if (updated === 0) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Gem có trả lời nhưng chưa đọc được bảng cảnh',
        fixHint: 'Mở cửa sổ Chrome để xem câu trả lời. Nếu Gem dùng bảng khác mẫu, hãy chỉnh kỹ năng cho đúng 3 cột Cảnh / Tên cảnh / Đính ảnh.'
      })
    }
    const summary =
      missing > 0
        ? `Đã đọc ${updated}/${scenes.length} cảnh. Còn ${missing} cảnh chưa thấy trong bảng Gem.`
        : `Đã đọc đủ ${updated} cảnh từ Gem.`
    setGemState(projectId, 'cho_xac_nhan', summary)
    emit(projectId, 'cho_xac_nhan', summary, updated, scenes.length)
    logger.info('gemini', 'Đã đọc bảng Gem', { projectId, updated, missing, rows: rows.length })
    return { project: getProjectById(projectId), scenes: projectScenes(projectId), message: summary }
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : 'Không chạy được Bước 2'
    setGemState(projectId, 'loi', message)
    emit(projectId, 'loi', message, 0, scenes.length)
    throw error
  } finally {
    if (page) closeTab(page)
  }
}

/** Người dùng đã kiểm tra prompt + ảnh ở Bước 2 và bấm xác nhận. */
export function confirmGeminiStep(projectId: string): Project {
  const scenes = listScenes(projectId)
  const ready = scenes.filter((scene) => (scene.gemPrompt ?? '').trim().length > 0 || scene.gemImages.length > 0)
  if (ready.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có kết quả Gem để xác nhận',
      fixHint: 'Bấm chạy Bước 2 trước, đợi Gem trả bảng rồi hãy xác nhận.'
    })
  }
  completeStep(projectId, 2, 3)
  setGemState(projectId, 'xong', `Đã xác nhận ${ready.length} cảnh.`)
  emit(projectId, 'xong', `Đã xác nhận ${ready.length} cảnh.`, ready.length, scenes.length)
  return getProjectById(projectId)
}

/** Đường dẫn ảnh tham chiếu của một cảnh ở Bước 1, dùng cho lưới ảnh Bước 3. */
export function referenceThumbs(projectId: string, scene: Scene): string[] {
  const scenes = listScenes(projectId)
  const byIdx = new Map(scenes.map((item) => [item.idx, item]))
  return scene.gemImages
    .map((imageNo) => byIdx.get(imageNo)?.thumbPath ?? null)
    .filter((file): file is string => Boolean(file && fs.existsSync(file)))
}
