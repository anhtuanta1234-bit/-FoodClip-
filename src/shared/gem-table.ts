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

/** Chuyển "ảnh 3 + ảnh 2" hoặc "3, 2" thành danh sách số ảnh, giữ đúng thứ tự. */
export function parseImageRefs(cell: string | null | undefined): number[] {
  const text = (cell ?? '').trim()
  if (!text) return []
  const folded = foldVi(text)
  if (/^(khong|ko|khong co|khong dinh|none|n\/a|-)+$/.test(folded) && !/\d/.test(folded)) return []

  const result: number[] = []
  const push = (value: number): void => {
    if (!Number.isFinite(value) || value < 1 || value > 999) return
    if (!result.includes(value)) result.push(value)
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
    const filtered = joined
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim()
        if (!trimmed) return true
        if (trimmed.startsWith('|')) return false
        // Tên file ảnh/video lẫn vào khung
        if (/^[\w .-]+\.(?:webp|png|jpe?g|gif|mp4)$/i.test(trimmed)) return false
        const f = foldVi(trimmed)
        if (/^(dinh anh|anh dinh|dinh kem|ten canh|ten|scene name|attach)\s*[:-]/.test(f)) return false
        // Nhãn giao diện Gem / material icons
        if (/^(plaintext|markdown|plain text|code|arrow_cir|arrow_circle|content_copy|copy|sao chep|edit|chinh sua)$/.test(f)) return false
        if (/^\d+\s+nguon\s+khac$/i.test(f)) return false
        if (/^(nguon khac|sources?)$/i.test(f)) return false
        return true
      })
      .join('\n')
      .trim()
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
      // Nếu cùng dòng có nội dung sau "Cảnh N:" / "Ảnh N:" thì giữ lại phần đó
      const rest = line
        .replace(/^\s*(?:\*\*|#+\s*)?(?:cảnh|canh|scene)\s*#?\s*\d+\b\s*[:.)\-–—]?\s*/i, '')
        .replace(/^\s*(?:\*\*|#+\s*)?(?:ảnh|anh|hinh|image|img)\s*#?\s*\d+\s*[:.)\-–—]?\s*/i, '')
        .trim()
      if (rest) body.push(rest)
      continue
    }
    if (currentScene != null) body.push(line)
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

function parseLooseSections(lines: string[]): GemRow[] {
  const rows: GemRow[] = []
  let current: { sceneNo: number; lines: string[] } | null = null
  const flush = (): void => {
    if (!current) return
    const text = current.lines.join('\n').trim()
    let name: string | null = null
    let prompt: string | null = null
    let images: number[] = []
    const nameMatch = text.match(/(?:tên(?:\s*cảnh)?|ten)\s*[:\-–—]\s*(.+)/i)
    if (nameMatch) name = nameMatch[1]!.split('\n')[0]!.trim()
    const promptMatch = text.match(/(?:prompt|câu\s*lệnh|mo\s*ta|mô\s*tả)\s*[:\-–—]\s*([\s\S]+)/i)
    if (promptMatch) prompt = cleanPromptText(promptMatch[1]!.trim())
    const imageMatch = text.match(/(?:đính\s*ảnh|dinh\s*anh|ảnh\s*đính)\s*[:\-–—]\s*([^\n]+)/i)
    if (imageMatch) images = parseImageRefs(imageMatch[1])
    if (!name && !prompt) {
      const firstLine = text
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !/^(?:đính\s*ảnh|dinh\s*anh|ảnh|anh)\s*[:\-–—]/i.test(line))
      if (firstLine) {
        name = firstLine.replace(/^[-*•]\s*/, '')
        prompt = name
      }
    }
    if (name || prompt) {
      rows.push({ sceneNo: current.sceneNo, name, angle: null, prompt: prompt ?? name, images, raw: text })
    }
    current = null
  }
  for (const line of lines) {
    const match = line.match(/^\s*(?:cảnh|canh|scene)\s*#?\s*(\d+)\s*[:\-–—]?\s*(.*)$/i)
    if (match) {
      flush()
      current = { sceneNo: Number(match[1]), lines: match[2] ? [match[2]] : [] }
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
      return { ...row, prompt: prompt ?? row.name }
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

function sameImageSet(a: number[], b: number[]): boolean {
  const left = [...new Set(a)].sort((x, y) => x - y)
  const right = [...new Set(b)].sort((x, y) => x - y)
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
