import type { LoginState, ServiceId } from './types'

export interface LoginCookie {
  name: string
  domain: string
  expired: boolean
}

export interface LoginProbeData {
  url: string
  title: string
  bodyText: string
  cookies: LoginCookie[]
  hasLoginForm: boolean
  fireflyLoginStatus: string | null
}

export interface LoginVerdict {
  state: LoginState
  messageVi: string
}

/**
 * Tên cookie phiên của Google. Khi chưa đăng nhập, Google chỉ đặt NID/AEC;
 * khi đã đăng nhập mới có các cookie SID/__Secure-*PSID.
 */
export const GOOGLE_AUTH_COOKIE = /^(SID|HSID|SSID|APISID|SAPISID|__Secure-1PSID|__Secure-3PSID|__Secure-1PAPISID|__Secure-3PAPISID)$/

/** Cookie phiên của Muse (đặt bởi trang đăng nhập muse.ai). */
export const MUSE_AUTH_COOKIE = /^hatch_native_auth_(session|token|access|refresh)/i

function googleLoggedIn(cookies: LoginCookie[]): boolean {
  return cookies.some(
    (cookie) => !cookie.expired && /(^|\.)google\.com$/i.test(cookie.domain) && GOOGLE_AUTH_COOKIE.test(cookie.name)
  )
}

function museLoggedIn(cookies: LoginCookie[]): boolean {
  return cookies.some(
    (cookie) => !cookie.expired && /(^|\.)muse\.ai$/i.test(cookie.domain) && MUSE_AUTH_COOKIE.test(cookie.name)
  )
}

const MESSAGES = {
  googleIn: 'Đã thấy phiên Google đăng nhập.',
  googleOut: 'Chưa thấy phiên Google đăng nhập. Hãy đăng nhập trong cửa sổ Chrome rồi kiểm tra lại.',
  flowAbout: 'Google Flow đang ở trang giới thiệu nên chưa đăng nhập.',
  adobeIn: 'Adobe báo tài khoản đã đăng nhập.',
  adobeOut: 'Adobe báo tài khoản chưa đăng nhập.',
  museIn: 'Đã thấy phiên Muse đăng nhập.',
  museOut: 'Trang Muse vẫn hiện ô đăng nhập.',
  unknown: 'Chưa đủ dấu hiệu để tự xác nhận. Hãy nhìn cửa sổ Chrome và bấm “Tôi đã đăng nhập xong” nếu đã vào được.'
} as const

/**
 * Đoán trạng thái đăng nhập chỉ từ dấu hiệu thật đọc được trong phiên Chrome:
 * cookie phiên, địa chỉ cuối cùng và trạng thái do chính dịch vụ ghi lại.
 * Không có dấu hiệu rõ thì trả "chưa rõ" thay vì đoán bừa.
 */
export function judgeLogin(service: ServiceId, data: LoginProbeData): LoginVerdict {
  if (service === 'gemini' || service === 'flow') {
    if (googleLoggedIn(data.cookies)) return { state: 'da_dang_nhap', messageVi: MESSAGES.googleIn }
    if (service === 'flow' && /flow\.google\.com\/about/i.test(data.url)) {
      return { state: 'chua_dang_nhap', messageVi: MESSAGES.flowAbout }
    }
    return { state: 'chua_dang_nhap', messageVi: MESSAGES.googleOut }
  }

  if (service === 'firefly') {
    const status = (data.fireflyLoginStatus ?? '').trim().toUpperCase()
    if (status === 'NONE') return { state: 'chua_dang_nhap', messageVi: MESSAGES.adobeOut }
    if (status.length > 0) return { state: 'da_dang_nhap', messageVi: MESSAGES.adobeIn }
    return { state: 'chua_ro', messageVi: MESSAGES.unknown }
  }

  if (service === 'muse') {
    if (museLoggedIn(data.cookies)) return { state: 'da_dang_nhap', messageVi: MESSAGES.museIn }
    if (data.hasLoginForm) return { state: 'chua_dang_nhap', messageVi: MESSAGES.museOut }
    return { state: 'chua_ro', messageVi: MESSAGES.unknown }
  }

  return { state: 'chua_ro', messageVi: MESSAGES.unknown }
}
