export const vi = {
  app: {
    name: 'FoodClip',
    tagline: 'Xưởng làm video đồ ăn vặt tự động'
  },
  nav: {
    process: 'QUY TRÌNH',
    manage: 'QUẢN LÝ',
    home: 'Trang chủ',
    skills: 'Kỹ năng',
    accounts: 'Tài khoản',
    guide: 'Hướng dẫn',
    settings: 'Cài đặt',
    collapse: 'Thu gọn thanh bên',
    expand: 'Mở rộng thanh bên',
    diagnostics: 'Chẩn đoán'
  },
  common: {
    save: 'Lưu',
    cancel: 'Huỷ',
    close: 'Đóng',
    delete: 'Xoá',
    remove: 'Xoá',
    retry: 'Thử lại',
    continue: 'Tiếp tục',
    back: 'Quay lại',
    next: 'Tiếp tục',
    open: 'Mở',
    add: 'Thêm',
    edit: 'Sửa',
    copy: 'Sao chép',
    copied: 'Đã sao chép',
    undo: 'Hoàn tác',
    apply: 'Áp dụng',
    search: 'Tìm kiếm',
    loading: 'Đang tải…',
    empty: 'Chưa có gì ở đây',
    all: 'Tất cả',
    yes: 'Có',
    no: 'Không',
    pause: 'Tạm dừng',
    resume: 'Tiếp tục',
    stop: 'Dừng',
    cancelJob: 'Huỷ',
    done: 'Xong',
    error: 'Lỗi',
    warning: 'Cảnh báo',
    info: 'Thông tin',
    success: 'Thành công',
    waiting: 'Đang chờ',
    queued: 'Xếp hàng',
    running: 'Đang chạy',
    review: 'Cần xem lại',
    locked: 'Chưa mở khoá',
    minutes: 'phút',
    seconds: 'giây',
    hours: 'giờ',
    today: 'Hôm nay',
    openFolder: 'Mở thư mục',
    copyPath: 'Sao chép đường dẫn',
    reload: 'Tải lại giao diện',
    paste: 'Dán',
    cut: 'Cắt',
    selectAll: 'Chọn tất cả',
    optional: 'không bắt buộc'
  },
  home: {
    morning: 'Chào buổi sáng',
    noon: 'Chào buổi trưa',
    afternoon: 'Chào buổi chiều',
    evening: 'Chào buổi tối',
    exportedToday: 'video đã xuất hôm nay',
    newProject: 'Dự án mới',
    newEmpty: 'Dự án trống',
    newFromTemplate: 'Từ mẫu',
    continueTitle: 'Tiếp tục dự án đang dở',
    continueAt: 'Bước {step}/7 · {name}',
    continueButton: 'Tiếp tục',
    statsToday: 'Hôm nay',
    statsFirefly: 'Lượt Firefly còn lại',
    statsMuse: 'Muse hôm nay',
    statsExported: 'Video đã xuất',
    searchPlaceholder: 'Tìm dự án…',
    filterAll: 'Tất cả',
    filterDoing: 'Đang làm',
    filterExported: 'Đã xuất',
    filterReview: 'Cần xem lại',
    sortNewest: 'Mới nhất',
    sortName: 'Tên A→Z',
    sortProgress: 'Gần xong nhất',
    emptyTitle: 'Chưa có dự án nào',
    emptyBody: 'Tạo dự án đầu tiên, dán link TikTok và để FoodClip lo phần còn lại.',
    openProject: 'Mở dự án',
    noProjectsMatch: 'Không tìm thấy dự án phù hợp',
    noProjectsMatchBody: 'Thử từ khoá khác hoặc bỏ bộ lọc.',
    projectStep: 'Bước {step}/7 · {name}',
    updatedAt: 'Cập nhật {value}',
    deleteTitle: 'Xoá dự án “{name}”?',
    deleteBody: 'Toàn bộ {files} file trong thư mục dự án sẽ bị xoá. Không thể hoàn tác.',
    deleteConfirm: 'Xoá hẳn',
    renameTitle: 'Đổi tên dự án',
    menuOpen: 'Mở thư mục',
    menuDuplicate: 'Nhân đôi',
    menuTemplate: 'Lưu làm mẫu',
    menuRename: 'Đổi tên',
    menuDelete: 'Xoá'
  },
  project: {
    stepOf: 'Bước {step}/7',
    lockedToast: 'Hoàn thành Bước {step} trước nhé',
    backHome: 'Về trang chủ',
    nextDisabled: 'Bước này sẽ hoàn thiện ở giai đoạn tiếp theo',
    upcoming: 'Khung giao diện đã sẵn sàng',
    upcomingBody: 'Phần xử lý của bước này sẽ được bật ở giai đoạn tiếp theo. Bạn vẫn có thể xem trước bố cục và quay lại bất cứ lúc nào.'
  },
  settings: {
    title: 'Cài đặt',
    searchPlaceholder: 'Tìm cài đặt…',
    saved: 'Đã lưu',
    resetGroup: 'Khôi phục mặc định nhóm này',
    general: 'Chung',
    download: 'Tải video & tách cảnh',
    gemini: 'Gemini',
    browser: 'Trình duyệt',
    flow: 'Tạo ảnh (Flow)',
    firefly: 'Xoá logo (Firefly)',
    muse: 'Tạo video (Muse)',
    excel: 'Excel',
    export: 'Xuất video',
    advanced: 'Nâng cao',
    storage: 'Dung lượng'
  },
  onboarding: {
    title: 'Chào mừng đến FoodClip',
    subtitle: '5 bước nhanh để bắt đầu làm video đầu tiên.',
    step1: 'Chọn nơi lưu dữ liệu',
    step2: 'Kiểm tra máy',
    step3: 'Thêm tài khoản',
    step4: 'Dán link Gem',
    step5: 'Làm thử',
    skip: 'Bỏ qua',
    start: 'Bắt đầu',
    finish: 'Vào FoodClip',
    dataRootLabel: 'Thư mục dữ liệu',
    dataRootHint: 'Video và ảnh rất nặng nên mình cất ở ổ E cho đỡ đầy ổ C.',
    changeFolder: 'Đổi thư mục',
    diskFree: 'Còn trống {value}',
    diskLow: 'Dung lượng còn ít, vẫn có thể tiếp tục nhưng nên dọn bớt.',
    chromeOk: 'Đã tìm thấy Google Chrome',
    chromeMissing: 'Chưa tìm thấy Chrome',
    ffmpegOk: 'ffmpeg sẵn sàng',
    ffmpegMissing: 'Thiếu ffmpeg',
    ramOk: 'RAM {value}',
    ramLow: 'RAM dưới 16 GB, nên đóng bớt ứng dụng khi chạy nhiều việc.',
    chooseChrome: 'Chọn đường dẫn Chrome',
    accountsHint: 'Bạn tự đăng nhập trong cửa sổ Chrome riêng của FoodClip. Tool không lưu mật khẩu.',
    gemHint: 'Dán link Gem đã chứa sẵn kỹ năng. Có thể bổ sung sau trong mục Kỹ năng.',
    gemPlaceholder: 'https://gemini.google.com/notebook/…',
    testRunTitle: 'Sẵn sàng làm video đầu tiên',
    testRunBody: 'Tạo một dự án trống rồi làm theo từng bước. Bạn có thể mở Hướng dẫn bất cứ lúc nào.',
    createTrial: 'Tạo dự án đầu tiên',
    needChrome: 'Cần tìm thấy Chrome trước khi tiếp tục.',
    needGem: 'Cần ít nhất link Gem cho ảnh và video.'
  },
  toast: {
    projectCreated: 'Đã tạo dự án “{name}”',
    projectDeleted: 'Đã xoá dự án “{name}”',
    reloadHint: 'Giao diện sẽ tải lại, việc đang chạy vẫn tiếp tục.',
    rootSaved: 'Đã lưu nơi lưu dữ liệu',
    copied: 'Đã sao chép',
    notImplemented: 'Tính năng đang được hoàn thiện',
    settingsSaved: 'Đã lưu cài đặt',
    skillSaved: 'Đã lưu kỹ năng',
    accountCreated: 'Đã thêm tài khoản {name}',
    accountRemoved: 'Đã xoá tài khoản {name}',
    chromeOpening: 'Đang mở Chrome riêng cho {name}…',
    chromeOpened: 'Đã mở cửa sổ Chrome riêng',
    chromeClosed: 'Đã đóng phiên trình duyệt',
    gemOk: 'Gem hoạt động',
    gemError: 'Không mở được link Gem'
  }
} as const

type Dict = Record<string, unknown>

export function t(path: string, vars?: Record<string, string | number>): string {
  const parts = path.split('.')
  let node: unknown = vi as unknown as Dict
  for (const part of parts) {
    if (node && typeof node === 'object' && part in (node as Dict)) {
      node = (node as Dict)[part]
    } else {
      return path
    }
  }
  let text = typeof node === 'string' ? node : path
  if (vars) {
    for (const [key, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${key}}`, String(value))
    }
  }
  return text
}

export default vi
