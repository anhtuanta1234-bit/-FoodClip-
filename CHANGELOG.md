# Nhật ký thay đổi

Mọi thay đổi đáng chú ý của Food Tool được ghi ở đây. Dự án đang trong quá trình xây dựng; số phiên bản chỉ mang tính tham chiếu.

## [0.2.0] — Chặng 1: trình duyệt riêng và đăng nhập

### Đã có

- Mở Chrome thật cho từng tài khoản bằng cổng gỡ lỗi ngẫu nhiên, đọc cổng thật từ `DevToolsActivePort`.
- Xác minh quyền sở hữu phiên: cổng đang nghe phải thuộc đúng PID Chrome có `--user-data-dir` trùng thư mục hồ sơ của Food Tool.
- Không kết nối và không tắt Chrome bên ngoài; chỉ báo các cổng 9222–9232 do chương trình khác giữ.
- Danh sách phiên trong Chẩn đoán có PID, cổng, thư mục hồ sơ và nút “Đóng phiên” cho phiên đã xác minh.
- Mở lại ứng dụng sẽ nhận lại các phiên Chrome còn sống thay vì tạo phiên trùng hoặc xoá nhầm.
- Kiểm tra đăng nhập dựa trên dấu hiệu thật: cookie phiên Google, ô đăng nhập còn hiện trên Muse, địa chỉ cuối cùng của Flow, trạng thái do Adobe Firefly ghi.
- Khi không đủ dấu hiệu, ứng dụng trả “chưa rõ” và mời người dùng tự xác nhận bằng nút “Tôi đã đăng nhập xong”.
- Hộp thoại tài khoản hiện trạng thái phiên, thư mục Chrome riêng và các nút mở / kiểm tra / xác nhận / đóng phiên.
- Kiểm thử đơn vị cho quy tắc nhận biết đăng nhập, đọc `DevToolsActivePort`, đọc `netstat` và so khớp dòng lệnh Chrome.
- Lệnh `npm run verify:browser`: mở một Chrome lạ giữ cổng 9222, mở phiên Food Tool, kiểm tra cách ly, đóng phiên Food Tool rồi chứng minh Chrome lạ vẫn sống.

### Chưa có (sẽ làm ở chặng sau)

- Tải video, tách cảnh, lọc cảnh trùng, nhập Excel (chặng 2).
- Gọi Gemini để viết prompt và kiểm tra kỹ năng (chặng 3).
- Tự động tạo ảnh bằng Flow, tạo video bằng Firefly và Muse (chặng 4–6).
- Bàn dựng video, giọng đọc, nhạc nền và xuất video (chặng 7–8).
- Đóng gói bộ cài Windows kèm ffmpeg, yt-dlp (chặng 8).

### Ghi chú kỹ thuật

- Giao tiếp DevTools dùng WebSocket có sẵn của Node trong tiến trình chính, không thêm thư viện điều khiển trình duyệt.
- Danh sách cookie đọc bằng `Storage.getCookies` ở cấp trình duyệt. Để nhận ra ô đăng nhập Muse, ứng dụng đọc tạm phần chữ hiển thị trên trang trong cửa sổ Chrome của chính tài khoản đó; không lưu nội dung này và không đọc mật khẩu.
- Chrome có cổng cố định không ghi `DevToolsActivePort` trên bản đang thử, nên bài kiểm tra cách ly dò cổng 9222 trực tiếp qua `netstat` thay vì dựa vào tệp này.
- Việc kiểm tra đăng nhập chỉ đổi cờ `logged_in` khi có dấu hiệu rõ; trạng thái “chưa rõ” giữ nguyên để người dùng tự xác nhận.

## [0.1.0] — Chặng 0: khung ứng dụng

### Đã có

- Cửa sổ Electron không viền, có thanh tiêu đề và nút thu nhỏ / phóng to / đóng riêng.
- Giao diện tối duy nhất, bố cục thẻ 2–4 cột, font Be Vietnam Pro đóng gói sẵn, chạy được khi không có mạng.
- Điều hướng và ghi nhớ màn hình đang mở; bảng lệnh `Ctrl+K`, menu chuột phải tiếng Việt có mục “Tải lại giao diện”.
- Các màn hình chính: Trang chủ, Dự án, Kỹ năng, Tài khoản, Hướng dẫn, Cài đặt, Chẩn đoán.
- Quy trình thiết lập lần đầu 4 bước, lưu tiến độ vào cơ sở dữ liệu.
- Chọn nơi lưu dữ liệu, mặc định `E:\FoodTool`; chỉ ghi một tệp con trỏ nhỏ trên ổ C.
- Tạo, đổi tên, nhân bản và xoá dự án kèm cấu trúc thư mục chuẩn; mỗi dự án có tệp `project.json` dự phòng.
- Cơ sở dữ liệu SQLite bật WAL, khoá ngoại và tự cập nhật thời gian sửa; đưa việc dở dang về trạng thái chờ khi mở lại.
- Bộ kỹ năng mẫu tiếng Việt cho prompt ảnh, prompt video và lời đọc; tạo bản sao trong thư mục dữ liệu để người dùng sửa.
- Quản lý tài khoản theo dịch vụ, tạo thư mục Chrome riêng cho từng tài khoản và từng phiên Muse.
- Hàng đợi có tạm dừng / tiếp tục, theo dõi tài nguyên máy và hai tiến trình nền tách biệt.
- Biểu tượng ứng dụng, biểu tượng khay hệ thống và bộ biểu tượng cửa sổ được vẽ từ một tệp SVG duy nhất.
- Kiểm thử đơn vị cho tên dự án, đường dẫn, link Gem/TikTok, định dạng hiển thị và cơ sở dữ liệu.
- Lệnh `npm run verify:ui` mở bản dựng thật và chụp ảnh từng màn hình để kiểm tra.
- Cấu hình đóng gói Windows (bộ cài NSIS và bản chạy trực tiếp), sẽ hoàn thiện ở chặng 8.

### Chưa có (sẽ làm ở chặng sau)

- Mở Chrome thật và kiểm tra cách ly phiên (chặng 1).
- Tải video, tách cảnh, lọc cảnh trùng, nhập Excel (chặng 2).
- Gọi Gemini để viết prompt và kiểm tra kỹ năng (chặng 3).
- Tự động tạo ảnh bằng Flow, tạo video bằng Firefly và Muse (chặng 4–6).
- Bàn dựng video, giọng đọc, nhạc nền và xuất video (chặng 7–8).
- Đóng gói bộ cài Windows kèm ffmpeg, yt-dlp (chặng 8).

### Ghi chú kỹ thuật

- Dùng `node:sqlite` đi kèm Electron 45 thay vì mô-đun native bên thứ ba, tránh phải biên dịch lại khi nâng cấp Electron. Cách này giữ nguyên WAL và lược đồ dữ liệu.
- Các mục “Mở để đăng nhập”, “Kiểm tra đăng nhập” và kiểm tra cách ly hiện trả về thông báo trung thực rằng chúng sẽ hoạt động ở chặng 1.
