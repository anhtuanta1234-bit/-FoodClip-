import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Account, AccountCreateInput, Lane, ServiceId } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { slugify } from '@shared/paths-core'
import { getDataRoot } from '../paths'
import { getDb } from '../db'

interface AccountRow {
  id: string
  service: ServiceId
  label: string
  logged_in: number
  is_pro: number
  proxy: string | null
  quota_used: number
  quota_day: string | null
  profile_dir: string
  session_count: number
  breaker_until: number | null
  fail_streak: number
  created_at: number
}

interface LaneRow {
  id: string
  account_id: string
  session_no: number
  profile_dir: string
  status: string
  running: number
  max_running: number
  credits: number | null
  cooldown_until: number | null
  last_error: string | null
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    service: row.service,
    label: row.label,
    loggedIn: Boolean(row.logged_in),
    isPro: Boolean(row.is_pro),
    proxy: row.proxy,
    quotaUsed: row.quota_used,
    quotaDay: row.quota_day,
    profileDir: row.profile_dir,
    sessionCount: row.session_count,
    createdAt: row.created_at
  }
}

export function toLane(row: LaneRow): Lane {
  return {
    id: row.id,
    accountId: row.account_id,
    sessionNo: row.session_no,
    status: row.status,
    running: row.running,
    maxRunning: row.max_running,
    credits: row.credits,
    cooldownUntil: row.cooldown_until,
    lastError: row.last_error
  }
}

export function listAccounts(): Account[] {
  return getDb().all<AccountRow>('SELECT * FROM accounts ORDER BY created_at ASC').map(toAccount)
}

export function listLanes(): Lane[] {
  return getDb().all<LaneRow>('SELECT * FROM lanes ORDER BY account_id, session_no').map(toLane)
}

export function getAccount(id: string): Account {
  const row = getDb().get<AccountRow>('SELECT * FROM accounts WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy tài khoản này' })
  return toAccount(row)
}

export function createAccount(input: AccountCreateInput): Account {
  const db = getDb()
  const label = (input.label ?? '').trim()
  if (label.length < 1 || label.length > 40) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Tên tài khoản cần từ 1 đến 40 ký tự' })
  }
  const duplicate = db.get<{ id: string }>(
    'SELECT id FROM accounts WHERE service = ? AND lower(label) = lower(?)',
    input.service,
    label
  )
  if (duplicate) throw new FoodToolError('UNKNOWN', { messageVi: 'Tên tài khoản này đã có trong dịch vụ này' })
  const isMuse = input.service === 'muse'
  const sessionCount = isMuse ? Math.min(2, Math.max(1, input.sessionCount ?? 1)) : 1
  const id = randomUUID()
  const accountDir = path.join(getDataRoot(), 'TrinhDuyet', input.service, slugify(label, 'tai-khoan'))
  fs.mkdirSync(accountDir, { recursive: true })
  const row: AccountRow = {
    id,
    service: input.service,
    label,
    logged_in: 0,
    is_pro: input.isPro ? 1 : 0,
    proxy: null,
    quota_used: 0,
    quota_day: null,
    profile_dir: accountDir,
    session_count: sessionCount,
    breaker_until: null,
    fail_streak: 0,
    created_at: Date.now()
  }
  db.transaction(() => {
    db.run(
      `INSERT INTO accounts (id, service, label, logged_in, is_pro, proxy, quota_used, quota_day, profile_dir, session_count, created_at)
       VALUES (?, ?, ?, 0, ?, NULL, 0, NULL, ?, ?, ?)`,
      row.id,
      row.service,
      row.label,
      row.is_pro,
      row.profile_dir,
      row.session_count,
      row.created_at
    )
    for (let session = 1; session <= sessionCount; session += 1) {
      const laneDir = isMuse ? path.join(accountDir, `phien-${session}`) : accountDir
      fs.mkdirSync(laneDir, { recursive: true })
      db.run(
        `INSERT INTO lanes (id, account_id, session_no, profile_dir, status, running, max_running, credits, cooldown_until, last_error)
         VALUES (?, ?, ?, ?, 'ranh', 0, ?, NULL, NULL, NULL)`,
        randomUUID(),
        id,
        session,
        laneDir,
        input.service === 'muse' ? 4 : 1
      )
    }
  })
  return toAccount(row)
}

export function renameAccount(id: string, label: string): Account {
  const account = getAccount(id)
  const next = label.trim()
  if (next.length < 1 || next.length > 40) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Tên tài khoản cần từ 1 đến 40 ký tự' })
  }
  const duplicate = getDb().get<{ id: string }>(
    'SELECT id FROM accounts WHERE service = ? AND lower(label) = lower(?) AND id <> ?',
    account.service,
    next,
    id
  )
  if (duplicate) throw new FoodToolError('UNKNOWN', { messageVi: 'Tên tài khoản này đã có trong dịch vụ này' })
  getDb().run('UPDATE accounts SET label = ? WHERE id = ?', next, id)
  return { ...account, label: next }
}

export function removeAccount(id: string): { label: string } {
  const account = getAccount(id)
  const db = getDb()
  db.run('DELETE FROM accounts WHERE id = ?', id)
  try {
    fs.rmSync(account.profileDir, { recursive: true, force: true })
  } catch {
    // Profile might be locked by a running Chrome; data row is already gone.
  }
  return { label: account.label }
}

export function setAccountLoggedIn(id: string, loggedIn: boolean): void {
  getDb().run('UPDATE accounts SET logged_in = ? WHERE id = ?', loggedIn ? 1 : 0, id)
}

export function todayKeyVN(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
  return formatter.format(new Date())
}

export function resetDailyQuotaIfNeeded(): void {
  const today = todayKeyVN()
  getDb().run('UPDATE accounts SET quota_used = 0, quota_day = ? WHERE quota_day IS NULL OR quota_day <> ?', today, today)
}
