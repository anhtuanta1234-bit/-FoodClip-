import type { AppError } from './types'

export const ERROR_MESSAGES: Record<string, AppError> = {
  FLOW_NOT_LOGGED_IN: {
    code: 'FLOW_NOT_LOGGED_IN',
    messageVi: 'Tài khoản Google Flow chưa đăng nhập',
    actionLabel: 'Mở Flow để đăng nhập'
  },
  FIREFLY_NOT_LOGGED_IN: {
    code: 'FIREFLY_NOT_LOGGED_IN',
    messageVi: 'Tài khoản Adobe Firefly chưa đăng nhập',
    actionLabel: 'Mở Firefly để đăng nhập'
  },
  FIREFLY_QUOTA: {
    code: 'FIREFLY_QUOTA',
    messageVi: 'Tài khoản Firefly hết lượt hôm nay. Hãy đổi sang Gmail khác rồi bấm Tiếp tục.',
    actionLabel: 'Đổi tài khoản'
  },
  FLOW_QUOTA: {
    code: 'FLOW_QUOTA',
    messageVi: 'Tài khoản Flow hết lượt. Đổi tài khoản rồi bấm Tiếp tục',
    actionLabel: 'Đổi tài khoản'
  },
  MUSE_NO_CREDIT: {
    code: 'MUSE_NO_CREDIT',
    messageVi: 'Làn Muse hết credit, đã chuyển việc sang làn khác',
    actionLabel: 'Xem làn'
  },
  SELECTOR_MISSING: {
    code: 'SELECTOR_MISSING',
    messageVi: 'Không thấy nút cần bấm. Vào Cài đặt → Chẩn đoán để chỉ lại nút.',
    actionLabel: 'Chỉ lại nút'
  },
  CAPTCHA: {
    code: 'CAPTCHA',
    messageVi: 'Dịch vụ yêu cầu xác minh. Hãy tự xử lý trong cửa sổ trình duyệt rồi bấm Tiếp tục.',
    actionLabel: 'Mở cửa sổ'
  },
  GEM_COUNT_MISMATCH: {
    code: 'GEM_COUNT_MISMATCH',
    messageVi: 'Gem trả số prompt không khớp với số ảnh.',
    fixHint: 'Bạn có thể hỏi lại Gem hoặc dán prompt bằng tay.',
    actionLabel: 'Hỏi lại Gem'
  },
  GEM_REFUSED: {
    code: 'GEM_REFUSED',
    messageVi: 'Gem từ chối trả lời.',
    fixHint: 'Thử lại hoặc đổi cách mô tả sản phẩm.'
  },
  GEM_TIMEOUT: {
    code: 'GEM_TIMEOUT',
    messageVi: 'Gemini trả lời quá lâu.',
    fixHint: 'Bạn có thể chờ thêm hoặc thử lại.'
  },
  PROFILE_LOCKED: {
    code: 'PROFILE_LOCKED',
    messageVi: 'Phiên này đang được mở bởi chương trình khác. Hãy đóng nó hoặc tạo phiên mới.',
    actionLabel: 'Tạo phiên mới'
  },
  DISK_LOW: {
    code: 'DISK_LOW',
    messageVi: 'Ổ lưu dữ liệu còn dưới 10 GB',
    actionLabel: 'Dọn dung lượng'
  },
  TIKTOK_BLOCKED: {
    code: 'TIKTOK_BLOCKED',
    messageVi: 'TikTok chặn tải video này',
    fixHint: 'Cập nhật yt-dlp hoặc kéo thả video từ máy.',
    actionLabel: 'Cập nhật yt-dlp'
  },
  TIKTOK_PRIVATE: {
    code: 'TIKTOK_PRIVATE',
    messageVi: 'Video riêng tư hoặc đã bị xoá',
    fixHint: 'Hãy kiểm tra lại link hoặc chọn video khác.'
  },
  NETWORK: {
    code: 'NETWORK',
    messageVi: 'Mất kết nối mạng',
    fixHint: 'Kiểm tra Wi-Fi hoặc cáp mạng rồi thử lại.'
  },
  CHROME_NOT_FOUND: {
    code: 'CHROME_NOT_FOUND',
    messageVi: 'Chưa tìm thấy Google Chrome trên máy.',
    fixHint: 'Cài Chrome hoặc chọn đường dẫn Chrome trong Cài đặt.',
    actionLabel: 'Chọn đường dẫn Chrome'
  },
  SESSION_MISMATCH: {
    code: 'SESSION_MISMATCH',
    messageVi: 'Cổng kết nối không thuộc trình duyệt do Food Tool mở.',
    fixHint: 'Đóng phiên đó rồi mở lại.'
  },
  DUPLICATE_NAME: {
    code: 'DUPLICATE_NAME',
    messageVi: 'Tên dự án này đã có. Hãy chọn tên khác.'
  },
  INVALID_NAME: {
    code: 'INVALID_NAME',
    messageVi: 'Tên dự án cần từ 3 đến 60 ký tự và không chứa \\ / : * ? " < > |'
  },
  NOT_IMPLEMENTED: {
    code: 'NOT_IMPLEMENTED',
    messageVi: 'Tính năng này đang được hoàn thiện.',
    fixHint: 'Hãy quay lại ở giai đoạn tiếp theo.'
  },
  UNKNOWN: {
    code: 'UNKNOWN',
    messageVi: 'Có lỗi xảy ra. Hãy thử lại.',
    fixHint: 'Nếu vẫn lỗi, mở Cài đặt → Nâng cao → Xuất báo cáo lỗi.'
  }
}

export function makeError(code: string, overrides: Partial<AppError> = {}): AppError {
  const base = ERROR_MESSAGES[code] ?? ERROR_MESSAGES.UNKNOWN
  return { ...base, ...overrides, code }
}

export class FoodToolError extends Error {
  readonly appError: AppError
  constructor(code: string, overrides: Partial<AppError> = {}) {
    const error = makeError(code, overrides)
    super(error.messageVi)
    this.name = 'FoodToolError'
    this.appError = error
  }
}
