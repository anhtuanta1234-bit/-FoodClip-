// Đọc bảng Gem trả về (Cảnh / Tên cảnh / Đính ảnh / Prompt) thành dữ liệu có cấu trúc.
// Hàm thuần, không phụ thuộc trình duyệt, để test được bằng vitest.

export interface GemRow {
  sceneNo: number
  name: string | null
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
  if (/^(khong|ko|khong co|khong dinh|none|n\/a|-)+/.test(folded) && !/\d/.test(folded)) return []

  const result: number[] = []
  const push = (value: number): void => {
    if (!Number.isFinite(value) || value < 1 || value > 999) return
    if (!result.includes(value)) result.push(value)
  }

  const explicit = /(?:anh|hinh|image|img|photo)\s*#?\s*(\d+)/gi
  for (const match of text.matchAll(explicit)) push(Number(match[1]))

  if (result.length > 0) return result

  // Không có chữ "ảnh" thì lấy mọi số trong ô, ví dụ "3 + 2".
  for (const match of text.matchAll(/\d+/g)) push(Number(match[0]))
  return result
}

function headerKind(header: string): 'scene' | 'name' | 'prompt' | 'images' | 'skip' | null {
  const key = foldVi(header)
  if (!key) return 'skip'
  if (/(dinh|attach|reference|ref image)/.test(key)) return 'images'
  if (/(prompt|cau lenh|mo ta|noi dung anh|yeu cau)/.test(key)) return 'prompt'
  if (/^(canh|scene|stt|so thu tu|#)\b/.test(key) || key === 'canh' || key === 'scene') return 'scene'
  if (/(ten|name|tieu de|title)/.test(key)) return 'name'
  if (/(anh|hinh|image|photo)/.test(key)) return 'images'
  return null
}

function buildRow(
  cells: string[],
  map: { scene: number; name: number; prompt: number; images: number },
  raw: string
): GemRow | null {
  const sceneCell = map.scene >= 0 ? cells[map.scene] ?? '' : ''
  const sceneMatch = sceneCell.match(/\d+/)
  if (!sceneMatch) return null
  const sceneNo = Number(sceneMatch[0])
  if (!Number.isFinite(sceneNo) || sceneNo < 1) return null
  const name = map.name >= 0 ? (cells[map.name] ?? '').trim() || null : null
  const promptCell = map.prompt >= 0 ? (cells[map.prompt] ?? '').trim() : ''
  const prompt = promptCell || name
  const images = map.images >= 0 ? parseImageRefs(cells[map.images]) : []
  return { sceneNo, name, prompt, images, raw }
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

    const map = { scene, name, prompt, images }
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

function parseLooseSections(lines: string[]): GemRow[] {
  const rows: GemRow[] = []
  let current: { sceneNo: number; lines: string[] } | null = null
  const flush = (): void => {
    if (!current) return
    const text = current.lines.join('\n').trim()
    let name: string | null = null
    let prompt: string | null = null
    let images: number[] = []
    const nameMatch = text.match(/(?:tên(?:\s*cảnh)?|ten)\s*[:–-]\s*(.+)/i)
    if (nameMatch) name = nameMatch[1]!.split('\n')[0]!.trim()
    const promptMatch = text.match(/(?:prompt|câu\s*lệnh|mo\s*ta|mô\s*tả)\s*[:–-]\s*([\s\S]+)/i)
    if (promptMatch) prompt = promptMatch[1]!.trim()
    const imageMatch = text.match(/(?:đính\s*ảnh|dinh\s*anh)\s*[:–-]\s*([^\n]+)/i)
    if (imageMatch) images = parseImageRefs(imageMatch[1])
    if (!name && !prompt) {
      const firstLine = text
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !/^(?:đính\s*ảnh|dinh\s*anh|ảnh|anh)\s*[:–-]/i.test(line))
      if (firstLine) {
        name = firstLine.replace(/^[-*•]\s*/, '')
        prompt = name
      }
    }
    if (name || prompt) {
      rows.push({
        sceneNo: current.sceneNo,
        name,
        prompt: prompt ?? name,
        images,
        raw: text
      })
    }
    current = null
  }
  for (const line of lines) {
    const match = line.match(/^\s*(?:cảnh|canh|scene)\s*#?\s*(\d+)\s*[:–-]?\s*(.*)$/i)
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
 * `| cột | cột |`, sau đó mới thử đọc từng mục "Cảnh 1: ...".
 */
export function parseGemResponse(text: string): GemParseResult {
  const safe = (text ?? '').replace(/\r\n/g, '\n')
  const lines = safe.split('\n')
  const table = parseMarkdownTable(lines)
  if (table.rows.length > 0) {
    return { rows: dedupeRows(table.rows), tableFound: true, usedPromptColumn: table.usedPromptColumn }
  }
  const loose = parseLooseSections(lines)
  return { rows: dedupeRows(loose), tableFound: false, usedPromptColumn: loose.some((row) => Boolean(row.prompt)) }
}

function dedupeRows(rows: GemRow[]): GemRow[] {
  const seen = new Map<number, GemRow>()
  for (const row of rows) {
    if (!seen.has(row.sceneNo)) seen.set(row.sceneNo, row)
  }
  return [...seen.values()].sort((a, b) => a.sceneNo - b.sceneNo)
}
