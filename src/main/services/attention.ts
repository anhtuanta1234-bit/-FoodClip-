import { randomUUID } from 'node:crypto'
import type { AttentionItem, ServiceId } from '@shared/types'
import { getDb } from '../db'

interface AttentionRow {
  id: string
  kind: string
  title: string
  detail: string
  service: ServiceId | null
  action_label: string | null
  action_kind: string | null
  project_id: string | null
  created_at: number
  read: number
}

function toItem(row: AttentionRow): AttentionItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    detail: row.detail,
    service: row.service,
    actionLabel: row.action_label,
    actionKind: row.action_kind,
    projectId: row.project_id,
    createdAt: row.created_at,
    read: Boolean(row.read)
  }
}

export function listAttention(): AttentionItem[] {
  return getDb()
    .all<AttentionRow>('SELECT * FROM attention ORDER BY created_at DESC LIMIT 200')
    .map(toItem)
}

export function addAttention(input: {
  kind: string
  title: string
  detail: string
  service?: ServiceId | null
  actionLabel?: string | null
  actionKind?: string | null
  projectId?: string | null
}): AttentionItem {
  const id = randomUUID()
  const now = Date.now()
  getDb().run(
    `INSERT INTO attention (id, kind, title, detail, service, action_label, action_kind, project_id, created_at, read)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    id,
    input.kind,
    input.title,
    input.detail,
    input.service ?? null,
    input.actionLabel ?? null,
    input.actionKind ?? null,
    input.projectId ?? null,
    now
  )
  return toItem({
    id,
    kind: input.kind,
    title: input.title,
    detail: input.detail,
    service: input.service ?? null,
    action_label: input.actionLabel ?? null,
    action_kind: input.actionKind ?? null,
    project_id: input.projectId ?? null,
    created_at: now,
    read: 0
  })
}

export function markAttentionRead(id: string): void {
  getDb().run('UPDATE attention SET read = 1 WHERE id = ?', id)
}

export function clearAttention(): void {
  getDb().run('DELETE FROM attention')
}

export function unreadAttentionCount(): number {
  return getDb().get<{ n: number }>('SELECT COUNT(*) AS n FROM attention WHERE read = 0')?.n ?? 0
}
