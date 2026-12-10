// Helpers for writing the daily export workbook row.

export interface ExcelRowInput {
  stt: number
  createdAt: number
  projectName: string
  sourceUrl: string | null
  caption: string | null
  hashtags: string | null
  productName: string | null
  productInfo: string | null
  sourceFileName: string | null
  status: string
  note: string | null
}

export interface ExcelSheetModel {
  fileName: string
  sheetName: string
  columns: string[]
  rows: ExcelRowInput[]
}

export const EXCEL_COLUMNS = [
  'STT',
  'Gi\u1edd',
  'T\u00ean d\u1ef1 \u00e1n',
  'Link ngu\u1ed3n',
  'Caption',
  'Hashtag',
  'T\u00ean s\u1ea3n ph\u1ea9m',
  'Th\u00f4ng tin s\u1ea3n ph\u1ea9m',
  'T\u00ean file video',
  'Tr\u1ea1ng th\u00e1i',
  'Ghi ch\u00fa'
]

export const EXCEL_STATUSES = ['ch\u1edd', '\u0111ang l\u1ea5y', '\u0111\u00e3 l\u1ea5y c\u1ea3nh', 'c\u1ea7n xem l\u1ea1i', '\u0111\u00e3 xu\u1ea5t'] as const

export function vietnamDateKey(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = String(date.getFullYear())
  return `${year}-${month}-${day}`
}

/** Tên thư mục theo ngày máy tính: 08-12-2026 */
export function dayFolderName(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = String(date.getFullYear())
  return `${day}-${month}-${year}`
}

export function dailyExcelFileName(date: Date = new Date()): string {
  // Windows không cho phép dấu "/" trong tên file, JSON ngày dùng "-" thay cho "/".
  return `foodclip - ${dayFolderName(date)}.xlsx`
}

function statusKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function isValidStatus(value: string): boolean {
  const key = statusKey(value)
  if (!key) return false
  return (EXCEL_STATUSES as readonly string[]).some((status) => statusKey(status) === key)
}

export function emptyStatus(): string {
  return 'ch\u1edd'
}

export function statusAfterFetchScenes(): string {
  return '\u0111\u00e3 l\u1ea5y c\u1ea3nh'
}

export function statusAfterExport(): string {
  return '\u0111\u00e3 xu\u1ea5t'
}

export function buildExcelRow(input: ExcelRowInput): ExcelRowInput {
  const row: ExcelRowInput = { ...input }
  if (!isValidStatus(row.status)) row.status = emptyStatus()
  const normalizedCaption = row.caption?.trim() ?? ''
  const normalizedHashtags = row.hashtags?.trim() ?? ''
  row.caption = normalizedCaption.length > 0 ? normalizedCaption : null
  row.hashtags = normalizedHashtags.length > 0 ? normalizedHashtags : null
  row.sourceUrl = row.sourceUrl?.trim() || null
  row.productName = row.productName?.trim() || null
  row.productInfo = row.productInfo?.trim() || null
  row.sourceFileName = row.sourceFileName?.trim() || null
  row.note = row.note?.trim() || null
  return row
}

export function toSheetModel(rows: ExcelRowInput[], fileName: string, sheetName: string): ExcelSheetModel {
  const safeRows = rows.map(buildExcelRow)
  return { fileName, sheetName, columns: [...EXCEL_COLUMNS], rows: safeRows }
}

/**
 * Đảo lại thứ tự các dòng để cùng một tên sản phẩm không đứng cạnh nhau trong Excel.
 * Chỉ đảo khi đang có 2 dòng liên tiếp cùng sản phẩm và không phải toàn bộ đều cùng một sản phẩm
 * (toàn bộ cùng một sản phẩm thì không tách được). Hàng không có tên sản phẩm coi như khác nhau.
 * Thuật toán: luôn lấy dòng thuộc nhóm sản phẩm còn nhiều nhất (khác dòng trước đó), giữ thứ tự trong từng nhóm.
 */
export function separateAdjacentSameProduct<T>(
  rows: readonly T[],
  productKeyOf: (row: T, index: number) => string
): T[] {
  const keyOf = (row: T, index: number): string => productKeyOf(row, index).trim().toLowerCase()
  const hasAdjacentSame = rows.some((row, index) => {
    if (index === 0) return false
    const key = keyOf(row, index)
    return key.length > 0 && key === keyOf(rows[index - 1]!, index - 1)
  })
  if (!hasAdjacentSame) return [...rows]
  const distinctProducts = new Set(rows.map((row, index) => keyOf(row, index)).filter(Boolean))
  if (distinctProducts.size <= 1) return [...rows]

  type Entry = { row: T; key: string; index: number }
  const groups = new Map<string, Entry[]>()
  rows.forEach((row, index) => {
    const rawKey = keyOf(row, index)
    const key = rawKey || `__empty_${index}`
    const group = groups.get(key)
    if (group) group.push({ row, key, index })
    else groups.set(key, [{ row, key, index }])
  })

  const result: Entry[] = []
  let lastKey = ''
  let remaining = rows.length
  while (remaining > 0) {
    let best: Entry[] | null = null
    for (const group of groups.values()) {
      if (group.length === 0) continue
      const key = group[0]!.key
      if (key === lastKey) continue
      if (!best || group.length > best.length) best = group
    }
    if (!best) break
    const entry = best.shift()!
    result.push(entry)
    lastKey = entry.key
    remaining -= 1
  }
  if (remaining > 0) {
    const rest: Entry[] = []
    for (const group of groups.values()) rest.push(...group)
    rest.sort((a, b) => a.index - b.index)
    result.push(...rest)
  }
  return result.map((entry) => entry.row)
}
