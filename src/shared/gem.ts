export interface UrlValidation {
  ok: boolean
  messageVi: string
}

export function validateGemUrl(url: string): UrlValidation {
  if (!url.trim()) return { ok: false, messageVi: 'Chưa có link Gem' }
  try {
    const parsed = new URL(url.trim())
    if (!/^https?:$/.test(parsed.protocol)) return { ok: false, messageVi: 'Link Gem phải bắt đầu bằng https://' }
    if (!/(^|\.)gemini\.google\.com$/.test(parsed.hostname)) {
      return { ok: false, messageVi: 'Link này không phải của Gemini. Hãy dán link Gem.' }
    }
    if (!parsed.pathname.startsWith('/gem/') && !parsed.pathname.startsWith('/app') && !parsed.pathname.startsWith('/notebook/')) {
      return { ok: false, messageVi: 'Link Gemini này không chứa Gem. Hãy mở Gem rồi sao chép link.' }
    }
    return { ok: true, messageVi: 'Link Gem hợp lệ' }
  } catch {
    return { ok: false, messageVi: 'Link không hợp lệ' }
  }
}

export function validateTikTokUrl(url: string): UrlValidation {
  const value = url.trim()
  if (!value) return { ok: false, messageVi: 'Chưa dán link TikTok' }
  try {
    const parsed = new URL(value.startsWith('http') ? value : `https://${value}`)
    const host = parsed.hostname.toLowerCase()
    const allowed = host === 'tiktok.com' || host.endsWith('.tiktok.com')
    if (!allowed) return { ok: false, messageVi: 'Link này không phải của TikTok. Hãy dán link video.' }
    if (!/\/video\/\d+|\/v\/\d+|vm\.tiktok\.com|vt\.tiktok\.com/.test(value) && !parsed.pathname.includes('/video/')) {
      return { ok: false, messageVi: 'Link TikTok này không phải link video.' }
    }
    return { ok: true, messageVi: 'Link TikTok hợp lệ' }
  } catch {
    return { ok: false, messageVi: 'Link không hợp lệ' }
  }
}
