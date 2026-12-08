import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { getBootPaths } from '../paths'
import { getProjectById } from './projects'
import { getDb } from '../db'
import { EXCEL_COLUMNS, EXCEL_STATUSES, dayFolderName, type ExcelRowInput } from '@shared/excel-utils'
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
  let dayKey = dayFolderName()
  if (projectId) {
    const row = getDb().get<{ created_at: number }>('SELECT created_at FROM projects WHERE id = ?', projectId)
    if (row) dayKey = dayFolderName(new Date(row.created_at))
  }
  return path.join(root, 'output', 'video', dayKey, `Excel ${dayKey}.xlsx`)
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

async function appendProjectRowNow(project: ExcelRowProjectInput): Promise<ExcelWriteOutcome> {
  const filePath = excelFilePath(project.projectId)
  ensureDir(filePath)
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
    sheet.autoFilter = { from: 'A1', to: 'J1' }
  }
  row.stt = Math.max(1, sheet.rowCount) // header is row 1
  sheet.addRow([
    row.stt,
    stampNow(),
    row.projectName,
    row.sourceUrl ?? '',
    row.caption ?? '',
    row.hashtags ?? '',
    row.productInfo ?? row.productName ?? '',
    row.sourceFileName ?? '',
    row.status,
    row.note ?? ''
  ])
  const tmpPath = `${filePath}.tmp`
  const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer
  fs.writeFileSync(tmpPath, buffer)
  fs.renameSync(tmpPath, filePath)
  return { ok: true, file: filePath, row: sheet.rowCount }
}

async function updateExcelRowStatusNow(projectId: string): Promise<ExcelWriteOutcome> {
  const project = getProjectById(projectId)
  if (!project.excelFile) {
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Ch\u01b0a ghi d\u1ef1 \u00e1n n\u00e0y v\u00e0o Excel.' }
  }
  const filePath = path.join(getBootPaths().dataRoot ?? '', project.excelFile)
  if (!fs.existsSync(filePath)) {
    return { ok: false, errorCode: 'NOT_FOUND', messageVi: 'Kh\u00f4ng t\u00ecm th\u1ea5y file Excel c\u1ee7a d\u1ef1 \u00e1n.' }
  }
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(filePath)
  const sheet = workbook.getWorksheet('Du an')
  if (!sheet) {
    return { ok: false, errorCode: 'UNKNOWN', messageVi: 'Kh\u00f4ng t\u00ecm th\u1ea5y trang t\u00ednh trong file Excel.' }
  }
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
  target.getCell(7).value = project.productInfo ?? project.productName ?? ''
  target.getCell(statusIndex > 0 ? statusIndex : 9).value = status
  target.commit()
  const tmpPath = `${filePath}.tmp`
  const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer
  fs.writeFileSync(tmpPath, buffer)
  fs.renameSync(tmpPath, filePath)
  return { ok: true, file: filePath, row: targetRow }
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
