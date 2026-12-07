import { describe, expect, it } from 'vitest'
import {
  hasInvalidNameChars,
  normalizeProjectName,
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

  it('đánh số khi slug đã tồn tại', () => {
    expect(uniqueSlug('Bánh tráng', ['banh-trang'])).toBe('banh-trang-2')
    expect(uniqueSlug('Bánh tráng', ['banh-trang', 'banh-trang-2'])).toBe('banh-trang-3')
    expect(uniqueSlug('Kẹo dừa', ['banh-trang'])).toBe('keo-dua')
  })
})
