import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { getBootPaths } from '../paths'
import { getProjectById } from './projects'
import { getDb } from '../db'
import {
  EXCEL_COLUMNS,
  EXCEL_STATUSES,
  dailyExcelFileName,
  dayFolderName,
  separateAdjacentSameProduct,
  type ExcelRowInput
} from '@shared/excel-utils'
import type { ExcelRowProjectInput, ExcelWriteOutcome } from '@shared/types'
import { addAttention } from './attention'
import { logger } from './logger'

type QueuedWrite = {
  kind: 'append' | 'status'
  project: ExcelRowProjectInput | null
  projectId: string | null
  attempts: number
  nextAt: number
  createdAt: number
}

const queue: QueuedWrite[] = []
let timer: NodeJS.Timeout | null = null
const RETRY_MS = 5000
const MAX_MS = 10 * 60 * 1000

function isLockError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? ''
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
}

function excelFilePath(projectId?: string | null): string {
  const root = getBootPaths().dataRoot
  if (!root) throw new Error('Ch\u01b0a ch\u1ecdn th\u01b0 m\u1ee5c d\u1eef li\u1ec7u')
  let date = new Date()
  if (projectId) {
    const row = getDb().get<{ created_at: number }>('SELECT created_at FROM projects WHERE id = ?', projectId)
    if (row) date = new Date(row.created_at)
  }
  const dayKey = dayFolderName(date)
  return path.join(root, 'output', 'video', dayKey, dailyExcelFileName(date))
}

/** Đổi file Excel cũ "Excel DD-MM-YYYY.xlsx" sang tên mới cùng thư mục; cập nhật DB cho khớp. */
function migrateLegacyExcelFile(filePath: string): string {
  const match = /^Excel (.+)\.xlsx$/i.exec(path.basename(filePath))
  if (!match || !fs.existsSync(filePath)) return filePath
  const newPath = path.join(path.dirname(filePath), `foodclip - ${match[1]}.xlsx`)
  if (path.resolve(newPath) === path.resolve(filePath) || fs.existsSync(newPath)) return filePath
  try {
    fs.renameSync(filePath, newPath)
    const root = getBootPaths().dataRoot ?? ''
    getDb().run(
      'UPDATE projects SET excel_file = ? WHERE excel_file = ?',
      path.relative(root, newPath),
      path.relative(root, filePath)
    )
    return newPath
  } catch {
    return filePath
  }
}

/** File cũ thiếu cột "Tên sản phẩm" (10 cột): chèn cột mới trước "Thông tin sản phẩm" để không lệch dữ liệu. */
function ensureExcelColumns(sheet: ExcelJS.Worksheet): void {
  const header = sheet.getRow(1)
  if (header.getCell(7).value === 'Tên sản phẩm') return
  if (header.getCell(7).value !== 'Thông tin sản phẩm') {
    EXCEL_COLUMNS.forEach((column, index) => {
      header.getCell(index + 1).value = column
    })
    header.commit()
    return
  }
  for (let r = sheet.rowCount; r >= 1; r -= 1) {
    const row = sheet.getRow(r)
    for (let c = 11; c >= 7; c -= 1) {
      row.getCell(c).value = c === 7 ? null : (row.getCell(c - 1).value ?? null)
    }
    row.commit()
  }
  EXCEL_COLUMNS.forEach((column, index) => {
    header.getCell(index + 1).value = column
  })
  header.commit()
  sheet.autoFilter = { from: 'A1', to: 'K1' }
}

function ensureDir(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
}

function buildRow(input: ExcelRowInput): ExcelRowInput {
  const row: ExcelRowInput = { ...input }
  if (!EXCEL_STATUSES.includes(row.status as (typeof EXCEL_STATUSES)[number])) {
    row.status = EXCEL_STATUSES[0]!
  }
  row.caption = row.caption?.trim() ? row.caption.trim() : null
  row.hashtags = row.hashtags?.trim() ? row.hashtags.trim() : null
  row.sourceUrl = row.sourceUrl?.trim() ? row.sourceUrl.trim() : null
  row.productName = row.productName?.trim() ? row.productName.trim() : null
  row.productInfo = row.productInfo?.trim() ? row.productInfo.trim() : null
  row.sourceFileName = row.sourceFileName?.trim() ? row.sourceFileName.trim() : null
  row.note = row.note?.trim() ? row.note.trim() : null
  return row
}

function stampNow(): string {
  const date = new Date()
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = String(date.getFullYear())
  return `${day}/${month}/${year}`
}

function schedulePump(): void {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    void pumpQueue()
  }, RETRY_MS)
}

async function pumpQueue(): Promise<void> {
  if (queue.length === 0) return
  const now = Date.now()
  const next: QueuedWrite[] = []
  for (const item of queue) {
    if (item.nextAt > now) {
      next.push(item)
      continue
    }
    if (now - item.createdAt > MAX_MS) {
      addAttention({
        kind: 'excel',
        title: 'Ch\u01b0a ghi \u0111\u01b0\u1ee3c Excel',
        detail: 'File Excel \u0111ang b\u1ecb kh\u00f3a qu\u00e1 l\u00e2u. H\u00e3y \u0111\u00f3ng file Excel r\u1ed3i th\u1eed l\u1ea1i.'
      })
      logger.warn('excel', 'Bo ghi Excel sau 10 phut vi file bi khoa', { kind: item.kind })
      continue
    }
    try {
      if (item.kind === 'append' && item.project) {
        await appendProjectRowNow(item.project)
      } else if (item.kind === 'status' && item.projectId) {
        await updateExcelRowStatusNow(item.projectId)
      }
      addAttention({
        kind: 'excel',
        title: '\u0110\u00e3 ghi Excel',
        detail: 'D\u1eef li\u1ec7u \u0111\u00e3 \u0111\u01b0\u1ee3c ghi v\u00e0o Excel sau khi file \u0111\u01b0\u1ee3c m\u1edf kh\u00f3a.'
      })
    } catch (error) {
      if (isLockError(error)) {
        next.push({ ...item, attempts: item.attempts + 1, nextAt: Date.now() + RETRY_MS })
      } else {
        logger.warn('excel', 'Ghi Excel that bai', { error: String(error), kind: item.kind })
      }
    }
  }
  queue.length = 0
  queue.push(...next)
  if (queue.length > 0) schedulePump()
}

function enqueue(item: Omit<QueuedWrite, 'attempts' | 'nextAt' | 'createdAt'>): void {
  queue.push({ ...item, attempts: 0, nextAt: Date.now() + RETRY_MS, createdAt: Date.now() })
  addAttention({
    kind: 'excel',
    title: 'Excel \u0111ang b\u1ecb kh\u00f3a',
    detail: 'FoodClip s\u1ebd t\u1ef1 th\u1eed ghi l\u1ea1i m\u1ed7i 5 gi\u00e2y (t\u1ed1i \u0111a 10 ph\u00fat). B\u1ea1n c\u00f3 th\u1ec3 \u0111\u00f3ng file Excel \u0111\u1ec3 ghi ngay h\u01a1n.'
  })
  schedulePump()
}

interface SheetDataRow {
  oldRowNumber: number
  values: ExcelJS.CellValue[]
  projectName: string
  productName: string
}

/**
 * Nếu có dòng liên tiếp cùng tên sản phẩm thì đảo thứ tự các dòng dữ liệu trong sheet,
 * đánh lại STT 1..n và cập nhật excel_row trong DB cho từng dự án (tìm theo tên dự án là duy nhất).
 * Dòng "Tổng" ở cuối (nếu có) không bị đụng. Trả về bản đồ số dòng cũ -> số dòng mới.
 */
function separateSameProductRows(sheet: ExcelJS.Worksheet): Map<number, number> {
  const mapping = new Map<number, number>()
  if (sheet.rowCount < 3) return mapping
  const lastRowNumber = sheet.getRow(sheet.rowCount).getCell(1).value === 'Tổng' ? sheet.rowCount - 1 : sheet.rowCount
  if (lastRowNumber < 3) return mapping

  const dataRows: SheetDataRow[] = []
  for (let r = 2; r <= lastRowNumber; r += 1) {
    const sheetRow = sheet.getRow(r)
    const values: ExcelJS.CellValue[] = []
    for (let c = 1; c <= EXCEL_COLUMNS.length; c += 1) values.push(sheetRow.getCell(c).value ?? null)
    dataRows.push({
      oldRowNumber: r,
      values,
      projectName: typeof values[2] === 'string' ? values[2] : '',
      productName: typeof values[6] === 'string' ? values[6] : ''
    })
  }

  const reordered = separateAdjacentSameProduct(dataRows, (row) => row.productName)
  if (reordered.every((row, index) => row.oldRowNumber === dataRows[index]!.oldRowNumber)) return mapping

  reordered.forEach((row, index) => {
    const newRowNumber = index + 2
    const sheetRow = sheet.getRow(newRowNumber)
    row.values.forEach((value, cellIndex) => {
      sheetRow.getCell(cellIndex + 1).value = value
    })
    sheetRow.getCell(1).value = index + 1
    sheetRow.commit()
    mapping.set(row.oldRowNumber, newRowNumber)
    if (row.projectName) {
      getDb().run('UPDATE projects SET excel_row = ? WHERE lower(name) = lower(?)', newRowNumber, row.projectName)
    }
  })
  return mapping
}

async function appendProjectRowNow(project: ExcelRowProjectInput): Promise<ExcelWriteOutcome> {
  let filePath = excelFilePath(project.projectId)
  ensureDir(filePath)
  if (!fs.existsSync(filePath)) {
    const legacyPath = path.join(path.dirname(filePath), path.basename(filePath).replace(/^foodclip - (.+)\.xlsx$/i, 'Excel $1.xlsx'))
    if (fs.existsSync(legacyPath)) filePath = migrateLegacyExcelFile(legacyPath)
  }
  const rowInput: ExcelRowInput = {
    stt: 0,
    createdAt: Date.now(),
    projectName: project.name,
    sourceUrl: project.sourceUrl,
    caption: project.caption,
    hashtags: project.hashtags,
    productName: project.productName,
    productInfo: project.productInfo,
    sourceFileName: project.sourceFileName,
    status: project.status,
    note: null
  }
  const row = buildRow(rowInput)
  const workbook = new ExcelJS.Workbook()
  if (fs.existsSync(filePath)) {
    await workbook.xlsx.readFile(filePath)
  }
  let sheet = workbook.getWorksheet('Du an')
  if (!sheet) {
    sheet = workbook.addWorksheet('Du an')
    sheet.addRow([...EXCEL_COLUMNS])
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    sheet.autoFilter = { from: 'A1', to: 'K1' }
  } else {
    ensureExcelColumns(sheet)
  }
  // Xoá dòng tổng cũ nếu có (dòng cuối có cột A = "Tổng")
  if (sheet.rowCount > 1) {
    const lastRow = sheet.getRow(sheet.rowCount)
    if (lastRow.getCell(1).value === 'Tổng') {
      lastRow.values = []
      sheet.spliceRows(sheet.rowCount, 1)
    }
  }
  row.stt = Math.max(1, sheet.rowCount) // header is row 1
  const addedRow = sheet.addRow([
    row.stt,
    stampNow(),
    row.projectName,
    row.sourceUrl ?? '',
    row.caption ?? '',
    row.hashtags ?? '',
    row.productName ?? '',
    row.productInfo ?? '',
    row.sourceFileName ?? '',
    row.status,
    row.note ?? ''
  ])
  const addedRowNumber = addedRow.number
  // Cùng tên sản phẩm đứng cạnh nhau thì đảo thứ tự các dòng để tách chúng ra.
  const rowMapping = separateSameProductRows(sheet)
  const finalRowNumber = rowMapping.get(addedRowNumber) ?? addedRowNumber
  // Thêm dòng tổng ở cuối
  const totalRow = sheet.rowCount
  sheet.addRow([
    'Tổng',
    '',
    totalRow - 1, // số lượng dự án (trừ header)
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    ''
  ])
  const tmpPath = `${filePath}.tmp`
  const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer
  fs.writeFileSync(tmpPath, buffer)
  fs.renameSync(tmpPath, filePath)
  return { ok: true, file: filePath, row: finalRowNumber }
}

async function updateExcelRowStatusNow(projectId: string): Promise<ExcelWriteOutcome> {
  const project = getProjectById(projectId)
  if (!project.excelFile) {
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Ch\u01b0a ghi d\u1ef1 \u00e1n n\u00e0y v\u00e0o Excel.' }
  }
  const storedPath = path.join(getBootPaths().dataRoot ?? '', project.excelFile)
  const filePath = migrateLegacyExcelFile(storedPath)
  if (!fs.existsSync(filePath)) {
    return { ok: false, errorCode: 'NOT_FOUND', messageVi: 'Kh\u00f4ng t\u00ecm th\u1ea5y file Excel c\u1ee7a d\u1ef1 \u00e1n.' }
  }
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(filePath)
  const sheet = workbook.getWorksheet('Du an')
  if (!sheet) {
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Kh\u00f4ng t\u00ecm th\u1ea5y trang t\u00ednh trong file Excel.' }
  }
  ensureExcelColumns(sheet)
  const targetRow = project.excelRow ?? 0
  const target = sheet.getRow(targetRow)
  if (!target || targetRow < 2) {
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Kh\u00f4ng t\u00ecm th\u1ea5y d\u00f2ng c\u1ee7a d\u1ef1 \u00e1n trong Excel.' }
  }
  const statusIndex = EXCEL_COLUMNS.indexOf('Tr\u1ea1ng th\u00e1i') + 1
  const status = project.stepStatus[0] === 2 ? EXCEL_STATUSES[2] : EXCEL_STATUSES[0]
  target.getCell(3).value = project.name
  target.getCell(4).value = project.sourceUrl ?? ''
  target.getCell(5).value = project.caption ?? ''
  target.getCell(6).value = project.hashtags ?? ''
  target.getCell(7).value = project.productName ?? ''
  target.getCell(8).value = project.productInfo ?? ''
  target.getCell(statusIndex > 0 ? statusIndex : 10).value = status
  target.commit()
  // Tên sản phẩm vừa sửa có thể tạo cặp liên tiếp trùng tên: đảo lại thứ tự rồi ghi file.
  const rowMapping = separateSameProductRows(sheet)
  const finalRowNumber = rowMapping.get(targetRow) ?? targetRow
  const tmpPath = `${filePath}.tmp`
  const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer
  fs.writeFileSync(tmpPath, buffer)
  fs.renameSync(tmpPath, filePath)
  return { ok: true, file: filePath, row: finalRowNumber }
}

export async function appendProjectRow(project: ExcelRowProjectInput): Promise<ExcelWriteOutcome> {
  try {
    return await appendProjectRowNow(project)
  } catch (error) {
    if (isLockError(error)) {
      enqueue({ kind: 'append', project, projectId: null })
      return { ok: false, errorCode: 'EXCEL_LOCKED', messageVi: 'File Excel \u0111ang m\u1edf. FoodClip s\u1ebd t\u1ef1 ghi l\u1ea1i khi file \u0111\u01b0\u1ee3c \u0111\u00f3ng.' }
    }
    logger.warn('excel', 'Khong ghi duoc Excel', { error: String(error) })
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Kh\u00f4ng ghi \u0111\u01b0\u1ee3c v\u00e0o Excel l\u00fac n\u00e0y.' }
  }
}

export async function updateExcelRowStatus(projectId: string): Promise<ExcelWriteOutcome> {
  try {
    return await updateExcelRowStatusNow(projectId)
  } catch (error) {
    if (isLockError(error)) {
      enqueue({ kind: 'status', project: null, projectId })
      return { ok: false, errorCode: 'EXCEL_LOCKED', messageVi: 'File Excel \u0111ang m\u1edf. FoodClip s\u1ebd t\u1ef1 c\u1eadp nh\u1eadt khi file \u0111\u01b0\u1ee3c \u0111\u00f3ng.' }
    }
    logger.warn('excel', 'Khong cap nhat duoc Excel', { error: String(error) })
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Kh\u00f4ng c\u1eadp nh\u1eadt \u0111\u01b0\u1ee3c Excel l\u00fac n\u00e0y.' }
  }
}
