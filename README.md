# FoodClip

Xưởng làm video đồ ăn vặt ngay trên máy Windows. Từ một link TikTok đến video dọc 9:16 hoàn chỉnh: tách cảnh, viết prompt, tạo ảnh, tạo video, lồng giọng đọc và xuất video.

> **Trạng thái:** đang ở chặng 2 — đã có Bước 1: dán link TikTok hoặc kéo video từ máy, tách cảnh bằng ffmpeg, tự tách caption/hashtag, ghi Excel theo ngày, sắp xếp/khoá thứ tự cảnh. Các bước tự động với Gemini, Flow, Firefly, Muse sẽ lần lượt được bật ở các chặng sau.

## Miễn phí và riêng tư

- Không tài khoản FoodClip, không đăng nhập, không máy chủ giấy phép.
- Không gửi dữ liệu, không thống kê, không quảng cáo. Toàn bộ xử lý nằm trên máy bạn.
- Không tạo tài khoản dịch vụ, không vượt xác minh, không gỡ watermark vô hình (SynthID).
- Chỉ dùng phiên Chrome do **bạn** tự đăng nhập. Không đọc, không sửa, không tắt cửa sổ Chrome bạn đang mở ngoài FoodClip.

## Yêu cầu

| Thành phần | Ghi chú |
| --- | --- |
| Windows 10/11 64-bit | Ưu tiên Windows 11 |
| Google Chrome | Bản mới, cài ở đường dẫn mặc định hoặc chọn trong Cài đặt |
| Ổ dữ liệu còn trống | Khuyến nghị từ 30 GB cho video |
| RAM | 8 GB trở lên, 16 GB thoải mái hơn khi chạy song song |

`ffmpeg`, `ffprobe` và `yt-dlp` đang được tìm trên `PATH` (hoặc trong `CongCu` của thư mục dữ liệu). Bản đóng gói hiện dùng các công cụ sẵn có trên máy; việc đóng gói kèm công cụ sẽ làm ở chặng sau.

## Chạy từ mã nguồn

```powershell
npm install
npm run dev
```

Lần đầu, FoodClip hỏi nơi lưu dữ liệu. Mặc định là `E:\FoodTool`. Nếu máy không có ổ E, hãy chọn một thư mục trên ổ còn nhiều chỗ.

## Mở app từ màn hình chính

Bản đóng gói nằm ở `E:\FoodClip\FoodClip.exe` và đã có lối tắt **FoodClip** trên màn hình chính. Nhấp đúp lối tắt là mở app; dữ liệu dự án vẫn nằm nguyên trong `E:\FoodTool`, không bị chuyển sang ổ C.

Khi cần cập nhật bản mới sau này:

```powershell
npm run deploy:desktop
```

Lệnh này dựng bản chạy, chép sang `E:\FoodClip` rồi tạo lại lối tắt trên màn hình chính. Bộ cài đặt chia sẻ cho máy khác nằm trong `dist\FoodClip-0.3.1-setup.exe` (tạo bằng `npm run pack`).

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
| `npm run verify:browser` | Kiểm tra cách ly trình duyệt: một Chrome lạ giữ cổng 9222, FoodClip mở phiên riêng và không được đụng vào Chrome lạ |
| `npm run verify:step1` | Kiểm tra Bước 1 bằng video mẫu: tạo dự án, tách cảnh, lưu Excel theo ngày |
| `npm run pack` | Tạo bộ cài đặt Windows trong `dist` |
| `npm run deploy:desktop` | Dựng bản chạy, chép sang `E:\FoodClip` và tạo lối tắt trên màn hình chính |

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

## Bước 1: Lấy cảnh

- Dán link TikTok hoặc kéo thả/chọn video từ máy (`.mp4`, `.mov`, `.webm`).
- FoodClip tải/lưu video vào `01_nguon`, đọc thời lượng và tách cảnh bằng `ffmpeg`.
- Mỗi cảnh có ảnh xem trước; bạn có thể chọn, bỏ chọn, đổi thứ tự lên/xuống, khoá thứ tự hoặc xoá cảnh.
- Caption được tách hashtag tự động; thông tin sản phẩm được lưu cùng dự án.
- Sau khi tách cảnh, ứng dụng ghi một dòng vào file Excel theo ngày trong `Excel\YYYYMMDD.xlsx`.

## Cách ly trình duyệt

- Mỗi tài khoản có một thư mục Chrome riêng trong `TrinhDuyet\`. Tài khoản Muse có thêm một thư mục cho từng phiên.
- FoodClip mở Chrome bằng cổng gỡ lỗi ngẫu nhiên (`--remote-debugging-port=0`) và đọc cổng thật từ `DevToolsActivePort`.
- Trước khi dùng, ứng dụng đối chiếu cổng đang mở với dòng lệnh của tiến trình Chrome: đúng PID, đúng thư mục hồ sơ mới được coi là phiên của FoodClip.
- Danh sách phiên trong Chẩn đoán hiện PID, cổng và thư mục hồ sơ. Chỉ phiên đã xác minh mới có nút “Đóng phiên”.
- FoodClip chỉ báo các cổng gỡ lỗi thường gặp (9222–9232) đang do chương trình khác mở, tuyệt đối không kết nối và không tắt chúng.
- Không quét, không kết nối và không tắt Chrome bên ngoài. Không dùng `taskkill /IM chrome.exe`.
- Khi cần bạn đăng nhập hoặc xác minh, ứng dụng dừng và hiện việc cần làm thay vì đoán.

## Tài khoản và đăng nhập

- Bạn tự đăng nhập trong cửa sổ Chrome riêng của từng tài khoản. FoodClip không nhận, không lưu mật khẩu.
- Nút “Kiểm tra đăng nhập” chỉ dựa trên dấu hiệu thật đọc được trong phiên: cookie phiên Google, ô đăng nhập còn hiện trên Muse, địa chỉ cuối cùng của Flow và trạng thái do chính Adobe Firefly ghi lại.
- Không đủ dấu hiệu thì ứng dụng trả “chưa rõ” và mời bạn bấm “Tôi đã đăng nhập xong” sau khi tự nhìn cửa sổ Chrome. Không đoán bừa để tránh báo sai.
- Xoá tài khoản sẽ xoá thư mục Chrome riêng của tài khoản đó; nếu Chrome đang mở, dữ liệu có thể còn lại cho tới khi bạn tự đóng cửa sổ.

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
scripts/      Vẽ biểu tượng, kiểm tra giao diện và kiểm tra cách ly trình duyệt
tests/        Kiểm thử đơn vị
```

- Electron 45, React 19, TypeScript strict, Tailwind CSS, Radix UI, Zustand, TanStack Query.
- Cơ sở dữ liệu SQLite chạy trong tiến trình chính, bật WAL để đọc/ghi an toàn.
- Không dùng mô-đun native bên thứ ba, nên không cần biên dịch lại khi nâng Electron.

## Giấy phép

MIT. Xem [LICENSE](LICENSE).
