# Food Tool

Xưởng làm video đồ ăn vặt ngay trên máy Windows. Từ một link TikTok đến video dọc 9:16 hoàn chỉnh: tách cảnh, viết prompt, tạo ảnh, tạo video, lồng giọng đọc và xuất video.

> **Trạng thái:** đang ở chặng 0 — khung ứng dụng, giao diện, lưu trữ và quy trình nền đã chạy được. Các bước tự động với Gemini, Flow, Firefly, Muse sẽ lần lượt được bật ở các chặng sau. Ứng dụng chưa làm gì thay bạn trong trình duyệt ở bản này.

## Miễn phí và riêng tư

- Không tài khoản Food Tool, không đăng nhập, không máy chủ giấy phép.
- Không gửi dữ liệu, không thống kê, không quảng cáo. Toàn bộ xử lý nằm trên máy bạn.
- Không tạo tài khoản dịch vụ, không vượt xác minh, không gỡ watermark vô hình (SynthID).
- Chỉ dùng phiên Chrome do **bạn** tự đăng nhập. Không đọc, không sửa, không tắt Chrome bạn đang mở.

## Yêu cầu

| Thành phần | Ghi chú |
| --- | --- |
| Windows 10/11 64-bit | Ưu tiên Windows 11 |
| Google Chrome | Bản mới, cài ở đường dẫn mặc định hoặc chọn trong Cài đặt |
| Ổ dữ liệu còn trống | Khuyến nghị từ 30 GB cho video |
| RAM | 8 GB trở lên, 16 GB thoải mái hơn khi chạy song song |

`ffmpeg`, `ffprobe` và `yt-dlp` sẽ được đóng gói cùng bản phát hành ở chặng sau. Khi chạy từ mã nguồn, Food Tool tìm các công cụ này trên `PATH` và báo rõ nếu thiếu.

## Chạy từ mã nguồn

```powershell
npm install
npm run dev
```

Lần đầu, Food Tool hỏi nơi lưu dữ liệu. Mặc định là `E:\FoodTool`. Nếu máy không có ổ E, hãy chọn một thư mục trên ổ còn nhiều chỗ.

### Lệnh thường dùng

| Lệnh | Việc làm |
| --- | --- |
| `npm run dev` | Mở ứng dụng ở chế độ phát triển |
| `npm run build` | Dựng bản chạy |
| `npm start` | Chạy bản đã dựng |
| `npm run lint` | Kiểm tra mã nguồn |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy kiểm thử |
| `npm run icons` | Vẽ lại biểu tượng ứng dụng từ `resources/logo.svg` |
| `npm run verify:ui` | Mở bản dựng, chụp ảnh từng màn hình vào `.verify-shots` |
| `npm run pack` | Đóng gói bản cài Windows (sẽ hoàn thiện ở chặng cuối) |

## Dữ liệu nằm ở đâu

Mọi dữ liệu nặng nằm trong thư mục bạn chọn:

```
E:\FoodTool\
  App\            Tệp dùng chung của ứng dụng
  DuAn\           Từng dự án video
  Excel\          Bảng sản phẩm
  KyNang\         Bản sao kỹ năng để bạn sửa
  TrinhDuyet\     Thư mục Chrome riêng cho từng tài khoản
  Nhac\           Nhạc nền
  NhatKy\         Nhật ký hoạt động
  CauHinh\        Cấu hình máy
  DuLieuApp\      Cơ sở dữ liệu SQLite
  TamThoi\        Tệp tạm
  CongCu\         ffmpeg, yt-dlp
  SaoLuu\         Bản sao lưu
```

Trên ổ C chỉ có một tệp nhỏ `%APPDATA%\FoodTool\goc.json` để nhớ đường dẫn. Không có dữ liệu dự án nào trên ổ C.

Mỗi dự án có cấu trúc cố định:

```
DuAn\<ten-du-an>\
  01_nguon\        Video gốc đã tải
  02_canh\         Ảnh xem trước từng cảnh
  03_prompt_anh\   Prompt ảnh
  04_anh\          Ảnh đã tạo
  05_prompt_video\ Prompt video
  06_video\        Clip đã tạo
  07_giong\        Giọng đọc
  08_xuat\         Video xuất cuối
```

## Cách ly trình duyệt

- Mỗi tài khoản có một thư mục Chrome riêng trong `TrinhDuyet\`.
- Food Tool mở Chrome bằng cổng gỡ lỗi ngẫu nhiên (`--remote-debugging-port=0`) và đọc cổng thật từ `DevToolsActivePort`.
- Chỉ kết nối khi cổng thuộc đúng tiến trình Chrome do Food Tool vừa mở.
- Không quét, không kết nối và không tắt Chrome bên ngoài. Không dùng `taskkill /IM chrome.exe`.
- Khi cần bạn đăng nhập hoặc xác minh, ứng dụng dừng và hiện việc cần làm thay vì đoán.

## Giao diện

- Một giao diện tối duy nhất, bố cục gọn, thẻ 2–4 cột.
- Mọi chữ trên màn hình bằng tiếng Việt có dấu, không dùng thuật ngữ kỹ thuật.
- Phím tắt: `Ctrl+K` mở bảng lệnh, `Ctrl+R` tải lại giao diện, `F12` mở công cụ khi chạy từ mã nguồn.

## Kiến trúc

```
src/
  main/       Tiến trình chính: cửa sổ, IPC, SQLite, dịch vụ hệ thống
  preload/    Cầu nối an toàn, chỉ mở đúng API cần thiết
  renderer/   Giao diện React 19 + Tailwind
  shared/     Kiểu dữ liệu, hằng số, kiểm tra dùng chung
  workers/    Tiến trình nền cho trình duyệt và xử lý video
resources/    Biểu tượng, kỹ năng mặc định
scripts/      Vẽ biểu tượng, kiểm tra giao diện
tests/        Kiểm thử đơn vị
```

- Electron 45, React 19, TypeScript strict, Tailwind CSS, Radix UI, Zustand, TanStack Query.
- Cơ sở dữ liệu SQLite chạy trong tiến trình chính, bật WAL để đọc/ghi an toàn.
- Không dùng mô-đun native bên thứ ba, nên không cần biên dịch lại khi nâng Electron.

## Giấy phép

MIT. Xem [LICENSE](LICENSE).
