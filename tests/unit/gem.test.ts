import { describe, expect, it } from 'vitest'
import { validateGemUrl, validateTikTokUrl } from '@shared/gem'

describe('link Gem', () => {
  it('nhận link Gem hợp lệ', () => {
    expect(validateGemUrl('https://gemini.google.com/gem/abc123').ok).toBe(true)
    expect(validateGemUrl('https://gemini.google.com/app/abc123').ok).toBe(true)
    expect(
      validateGemUrl('https://gemini.google.com/notebook/e6c1ad80-f8c9-4ac9-8a65-9a198d74ca13').ok
    ).toBe(true)
  })

  it('từ chối link rỗng hoặc sai dịch vụ', () => {
    expect(validateGemUrl('').ok).toBe(false)
    expect(validateGemUrl('https://example.com/gem/abc').ok).toBe(false)
    expect(validateGemUrl('https://gemini.google.com/').ok).toBe(false)
    expect(validateGemUrl('ftp://gemini.google.com/gem/abc').ok).toBe(false)
    expect(validateGemUrl('không phải link').ok).toBe(false)
  })

  it('nói rõ lỗi bằng tiếng Việt', () => {
    expect(validateGemUrl('').messageVi).toContain('link Gem')
    expect(validateGemUrl('https://example.com/gem/abc').messageVi).toContain('Gemini')
  })
})

describe('link TikTok', () => {
  it('nhận link video TikTok', () => {
    expect(validateTikTokUrl('https://www.tiktok.com/@shop/video/1234567890').ok).toBe(true)
    expect(validateTikTokUrl('https://vm.tiktok.com/abc123').ok).toBe(true)
    expect(validateTikTokUrl('tiktok.com/@shop/video/123').ok).toBe(true)
  })

  it('từ chối link không phải video TikTok', () => {
    expect(validateTikTokUrl('').ok).toBe(false)
    expect(validateTikTokUrl('https://youtube.com/watch?v=1').ok).toBe(false)
    expect(validateTikTokUrl('https://www.tiktok.com/@shop').ok).toBe(false)
  })
})
