// Đọc bảng Gem trả về (Cảnh / Tên cảnh / Đính ảnh / Prompt) thành dữ liệu có cấu trúc.
// Hàm thuần, không phụ thuộc trình duyệt, để test được bằng vitest.

export interface GemRow {
  sceneNo: number
  name: string | null
  angle: string | null
  prompt: string | null
  images: number[]
  raw: string
}

export interface GemParseResult {
  rows: GemRow[]
  tableFound: boolean
  usedPromptColumn: boolean
}

/** Bỏ dấu tiếng Việt để so khớp tiêu đề cột dễ dàng. */
export function foldVi(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
}

/** Nhãn icon/material của giao diện Gem lẫn vào phần chữ. */
const ICON_LINE =
  /^(?:thumb_up|thumb_down|refresh|more_horiz|more_vert|volume_up|volume_off|volume_mute|share|ios_share|download|north_east|south_east|expand_more|expand_less|keyboard_arrow_\w+|arrow_cir\w*|content_copy|check|close)$/

function splitCells(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed) return []
  if (trimmed.includes('\t')) {
    return trimmed
      .split('\t')
      .map((cell) => cell.trim())
      .filter((cell, index, all) => !(cell === '' && (index === 0 || index === all.length - 1)))
  }
  const withoutEdges = trimmed.replace(/^\|/, '').replace(/\|$/, '')
  return withoutEdges.split('|').map((cell) => cell.trim())
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell) || cell === '')
}

function looksLikeTableRow(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('|')) return true
  return trimmed.split('\t').length >= 2
}

/** Chuyển "ảnh 3 + ảnh 2" hoặc "3, 2" thành danh sách số ảnh, giữ đúng thứ tự và cả ảnh trùng. */
export function parseImageRefs(cell: string | null | undefined): number[] {
  const text = (cell ?? '').trim()
  if (!text) return []
  const folded = foldVi(text)
  if (/^(khong|ko|khong co|khong dinh|none|n\/a|-)+$/.test(folded) && !/\d/.test(folded)) return []

  const result: number[] = []
  const push = (value: number): void => {
    if (!Number.isFinite(value) || value < 1 || value > 999) return
    result.push(value)
  }

  const explicit = /(?:ảnh|anh|hình|hinh|image|img|photo)\s*#?\s*(\d+)/gi
  for (const match of text.matchAll(explicit)) push(Number(match[1]))

  if (result.length > 0) return result

  // Không có chữ "ảnh" thì lấy mọi số trong ô, ví dụ "3 + 2".
  for (const match of text.matchAll(/\d+/g)) push(Number(match[0]))
  return result
}

function headerKind(header: string): 'scene' | 'name' | 'angle' | 'prompt' | 'images' | 'skip' | null {
  const key = foldVi(header)
  if (!key) return 'skip'
  // "Đính ảnh (từ trái qua phải)" => ưu tiên nhận là cột ảnh đính kèm
  if (/(dinh|attach|reference|ref image|gan anh)/.test(key)) return 'images'
  if (/(^prompt$|cau lenh|mo ta|noi dung anh|yeu cau)/.test(key)) return 'prompt'
  if (/^(canh|scene|stt|so thu tu|#)\b/.test(key) || key === 'canh' || key === 'scene') return 'scene'
  if (/(goc|goc may|camera|angle)/.test(key)) return 'angle'
  if (/(ten|name|tieu de|title)/.test(key)) return 'name'
  if (/(anh|hinh|image|photo)/.test(key)) return 'images'
  return null
}

function buildRow(
  cells: string[],
  map: { scene: number; name: number; angle: number; prompt: number; images: number },
  raw: string
): GemRow | null {
  const sceneCell = map.scene >= 0 ? cells[map.scene] ?? '' : ''
  const sceneMatch = sceneCell.match(/\d+/)
  if (!sceneMatch) return null
  const sceneNo = Number(sceneMatch[0])
  if (!Number.isFinite(sceneNo) || sceneNo < 1) return null
  const name = map.name >= 0 ? (cells[map.name] ?? '').trim() || null : null
  const angle = map.angle >= 0 ? (cells[map.angle] ?? '').trim() || null : null
  const promptCell = map.prompt >= 0 ? (cells[map.prompt] ?? '').trim() : ''
  const prompt = promptCell || null
  const images = map.images >= 0 ? parseImageRefs(cells[map.images]) : []
  return { sceneNo, name, angle, prompt, images, raw }
}

function parseMarkdownTable(lines: string[]): { rows: GemRow[]; usedPromptColumn: boolean } {
  let index = 0
  while (index < lines.length) {
    if (!looksLikeTableRow(lines[index]!)) {
      index += 1
      continue
    }
    const block: string[] = []
    while (index < lines.length && looksLikeTableRow(lines[index]!)) {
      block.push(lines[index]!)
      index += 1
    }
    if (block.length < 2) continue
    const headerCells = splitCells(block[0]!)
    if (headerCells.length < 2) continue
    const kinds = headerCells.map((cell) => headerKind(cell))
    const scene = kinds.indexOf('scene')
    if (scene < 0) continue
    const name = kinds.indexOf('name')
    const prompt = kinds.indexOf('prompt')
    const images = kinds.indexOf('images')
    if (name < 0 && prompt < 0 && images < 0) continue

    const angle = kinds.indexOf('angle')
    const map = { scene, name, angle, prompt, images }
    const rows: GemRow[] = []
    for (const line of block.slice(1)) {
      const cells = splitCells(line)
      if (cells.length === 0 || isSeparatorRow(cells)) continue
      const row = buildRow(cells, map, line)
      if (row) rows.push(row)
    }
    if (rows.length > 0) return { rows, usedPromptColumn: prompt >= 0 }
  }
  return { rows: [], usedPromptColumn: false }
}

function cleanPromptText(text: string): string {
  return text
    .replace(/^\s*(?:prompt|cau lenh|mô tả|mo ta)\s*[:\-–—]\s*/i, '')
    .replace(/^\s*```[a-zA-Z]*\s*/g, '')
    .replace(/\s*```\s*$/g, '')
    .trim()
}

function isSceneHeading(line: string): number | null {
  // "Cảnh 1..." / "Scene 1..." hoặc "Ảnh 1:" (định dạng khung prompt Gem)
  const m = line.match(/^\s*(?:\*\*|#+\s*)?(?:cảnh|canh|scene)\s*#?\s*(\d+)\b/i)
  if (m) {
    const n = Number(m[1])
    return Number.isFinite(n) && n >= 1 && n <= 999 ? n : null
  }
  // "Ảnh 1: ..." / "ảnh 1 - ..." (đầu dòng + có dấu ngăn cách) => tiêu đề cảnh
  const a = line.match(/^\s*(?:\*\*|#+\s*)?(?:ảnh|anh|hinh|image|img)\s*#?\s*(\d+)\s*[:.)\-–—]/i)
  if (a) {
    const n = Number(a[1])
    return Number.isFinite(n) && n >= 1 && n <= 999 ? n : null
  }
  return null
}

function isPromptBlockEnd(line: string): boolean {
  // Sau ô Plaintext cuối cùng, Gem thường chèn mục "Mẹo chỉnh nhanh..." / "Nên chạy trước...".
  // Cắt tại đây để không nuốt phần gợi ý vào prompt của cảnh.
  const folded = foldVi(line).replace(/\s+/g, ' ').trim()
  return /^(meo chinh nhanh|nen chay truoc|luu y|ghi chu|meo)\b[^:]{0,80}:/.test(folded)
}

function parsePromptBlocks(text: string): Map<number, string> {
  const map = new Map<number, string>()
  const lines = (text ?? '').replace(/\r\n/g, '\n').split('\n')

  let currentScene: number | null = null
  let body: string[] = []

  const flush = (): void => {
    if (currentScene == null) return
    let joined = body.join('\n').trim()
    // Nếu có code block, ưu tiên nội dung trong code block
    const code = joined.match(/```[a-zA-Z]*\s*([\s\S]*?)```/)
    if (code) joined = code[1]!.trim()
    // Bỏ các dòng meta kiểu "Đính ảnh: ..." / "Tên cảnh: ..." và rác giao diện Gem.
    const filteredLines = joined
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim()
        if (!trimmed) return true
        if (trimmed.startsWith('|')) return false
        // Tên file ảnh/video lẫn vào khung
        if (/^[\w .-]+\.(?:webp|png|jpe?g|gif|mp4)$/i.test(trimmed)) return false
        const f = foldVi(trimmed)
        if (/^(dinh kem(?:\s*anh)?|dinh anh(?:\s*kem)?|anh dinh|anh kem|ten canh|ten|scene name|attach(?:ed)?)\s*[:-]/.test(f)) return false
        // Nhãn giao diện Gem / material icons
        if (/^(plaintext|markdown|plain text|code|arrow_cir\w*|content_copy|copy|sao chep|sao chAcp|edit|chinh sua)$/.test(f)) return false
        if (ICON_LINE.test(f)) return false
        if (/^\d+\s+nguon\s+khac$/i.test(f)) return false
        if (/^(nguon khac|sources?)$/i.test(f)) return false
        return true
      })
    // Cắt phần mẹo/ghi chú đuôi mà Gem đôi khi chèn sau prompt cuối.
    while (filteredLines.length > 0 && !filteredLines[filteredLines.length - 1]!.trim()) filteredLines.pop()
    while (filteredLines.length > 0 && isPromptBlockEnd(filteredLines[filteredLines.length - 1]!)) {
      filteredLines.pop()
      while (filteredLines.length > 0 && !filteredLines[filteredLines.length - 1]!.trim()) filteredLines.pop()
    }
    const filtered = filteredLines.join('\n').trim()
    const prompt = cleanPromptText(filtered)
    if (prompt) map.set(currentScene, prompt)
    currentScene = null
    body = []
  }

  for (const line of lines) {
    const sceneNo = isSceneHeading(line)
    if (sceneNo != null) {
      flush()
      currentScene = sceneNo
      // Không lấy phần chữ trên dòng "Cảnh N: ..." làm prompt.
      // Prompt thật nằm trong khung Plaintext ngay bên dưới tiêu đề cảnh.
      continue
    }
    if (currentScene != null) {
      // Gặp mục gợi ý sau ô Plaintext cuối thì kết thúc cảnh hiện tại.
      if (body.join('\n').trim().length > 20 && isPromptBlockEnd(line)) {
        flush()
        continue
      }
      body.push(line)
    }
  }
  flush()

  if (map.size > 0) return map

  // Dạng đánh số "1. <prompt>" hoặc "1) <prompt>"
  const safe = (text ?? '').replace(/\r\n/g, '\n')
  const numbered = /(?:^|\n)\s*(\d{1,3})[.)]\s+([\s\S]*?)(?=(?:\n\s*\d{1,3}[.)]\s+)|$)/g
  for (const m of safe.matchAll(numbered)) {
    const sceneNo = Number(m[1])
    const prompt = cleanPromptText((m[2] ?? '').trim())
    // Tránh nhầm dòng trong bảng/metadata
    if (sceneNo >= 1 && sceneNo <= 200 && prompt.length > 20) map.set(sceneNo, prompt)
  }
  return map
}

const ANGLE_HINT =
  /(góc|angle|degree|độ|pov|eye[- ]level|macro|close[- ]?up|overhead|top[- ]down|straight[- ]on|side|front|shot|frame|view)/i

/** Tách "Tên cảnh – góc máy" (hoặc các cột ngăn bằng tab) thành hai phần. */
function splitNameAngle(text: string): { name: string | null; angle: string | null } {
  const firstLine = (text.split('\n')[0] ?? '').replace(/^[-*•]\s*/, '').trim()
  if (!firstLine) return { name: null, angle: null }

  // Dạng cột ngăn bằng tab: "Tên cảnh \t 45-degree high angle \t Ảnh 6 + Ảnh 3"
  const cells = firstLine
    .split('\t')
    .map((cell) => cell.trim())
    .filter(Boolean)
  if (cells.length >= 2) {
    const name = cells[0] || null
    const angle = cells.slice(1).find((cell) => ANGLE_HINT.test(cell)) ?? null
    return { name, angle }
  }

  const parts = firstLine.split(/\s+[–—]\s+|\s+-\s+/)
  if (parts.length >= 2) {
    const last = parts[parts.length - 1]!.trim()
    if (ANGLE_HINT.test(last)) {
      const name = parts.slice(0, -1).join(' - ').trim()
      return { name: name || null, angle: last || null }
    }
  }
  return { name: firstLine, angle: null }
}

function stripMetaLines(body: string): string {
  return body
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim()
      if (!trimmed) return false
      if (trimmed.startsWith('|')) return false
      if (/^[\w .-]+\.(?:webp|png|jpe?g|gif|mp4)$/i.test(trimmed)) return false
      const f = foldVi(trimmed)
      if (/^(dinh kem(?:\s*anh)?|dinh anh(?:\s*kem)?|anh dinh|anh kem|ten canh|ten|scene name|attach(?:ed)?)\s*[:-]/.test(f)) return false
      if (/^(plaintext|plain text|markdown|code|arrow_cir\w*|content_copy|copy|sao chep|sao chép|edit|chinh sua)$/.test(f)) return false
      if (ICON_LINE.test(f)) return false
      return true
    })
    .join('\n')
    .trim()
}

function parseLooseSections(lines: string[]): GemRow[] {
  const rows: GemRow[] = []
  let current: { sceneNo: number; heading: string; lines: string[] } | null = null
  const flush = (): void => {
    if (!current) return
    const body = current.lines.join('\n').trim()
    const { name, angle } = splitNameAngle(current.heading)
    // Gem có thể ghi "Đính kèm:" hoặc "Đính ảnh:" — đọc cả hai.
    const imageMatch = body.match(
      /(?:đính\s*kèm(?:\s*ảnh)?|dinh\s*kem(?:\s*anh)?|đính\s*ảnh(?:\s*kèm)?|dinh\s*anh(?:\s*kem)?|ảnh\s*(?:đính|kèm)|anh\s*(?:dinh|kem)|attach(?:ed)?(?:\s*images?)?)\s*[:\-–—]\s*([^\n]+)/i
    )
    let images = imageMatch ? parseImageRefs(imageMatch[1]) : []
    // Một số khung ghi ảnh đính kèm ngay trên dòng "Cảnh N" (cột ngăn bằng tab).
    if (images.length === 0 && /(ảnh|anh|hình|hinh|image|img)/i.test(current.heading)) {
      images = parseImageRefs(current.heading)
    }
    const fallbackPrompt = stripMetaLines(body)
    const prompt = fallbackPrompt ? cleanPromptText(fallbackPrompt) : null
    if (name || prompt || images.length > 0) {
      rows.push({
        sceneNo: current.sceneNo,
        name,
        angle,
        // Không dùng tên cảnh thay cho prompt khi Gem chưa trả nội dung Plaintext.
        prompt: prompt ?? null,
        images,
        raw: body || current.heading
      })
    }
    current = null
  }
  for (const line of lines) {
    const heading =
      line.match(/^\s*(?:\*\*|#+\s*)?(?:cảnh|canh|scene)\s*#?\s*(\d+)\b\s*[:.)\-–—]?\s*(.*)$/i) ||
      line.match(/^\s*(?:\*\*|#+\s*)?(?:ảnh|anh|hình|hinh|image|img)\s*#?\s*(\d+)\s*[:.)\-–—]\s*(.*)$/i)
    if (heading) {
      flush()
      current = { sceneNo: Number(heading[1]), heading: heading[2] ?? '', lines: [] }
      continue
    }
    if (current) current.lines.push(line)
  }
  flush()
  return rows
}

/**
 * Đọc câu trả lời của Gem. Ưu tiên bảng markdown/HTML đã được chuyển thành dạng
 * `| cột | cột |`, sau đó ghép thêm prompt theo từng cảnh ở phần bên dưới.
 */
export function parseGemResponse(text: string): GemParseResult {
  const safe = (text ?? '').replace(/\r\n/g, '\n')
  const lines = safe.split('\n')
  const table = parseMarkdownTable(lines)
  const promptBlocks = parsePromptBlocks(safe)

  if (table.rows.length > 0) {
    const merged = table.rows.map((row) => {
      const blockPrompt = promptBlocks.get(row.sceneNo)
      // Ưu tiên prompt chi tiết theo từng cảnh (khối bên dưới bảng). Nếu không có, dùng cột prompt trong bảng.
      const prompt = blockPrompt && blockPrompt.length > 0 ? blockPrompt : row.prompt
      return { ...row, prompt: prompt ?? null }
    })
    return { rows: dedupeRows(merged), tableFound: true, usedPromptColumn: table.usedPromptColumn || promptBlocks.size > 0 }
  }

  const loose = parseLooseSections(lines)
  if (loose.length > 0) {
    const merged = loose.map((row) => {
      const blockPrompt = promptBlocks.get(row.sceneNo)
      return blockPrompt ? { ...row, prompt: blockPrompt } : row
    })
    return { rows: dedupeRows(merged), tableFound: false, usedPromptColumn: merged.some((row) => Boolean(row.prompt)) }
  }

  // Chỉ có prompt blocks, không có bảng
  if (promptBlocks.size > 0) {
    const rows: GemRow[] = [...promptBlocks.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([sceneNo, prompt]) => ({ sceneNo, name: null, angle: null, prompt, images: [], raw: prompt }))
    return { rows, tableFound: false, usedPromptColumn: true }
  }

  return { rows: [], tableFound: false, usedPromptColumn: false }
}

function dedupeRows(rows: GemRow[]): GemRow[] {
  const seen = new Map<number, GemRow>()
  for (const row of rows) {
    if (!seen.has(row.sceneNo)) seen.set(row.sceneNo, row)
  }
  return [...seen.values()].sort((a, b) => a.sceneNo - b.sceneNo)
}

export interface PromptCardRef {
  index: number
  scene: number | null
  text: string
}

/** So khớp bộ ảnh kể cả ảnh lặp (Gem có thể trả "ảnh 2 + ảnh 2"). */
/** So khớp bộ ảnh kể cả ảnh lặp (Gem có thể trả "ảnh 2 + ảnh 2"). */
export function sameImageSet(a: number[], b: number[]): boolean {
  const left = [...a].sort((x, y) => x - y)
  const right = [...b].sort((x, y) => x - y)
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/**
 * Xác định khung prompt Gem trả về thuộc cảnh nào.
 * Ưu tiên: khung ghi "Cảnh N" → bộ ảnh đính kèm trùng bảng → tên cảnh xuất hiện trong khung
 * → số khung bằng số cảnh thì gán theo đúng thứ tự bảng.
 */
export function matchPromptCard(card: PromptCardRef, rows: GemRow[], cardCount: number): number | null {
  if (card.scene && card.scene >= 1 && card.scene <= 999) return card.scene

  const refs = parseImageRefs(card.text)
  if (refs.length > 0) {
    const matched = rows.filter((row) => row.images.length > 0 && sameImageSet(row.images, refs))
    if (matched.length === 1) return matched[0]!.sceneNo
  }

  const folded = foldVi(card.text)
  const byName = rows.filter((row) => {
    const name = foldVi(row.name ?? '')
    return name.length >= 10 && folded.includes(name)
  })
  if (byName.length === 1) return byName[0]!.sceneNo

  if (cardCount === rows.length) return rows[card.index]?.sceneNo ?? null
  return null
}
