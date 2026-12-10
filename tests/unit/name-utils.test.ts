import { describe, expect, it } from 'vitest'
import {
  findBareVideoConflict,
  hasInvalidNameChars,
  normalizeProjectName,
  parseVideoSuffix,
  slugify,
  uniqueSlug,
  validateProjectName
} from '@shared/name-utils'

describe('tên dự án', () => {
  it('phát hiện ký tự không hợp lệ trên Windows', () => {
    expect(hasInvalidNameChars('bánh/tráng')).toBe(true)
    expect(hasInvalidNameChars('bánh:tráng')).toBe(true)
    expect(hasInvalidNameChars('bánh tráng trộn')).toBe(false)
  })

  it('giữ dấu tiếng Việt và gộp khoảng trắng', () => {
    expect(normalizeProjectName('  Bánh   tráng trộn  ')).toBe('Bánh tráng trộn')
    expect(normalizeProjectName('Kẹo\u0000dừa')).toBe('Kẹodừa')
    expect(normalizeProjectName('a/b*c?')).toBe('abc')
  })

  it('từ chối tên quá ngắn, quá dài hoặc tên hệ thống', () => {
    expect(validateProjectName('ab')).toEqual({ ok: false, reason: 'length' })
    expect(validateProjectName('a'.repeat(61))).toEqual({ ok: false, reason: 'length' })
    expect(validateProjectName('CON')).toEqual({ ok: false, reason: 'reserved' })
    expect(validateProjectName('dự án.')).toEqual({ ok: false, reason: 'reserved' })
    expect(validateProjectName('Bánh tráng trộn')).toEqual({ ok: true, value: 'Bánh tráng trộn' })
  })

  it('tạo slug bỏ dấu, an toàn cho thư mục', () => {
    expect(slugify('Bánh tráng trộn vị bò')).toBe('banh-trang-tron-vi-bo')
    expect(slugify('Đồ ăn vặt / 2026')).toBe('do-an-vat-2026')
    expect(slugify('   ')).toBe('du-an')
    expect(slugify('!!!')).toBe('du-an')
    expect(slugify('a'.repeat(100)).length).toBeLessThanOrEqual(60)
  })

  it('nhận diện hậu tố - video có số và không số', () => {
    expect(parseVideoSuffix('Bánh dừa nướng - video 1')).toEqual({ base: 'Bánh dừa nướng', kind: 'numbered' })
    expect(parseVideoSuffix('Bánh dừa nướng - video')).toEqual({ base: 'Bánh dừa nướng', kind: 'bare' })
    expect(parseVideoSuffix('Bánh dừa nướng')).toEqual({ base: 'Bánh dừa nướng', kind: 'none' })
  })

  it('"- video 1" và "- video 2" không trùng, còn "- video" không số thì trùng', () => {
    const existing = [
      { id: '1', name: 'Bánh dừa nướng - video 1' },
      { id: '2', name: 'Bánh tráng - video' }
    ]
    expect(findBareVideoConflict('Bánh dừa nướng - video 2', existing)).toBeUndefined()
    expect(findBareVideoConflict('bánh dừa nướng - video', existing)?.id).toBe('1')
    expect(findBareVideoConflict('Bánh tráng - video 3', existing)?.id).toBe('2')
    expect(findBareVideoConflict('Bánh dừa nướng - video 1', existing, '1')).toBeUndefined()
  })

  it('đánh số khi slug đã tồn tại', () => {
    expect(uniqueSlug('Bánh tráng', ['banh-trang'])).toBe('banh-trang-2')
    expect(uniqueSlug('Bánh tráng', ['banh-trang', 'banh-trang-2'])).toBe('banh-trang-3')
    expect(uniqueSlug('Kẹo dừa', ['banh-trang'])).toBe('keo-dua')
  })
})
