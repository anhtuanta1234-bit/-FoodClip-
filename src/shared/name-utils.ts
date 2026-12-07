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
