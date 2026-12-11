import fs from 'node:fs'
import { clipboard } from 'electron'
import type { GeminiProgress, GeminiRunResult, Project, Scene } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { GEMINI_IMAGE_COMMAND, GEMINI_VIDEO_COMMAND } from '@shared/constants'
import { validateGemUrl } from '@shared/gem'
import { parseGemResponse, matchPromptCard, type GemRow } from '@shared/gem-table'
import { getAllSettings } from './settings'
import { getProjectById, setGemState, setVideoGemState, completeStep } from './projects'
import {
  listScenes,
  saveSceneGem,
  saveScenePromptVideo,
  setSceneProductImage,
  chosenSceneImage,
  projectScenes
} from './scenes'
import { getSkill, listSkills } from './skills'
import { openServiceTab, closeTab, navigate, evaluate, waitFor, uploadFiles, delay, type BrowserPage } from './browserPage'
import { emitToWindows } from './events'
import { logger } from './logger'

type GeminiKind = 'image' | 'video'

const COMPOSER_SELECTOR =
  'rich-textarea div[contenteditable="true"], div[contenteditable="true"][role="textbox"], div.ql-editor[contenteditable="true"], textarea'

function emit(
  projectId: string,
  state: GeminiProgress['state'],
  message: string,
  sceneIndex: number,
  total: number,
  kind: GeminiKind
): void {
  const progress: GeminiProgress = { projectId, state, message, sceneIndex, total, kind }
  emitToWindows(kind === 'video' ? IPC.videoPromptEvent : IPC.geminiEvent, progress)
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
    fixHint: 'Vào mục Kỹ năng, mở một kỹ năng và dán link Gem (dạng https://gemini.google.com/notebook/...).'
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
      const busy = /(đang tạo|đang viết|đang xử lý|generating|thinking|stop response|dừng phản hồi|stop)/i.test(body.slice(-1500)) ||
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
    messageVi: 'Gem chưa trả về bảng cảnh và prompt',
    fixHint: 'Mở cửa sổ Chrome đang chạy để kiểm tra Gem đã trả lời chưa. Nếu Gem trả lời khác mẫu, bấm chạy lại sau khi Gem trả xong.'
  })
}

interface PromptCard {
  index: number
  scene: number | null
  text: string
}

/**
 * Tìm các khung prompt Gem trả về (mỗi khung có nút "Sao chép").
 * Trả về thứ tự từ trên xuống và số cảnh đọc được trong khung (nếu khung có ghi "Cảnh N").
 */
async function collectPromptCards(page: BrowserPage): Promise<PromptCard[]> {
  return evaluate<PromptCard[]>(
    page,
    `(() => {
      const responses = Array.from(document.querySelectorAll('model-response, .model-response-text, .response-content, .markdown'))
        .filter((el) => el && el.innerText && el.innerText.trim().length > 0)
      const lastResponse = responses.length > 0 ? responses[responses.length - 1] : null
      const responseLen = lastResponse ? (lastResponse.innerText || '').length : 0

      const cards = []
      const seenEls = []
      const seenCards = []

      const scan = (root, limitLen) => {
        if (!root) return
        const buttons = Array.from(root.querySelectorAll('button, [role="button"], mat-icon')).filter((el) => {
          const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('fonticon') || '') + ' ' + (el.textContent || '')).toLowerCase()
          if (!/(sao chép|sao chep|copy|content_copy)/.test(label)) return false
          return !/(chia sẻ|share|liên kết|link|tải xuống|download|tạo lại|regenerate|thích|không thích|good|bad|read aloud|nghe)/.test(label)
        })
        buttons.forEach((el) => {
          // Một nút có thể khớp cả <button> lẫn icon bên trong: chỉ nhận một lần.
          if (seenEls.some((prev) => prev === el || prev.contains(el) || el.contains(prev))) return
          seenEls.push(el)
          let card = el.parentElement
          for (let i = 0; i < 8 && card && card !== root; i++) {
            const text = card.innerText || ''
            if (text.trim().length > 80) break
            card = card.parentElement
          }
          if (!card) return
          // Nhiều nút trong cùng một khung thì chỉ lấy khung một lần.
          if (seenCards.some((prev) => prev === card || prev.contains(card) || card.contains(prev))) return
          const text = (card.innerText || '').trim()
          if (text.length < 20) return
          // Bỏ nút "sao chép toàn bộ câu trả lời".
          if (limitLen > 0 && text.length > limitLen * 0.7) return
          // Không bỏ qua khung có cùng phần mở đầu (prompt các cảnh thường giống nhau).
          let scene = null
          const m = text.match(/(?:^|\\n)\\s*(?:\\*\\*|#+\\s*)?(?:cảnh|canh|scene)\\s*#?\\s*(\\d+)\\b/i)
          if (m) scene = Number(m[1])
          if (!scene) {
            const a = text.match(/(?:^|\\n)\\s*(?:\\*\\*|#+\\s*)?(?:ảnh|anh|hinh|image|img)\\s*#?\\s*(\\d+)\\s*[:.)\\-–—]/i)
            if (a) scene = Number(a[1])
          }
          if (!scene) {
            let prev = card.previousElementSibling
            for (let i = 0; i < 3 && prev; i++) {
              const t = prev.innerText || ''
              const pm = t.match(/(?:cảnh|canh|scene)\\s*#?\\s*(\\d+)/i)
              if (pm) { scene = Number(pm[1]); break }
              const pa = t.match(/(?:ảnh|anh|hinh|image|img)\\s*#?\\s*(\\d+)\\s*[:.)\\-–—]/i)
              if (pa) { scene = Number(pa[1]); break }
              prev = prev.previousElementSibling
            }
          }
          const index = cards.length
          seenCards.push(card)
          el.setAttribute('data-fc-copy', String(index))
          cards.push({ index, scene: scene && scene > 0 && scene <= 999 ? scene : null, text })
        })
      }

      // CHỈ lấy khung trong câu trả lời mới nhất. Không quét cả trang để tránh
      // nhặt nhầm prompt của lần chạy cũ (dễ ra sai sản phẩm).
      scan(lastResponse, responseLen)
      return cards
    })()`
  )
}

async function clickCopyButton(page: BrowserPage, index: number): Promise<boolean> {
  return evaluate<boolean>(
    page,
    `(() => {
      const el = document.querySelector('[data-fc-copy="' + ${JSON.stringify(String(index))} + '"]')
      if (!el) return false
      try { el.scrollIntoView({ block: 'center' }) } catch {}
      // Nếu bắt được icon bên trong nút thì bấm chính nút cha cho chắc.
      const target = el.closest('button, [role="button"]') || el
      target.click()
      return true
    })()`
  )
}

function cleanCopiedPrompt(raw: string): string {
  const text = (raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^(?:\*\*|#+\s*)?(?:cảnh|canh|scene)\s*#?\s*\d+\s*[:.)\-–—]*\s*/i, '')
    .replace(/^(?:\*\*|#+\s*)?(?:ảnh|anh|hinh|image|img)\s*#?\s*\d+\s*[:.)\-–—]*\s*/i, '')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim()
      if (!trimmed) return true
      if (/^(?:sao chép|sao chep|copy|content_copy|chỉnh sửa|edit|plaintext|plain text|markdown|arrow_circle\w*)$/i.test(trimmed)) return false
      if (/^[\w .-]+\.(?:webp|png|jpe?g|gif|mp4)$/i.test(trimmed)) return false
      if (/^\d+\s+nguồn\s+khác$/i.test(trimmed)) return false
      const f = trimmed.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
      if (/^(dinh kem(?:\s*anh)?|dinh anh(?:\s*kem)?|anh dinh|anh kem|ten canh|ten|scene name|attach(?:ed)?)\s*[:-]/.test(f)) return false
      return true
    })
    .join('\n')
    .trim()
  return text
}

/**
 * Bấm nút "Sao chép" trong từng khung prompt Gem trả về rồi đọc nội dung vừa sao chép.
 * Nhờ vậy prompt lấy đúng nguyên văn khung của Gem và gán đúng cảnh.
 * Cách xác định cảnh của mỗi khung (theo thứ tự ưu tiên):
 *  1. Khung có ghi "Cảnh N".
 *  2. Khung có nhắc đúng bộ ảnh đính kèm của một cảnh trong bảng ("Đính kèm: Ảnh 7 + Ảnh 2").
 *  3. Khung có chứa "Tên cảnh" của một cảnh trong bảng.
 *  4. Số khung bằng số cảnh thì gán theo đúng thứ tự bảng.
 */
async function readPromptsFromCards(page: BrowserPage, rows: GemRow[]): Promise<Map<number, string>> {
  const result = new Map<number, string>()
  const cards = await collectPromptCards(page).catch(() => [] as PromptCard[])
  if (cards.length === 0) return result

  let lastCopied = ''
  for (const card of cards) {
    const before = card.index === 0 ? '' : lastCopied
    const clicked = await clickCopyButton(page, card.index).catch(() => false)
    if (!clicked) continue
    await delay(450)
    const copiedRaw = (await clipboard.readText()) ?? ''
    const copied = String(copiedRaw).trim()
    lastCopied = copied
    // Nút sao chép lấy đúng nguyên văn khung prompt; nếu nút chưa kịp ghi clipboard thì dùng nội dung khung.
    const fromClipboard = copied.length > 0 && copied !== before
    const rawText = fromClipboard ? copied : card.text
    const text = cleanCopiedPrompt(rawText)
    if (text.length < 10 || /^https?:\/\//i.test(text)) continue
    // Bỏ qua nếu "sao chép" trả về cả bảng chứ không phải một prompt.
    const tableLines = rawText.split('\n').filter((line) => line.trim().startsWith('|')).length
    if (tableLines >= 3) continue
    // Tránh nhận nhầm khung chỉ chứa tên file/rác
    const nonMeta = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !/^[\w .-]+\.(?:webp|png|jpe?g|gif|mp4)$/i.test(line))
    if (nonMeta.length === 0) continue
    const scene = matchPromptCard({ index: card.index, scene: card.scene, text: rawText }, rows, cards.length)
    if (!scene || scene < 1) continue
    const existing = result.get(scene)
    if (!existing || existing.length < text.length) result.set(scene, text)
  }
  return result
}

function productImageForRow(row: GemRow, byIdx: Map<number, Scene>): string | null {
  for (const imageNo of row.images) {
    const scene = byIdx.get(imageNo)
    if (scene?.thumbPath && fs.existsSync(scene.thumbPath)) return scene.thumbPath
  }
  return null
}

function applyRows(projectId: string, rows: GemRow[]): { updated: number; missing: number; missingScenes: number[] } {
  const scenes = listScenes(projectId)
  const byIdx = new Map(scenes.map((scene) => [scene.idx, scene]))
  const seen = new Set<number>()
  let updated = 0
  for (const row of rows) {
    const scene = byIdx.get(row.sceneNo)
    if (!scene) continue
    seen.add(row.sceneNo)
    // Ưu tiên prompt chi tiết Gem trả về; nếu thiếu thì dùng tên cảnh (không ghi đè prompt rỗng).
    let prompt = (row.prompt ?? '').trim() || null
    // Không nhận nhầm câu lệnh/tiêu đề rác làm prompt.
    if (prompt && /^@?[a-z0-9_-]{3,}$/i.test(prompt)) prompt = null
    if (prompt && prompt === (GEMINI_IMAGE_COMMAND || '').trim()) prompt = null
    if (!prompt) prompt = (row.name ?? '').trim() || null
    // Chỉ ghi đè ảnh đính kèm khi Gem có trả ảnh; giữ ảnh cũ nếu dòng thiếu cột ảnh.
    // Giữ đúng thứ tự "từ trái qua phải" và cả ảnh lặp y như Gem trả (ví dụ "ảnh 2 + ảnh 2").
    const images = row.images.length > 0 ? [...row.images] : [...(scene.gemImages ?? [])]
    saveSceneGem(scene.id, prompt, images, { name: row.name ?? null, angle: row.angle ?? null })
    const productImage = productImageForRow({ ...row, images }, byIdx)
    if (productImage) setSceneProductImage(scene.id, productImage)
    updated += 1
  }
  const missingScenes = scenes.filter((scene) => !seen.has(scene.idx)).map((scene) => scene.idx)
  return { updated, missing: missingScenes.length, missingScenes }
}

function applyVideoRows(projectId: string, rows: GemRow[]): { updated: number; missing: number } {
  const scenes = listScenes(projectId)
  const byIdx = new Map(scenes.map((scene) => [scene.idx, scene]))
  let updated = 0
  for (const row of rows) {
    const scene = byIdx.get(row.sceneNo)
    if (!scene) continue
    const prompt = (row.prompt ?? row.name ?? '').trim()
    if (!prompt) continue
    saveScenePromptVideo(scene.id, prompt)
    updated += 1
  }
  return { updated, missing: Math.max(0, scenes.length - updated) }
}

function filesForVideoPrompt(scenes: Scene[], removeLogo: boolean): string[] {
  const files: string[] = []
  for (const scene of scenes) {
    const candidate = removeLogo ? scene.logoImagePath : chosenSceneImage(scene)
    const file = candidate && fs.existsSync(candidate) ? candidate : scene.logoImagePath ?? scene.thumbPath
    if (file && fs.existsSync(file)) files.push(file)
  }
  return files
}

/**
 * Chạy bước Gem: với ảnh là Bước 2 (prompt ảnh), với video là bước Prompt video.
 * Tải toàn bộ ảnh cảnh đúng thứ tự, gửi câu lệnh quy định, đọc bảng Gem trả về.
 */
export async function runGeminiStep(
  projectId: string,
  skillId?: string | null,
  kind: GeminiKind = 'image'
): Promise<GeminiRunResult> {
  const project = getProjectById(projectId)
  const scenes = listScenes(projectId)
  const settings = getAllSettings()
  const isVideo = kind === 'video'
  const stepLabel = isVideo ? 'Prompt video' : 'Bước 2'
  if (scenes.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có cảnh nào để chạy ' + stepLabel,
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
  if (missingThumbs.length > 0 && !isVideo) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: `Thiếu ảnh của ${missingThumbs.length} cảnh`,
      fixHint: 'Vào Bước 1 chạy lại “Lấy cảnh” để tạo đủ ảnh xem trước.'
    })
  }
  const files = isVideo ? filesForVideoPrompt(scenes, settings.removeLogo) : scenes.map((scene) => scene.thumbPath!)
  if (files.length < scenes.length) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: isVideo
        ? `Thiếu ảnh đã chọn của ${scenes.length - files.length} cảnh`
        : `Thiếu ảnh xem trước của ${scenes.length - files.length} cảnh`,
      fixHint: isVideo
        ? settings.removeLogo
          ? 'Hoàn thành bước Xoá logo cho đủ các cảnh rồi thử lại.'
          : 'Quay lại Bước 3 chọn ảnh cho đủ các cảnh rồi thử lại.'
        : 'Vào Bước 1 chạy lại “Lấy cảnh” để tạo đủ ảnh xem trước.'
    })
  }

  const gem = resolveGemUrl(project, skillId)
  // Câu lệnh cố định của quy trình, không tự đổi sang lệnh khác.
  const command = (
    isVideo
      ? settings.geminiVideoCommand || GEMINI_VIDEO_COMMAND
      : settings.geminiImageCommand || GEMINI_IMAGE_COMMAND
  ).trim()

  const setState = isVideo ? setVideoGemState : setGemState
  setState(projectId, 'dang_chay', 'Đang mở Gem và tải ảnh...')
  emit(projectId, 'dang_chay', 'Đang mở Gem và tải ảnh...', 0, scenes.length, kind)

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

    emit(projectId, 'dang_chay', `Đang tải ${files.length} ảnh lên Gem...`, 0, scenes.length, kind)
    const uploaded = await uploadFiles(page, files)
    await delay(2500)
    emit(projectId, 'dang_chay', `Đã tải ${uploaded} ảnh. Đang gửi “${command}”...`, 0, scenes.length, kind)

    await fillComposer(page, command)
    await sendComposer(page)
    emit(projectId, 'dang_chay', 'Gem đang đọc ảnh và viết prompt...', 0, scenes.length, kind)

    const { rows } = await waitForAnswer(page, 240_000)

    // Đọc nguyên văn prompt bằng nút "Sao chép" trong từng khung Gem trả về.
    emit(projectId, 'dang_chay', 'Đang lấy prompt từng cảnh từ khung Gem...', 0, scenes.length, kind)
    const copiedPrompts = await readPromptsFromCards(page, rows).catch(() => new Map<number, string>())
    const mergedRows =
      copiedPrompts.size > 0
        ? rows.map((row) => {
            const copied = copiedPrompts.get(row.sceneNo)
            return copied && copied.length > 0 ? { ...row, prompt: copied } : row
          })
        : rows

    const applied = isVideo ? { ...applyVideoRows(projectId, mergedRows), missingScenes: [] as number[] } : applyRows(projectId, mergedRows)
    const { updated, missing, missingScenes } = applied
    if (updated === 0) {
      throw new FoodToolError('UNKNOWN', {
        messageVi: 'Gem có trả lời nhưng chưa đọc được bảng cảnh',
        fixHint: 'Mở cửa sổ Chrome để xem câu trả lời. Nếu Gem dùng bảng khác mẫu, hãy chỉnh kỹ năng cho đúng cột Cảnh / Tên cảnh / Đính ảnh.'
      })
    }
    const missingDetail = missingScenes.length > 0 ? ` (thiếu cảnh ${missingScenes.join(', ')})` : ''
    const summary =
      missing > 0
        ? `Đã đọc ${updated}/${scenes.length} cảnh. Còn ${missing} cảnh chưa khớp${missingDetail}. Bấm "Lấy lại" hoặc dán tay cảnh thiếu, chưa sang Bước 3.`
        : `Đã đọc đủ ${updated}/${scenes.length} cảnh từ Gem. Kiểm tra rồi bấm xác nhận.`
    setState(projectId, 'cho_xac_nhan', summary)
    emit(projectId, 'cho_xac_nhan', summary, updated, scenes.length, kind)
    logger.info('gemini', 'Đã đọc bảng Gem', { projectId, kind, updated, missing, rows: rows.length })
    return { project: getProjectById(projectId), scenes: projectScenes(projectId), message: summary }
  } catch (error) {
    const message = error instanceof FoodToolError ? error.appError.messageVi : `Không chạy được ${stepLabel}`
    setState(projectId, 'loi', message)
    emit(projectId, 'loi', message, 0, scenes.length, kind)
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
  emit(projectId, 'xong', `Đã xác nhận ${ready.length} cảnh.`, ready.length, scenes.length, 'image')
  return getProjectById(projectId)
}

/** Người dùng đã kiểm tra prompt video và bấm xác nhận. */
export function confirmPromptVideoStep(projectId: string): Project {
  const scenes = listScenes(projectId)
  const ready = scenes.filter((scene) => (scene.promptVideo ?? '').trim().length > 0)
  if (ready.length === 0) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có prompt video để xác nhận',
      fixHint: 'Bấm chạy bước Prompt video trước, đợi Gem trả bảng rồi hãy xác nhận.'
    })
  }
  const videoStep = getAllSettings().removeLogo ? 5 : 4
  completeStep(projectId, videoStep, videoStep + 1)
  setVideoGemState(projectId, 'xong', `Đã xác nhận ${ready.length} cảnh.`)
  emit(projectId, 'xong', `Đã xác nhận ${ready.length} cảnh.`, ready.length, scenes.length, 'video')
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
