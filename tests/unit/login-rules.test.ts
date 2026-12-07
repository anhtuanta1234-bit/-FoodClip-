import { describe, expect, it } from 'vitest'
import { judgeLogin, type LoginCookie, type LoginProbeData } from '@shared/login-rules'

function probe(overrides: Partial<LoginProbeData> = {}): LoginProbeData {
  return {
    url: 'https://gemini.google.com/app',
    title: 'Google Gemini',
    bodyText: '',
    cookies: [],
    hasLoginForm: false,
    fireflyLoginStatus: null,
    ...overrides
  }
}

function cookie(name: string, domain: string, expired = false): LoginCookie {
  return { name, domain, expired }
}

describe('nhận biết đăng nhập Google', () => {
  it('chỉ có cookie khách thì coi là chưa đăng nhập', () => {
    const result = judgeLogin('gemini', probe({ cookies: [cookie('NID', '.google.com')] }))
    expect(result.state).toBe('chua_dang_nhap')
    expect(result.messageVi).toContain('Chưa thấy phiên Google')
  })

  it('có cookie phiên Google thì coi là đã đăng nhập', () => {
    for (const name of ['SID', '__Secure-1PSID', '__Secure-3PSID', 'SAPISID']) {
      const result = judgeLogin('gemini', probe({ cookies: [cookie(name, '.google.com')] }))
      expect(result.state).toBe('da_dang_nhap')
    }
  })

  it('bỏ qua cookie phiên đã hết hạn và cookie của tên miền khác', () => {
    expect(judgeLogin('gemini', probe({ cookies: [cookie('SID', '.google.com', true)] })).state).toBe(
      'chua_dang_nhap'
    )
    expect(judgeLogin('gemini', probe({ cookies: [cookie('SID', '.example.com')] })).state).toBe(
      'chua_dang_nhap'
    )
  })

  it('Flow bị đẩy về trang giới thiệu thì báo đúng lý do', () => {
    const result = judgeLogin('flow', probe({ url: 'https://flow.google.com/about' }))
    expect(result.state).toBe('chua_dang_nhap')
    expect(result.messageVi).toContain('trang giới thiệu')
  })
})

describe('nhận biết đăng nhập Adobe Firefly', () => {
  it('Adobe ghi NONE thì coi là chưa đăng nhập', () => {
    expect(judgeLogin('firefly', probe({ fireflyLoginStatus: 'NONE' })).state).toBe('chua_dang_nhap')
  })

  it('Adobe ghi trạng thái khác NONE thì coi là đã đăng nhập', () => {
    expect(judgeLogin('firefly', probe({ fireflyLoginStatus: 'SIGNED_IN' })).state).toBe('da_dang_nhap')
  })

  it('không có dấu hiệu nào thì trả chưa rõ thay vì đoán', () => {
    const result = judgeLogin('firefly', probe())
    expect(result.state).toBe('chua_ro')
    expect(result.messageVi).toContain('Tôi đã đăng nhập xong')
  })
})

describe('nhận biết đăng nhập Muse', () => {
  it('có cookie phiên Muse thì coi là đã đăng nhập', () => {
    expect(judgeLogin('muse', probe({ cookies: [cookie('hatch_native_auth_token', 'muse.ai')] })).state).toBe(
      'da_dang_nhap'
    )
  })

  it('trang còn ô đăng nhập thì coi là chưa đăng nhập', () => {
    expect(judgeLogin('muse', probe({ hasLoginForm: true })).state).toBe('chua_dang_nhap')
  })

  it('thiếu cả hai dấu hiệu thì trả chưa rõ', () => {
    expect(judgeLogin('muse', probe()).state).toBe('chua_ro')
  })
})
