export const INVALID_NAME_CHARS = /[\\/:*?"<>|]/
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function hasInvalidNameChars(name: string): boolean {
  // eslint-disable-next-line no-control-regex
  return INVALID_NAME_CHARS.test(name) || /[\u0000-\u001f]/.test(name)
}

export function normalizeProjectName(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
}

export function validateProjectName(
  raw: string
): { ok: true; value: string } | { ok: false; reason: 'length' | 'invalid' | 'reserved' } {
  const value = normalizeProjectName(raw)
  if (value.length < 3 || value.length > 60) return { ok: false, reason: 'length' }
  if (value.endsWith('.') || RESERVED_NAMES.test(value)) return { ok: false, reason: 'reserved' }
  return { ok: true, value }
}

export type VideoSuffixKind = 'none' | 'bare' | 'numbered'

export function parseVideoSuffix(name: string): { base: string; kind: VideoSuffixKind } {
  const match = /^(.*?)\s*-\s*video(?:\s*(\d+))?\s*$/i.exec(name.trim())
  if (!match) return { base: name.trim(), kind: 'none' }
  return { base: (match[1] ?? '').trim(), kind: match[2] ? 'numbered' : 'bare' }
}

/**
 * "- video 1" và "- video 2" không trùng nhau, nhưng "- video" (không số) thì trùng
 * với mọi dự án cùng phần gốc tên — theo cả hai chiều tạo mới/đổi tên.
 */
export function findBareVideoConflict<T extends { id: string; name: string }>(
  newName: string,
  existing: readonly T[],
  excludeId?: string
): T | undefined {
  const parsed = parseVideoSuffix(newName)
  if (parsed.kind === 'none' || !parsed.base) return undefined
  return existing.find((row) => {
    if (row.id === excludeId) return false
    const other = parseVideoSuffix(row.name)
    if (other.base.toLowerCase() !== parsed.base.toLowerCase()) return false
    if (parsed.kind === 'bare') return true
    return other.kind === 'bare'
  })
}

export function slugify(raw: string, fallback = 'du-an'): string {
  const withoutMarks = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
  const slug = withoutMarks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return slug || fallback
}

export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, (item) => item.toLowerCase()))
  const root = slugify(base)
  if (!used.has(root)) return root
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${root}-${i}`
    if (!used.has(candidate)) return candidate
  }
  return `${root}-${Date.now()}`
}
