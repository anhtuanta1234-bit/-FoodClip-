# Food Tool

Xưởng làm video đồ ăn vặt ngay trên máy Windows. Từ một link TikTok đến video dọc 9:16 hoàn chỉnh: tách cảnh, viết prompt, tạo ảnh, tạo video, lồng giọng đọc và xuất video.

> **Trạng thái:** đang ở chặng 1 — đã mở được Chrome thật cho từng tài khoản, kiểm tra cách ly phiên và nhận biết đăng nhập bằng dấu hiệu thật. Các bước tự động với Gemini, Flow, Firefly, Muse sẽ lần lượt được bật ở các chặng sau. Ứng dụng chưa tự làm thay bạn trong trình duyệt ở bản này.

## Miễn phí và riêng tư

- Không tài khoản Food Tool, không đăng nhập, không máy chủ giấy phép.
- Không gửi dữ liệu, không thống kê, không quảng cáo. Toàn bộ xử lý nằm trên máy bạn.
- Không tạo tài khoản dịch vụ, không vượt xác minh, không gỡ watermark vô hình (SynthID).
- Chỉ dùng phiên Chrome do **bạn** tự đăng nhập. Không đọc, không sửa, không tắt cửa sổ Chrome bạn đang mở ngoài Food Tool.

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
| `npm run verify:browser` | Kiểm tra cách ly trình duyệt: một Chrome lạ giữ cổng 9222, Food Tool mở phiên riêng và không được đụng vào Chrome lạ |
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

- Mỗi tài khoản có một thư mục Chrome riêng trong `TrinhDuyet\`. Tài khoản Muse có thêm một thư mục cho từng phiên.
- Food Tool mở Chrome bằng cổng gỡ lỗi ngẫu nhiên (`--remote-debugging-port=0`) và đọc cổng thật từ `DevToolsActivePort`.
- Trước khi dùng, ứng dụng đối chiếu cổng đang mở với dòng lệnh của tiến trình Chrome: đúng PID, đúng thư mục hồ sơ mới được coi là phiên của Food Tool.
- Danh sách phiên trong Chẩn đoán hiện PID, cổng và thư mục hồ sơ. Chỉ phiên đã xác minh mới có nút “Đóng phiên”.
- Food Tool chỉ báo các cổng gỡ lỗi thường gặp (9222–9232) đang do chương trình khác mở, tuyệt đối không kết nối và không tắt chúng.
- Không quét, không kết nối và không tắt Chrome bên ngoài. Không dùng `taskkill /IM chrome.exe`.
- Khi cần bạn đăng nhập hoặc xác minh, ứng dụng dừng và hiện việc cần làm thay vì đoán.

## Tài khoản và đăng nhập

- Bạn tự đăng nhập trong cửa sổ Chrome riêng của từng tài khoản. Food Tool không nhận, không lưu mật khẩu.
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
