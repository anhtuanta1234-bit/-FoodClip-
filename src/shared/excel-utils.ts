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
