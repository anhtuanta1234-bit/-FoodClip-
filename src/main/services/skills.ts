import type { Skill, SkillCreateInput, SkillSaveInput } from '@shared/types'
import { randomUUID } from 'node:crypto'
import { makeError, FoodToolError } from '@shared/errors'
import { validateGemUrl } from '@shared/gem'
import { getDb } from '../db'

interface SkillRow {
  id: string
  name: string
  group_name: string
  gem_url: string | null
  account_id: string | null
  start_command: string
  body_md: string
  version: number
  gem_status: string
  updated_at: number
}

function toSkill(row: SkillRow): Skill {
  return {
    id: row.id,
    name: row.name,
    group: row.group_name,
    gemUrl: row.gem_url,
    accountId: row.account_id,
    startCommand: row.start_command,
    bodyMd: row.body_md,
    version: row.version,
    updatedAt: row.updated_at,
    gemStatus: row.gem_status === 'ok' || row.gem_status === 'error' ? row.gem_status : 'unknown'
  }
}

export function listSkills(): Skill[] {
  return getDb()
    .all<SkillRow>('SELECT * FROM skills ORDER BY updated_at ASC')
    .map(toSkill)
}

export function getSkill(id: string): Skill {
  const row = getDb().get<SkillRow>('SELECT * FROM skills WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy kỹ năng này' })
  return toSkill(row)
}

export function createSkill(input: SkillCreateInput): Skill {
  const name = input.name.trim()
  if (name.length < 3) {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Tên kỹ năng cần ít nhất 3 ký tự' })
  }
  const duplicate = getDb().get<{ id: string }>('SELECT id FROM skills WHERE lower(name) = lower(?)', name)
  if (duplicate) {
    throw new FoodToolError('DUPLICATE_NAME', { messageVi: 'Đã có kỹ năng trùng tên này' })
  }
  const id = randomUUID()
  const now = Date.now()
  const group = input.group?.trim() || 'prompt-image'
  getDb().run(
    `INSERT INTO skills (id, name, group_name, gem_url, account_id, start_command, body_md, version, gem_status, updated_at)
     VALUES (?, ?, ?, NULL, NULL, ?, ?, 1, 'unknown', ?)`,
    id,
    name,
    group,
    'bắt đầu làm',
    `# ${name}\n\nViết hướng dẫn cho Gem ở đây. Càng rõ ràng, prompt trả về càng đúng ý.\n`,
    now
  )
  return getSkill(id)
}

export function saveSkill(input: SkillSaveInput): Skill {
  const db = getDb()
  const current = db.get<SkillRow>('SELECT * FROM skills WHERE id = ?', input.id)
  if (!current) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy kỹ năng này' })
  const bodyChanged = typeof input.bodyMd === 'string' && input.bodyMd !== current.body_md
  const nextVersion = bodyChanged ? current.version + 1 : current.version
  const next: SkillRow = {
    ...current,
    name: input.name?.trim() || current.name,
    group_name: input.group ?? current.group_name,
    gem_url: input.gemUrl === undefined ? current.gem_url : input.gemUrl,
    account_id: input.accountId === undefined ? current.account_id : input.accountId,
    start_command: input.startCommand?.trim() || current.start_command,
    body_md: input.bodyMd ?? current.body_md,
    version: nextVersion,
    gem_status: input.gemUrl === undefined ? current.gem_status : 'unknown',
    updated_at: Date.now()
  }
  db.transaction(() => {
    db.run(
      `UPDATE skills SET name = ?, group_name = ?, gem_url = ?, account_id = ?, start_command = ?, body_md = ?, version = ?, gem_status = ?, updated_at = ? WHERE id = ?`,
      next.name,
      next.group_name,
      next.gem_url,
      next.account_id,
      next.start_command,
      next.body_md,
      next.version,
      next.gem_status,
      next.updated_at,
      next.id
    )
    if (bodyChanged) {
      db.run(
        'INSERT INTO skill_versions (skill_id, version, body_md, created_at) VALUES (?, ?, ?, ?)',
        next.id,
        next.version,
        next.body_md,
        next.updated_at
      )
    }
  })
  return toSkill(next)
}

export function setGemStatus(id: string, status: 'ok' | 'error' | 'unknown'): void {
  getDb().run('UPDATE skills SET gem_status = ?, updated_at = ? WHERE id = ?', status, Date.now(), id)
}

export function requireGemUrl(skillId: string): string {
  const skill = getSkill(skillId)
  if (!skill.gemUrl) throw new FoodToolError('UNKNOWN', { code: 'GEM_URL_MISSING', messageVi: 'Kỹ năng chưa có link Gem' })
  const validation = validateGemUrl(skill.gemUrl)
  if (!validation.ok) throw makeError('UNKNOWN', { messageVi: validation.messageVi })
  return skill.gemUrl
}
