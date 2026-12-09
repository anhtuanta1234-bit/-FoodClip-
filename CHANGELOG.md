# Nhật ký thay đổi

Mọi thay đổi đáng chú ý của FoodClip được ghi ở đây. Dự án đang trong quá trình xây dựng; số phiên bản chỉ mang tính tham chiếu.

## [0.4.0] – Tự cập nhật, tự tải công cụ, giao diện gọn hơn

### Cập nhật phiên bản

- Hiện số phiên bản ở thanh trên. Khi có bản mới, header hiện nút **Phiên bản mới** kèm số phiên bản; bấm là tải và cập nhật.
- Tải xong, FoodClip báo sẽ tự đóng sau 3 giây, chép bản mới rồi tự mở lại; dữ liệu dự án giữ nguyên.
- `Ctrl+R` kiểm tra bản mới và hiện lời mời cập nhật nếu có.
- Cài đặt có nút **Kiểm tra phiên bản mới** và ô **Kho phát hành GitHub** để trỏ tới nơi phát hành.
- Thêm cấu hình `publish` GitHub Releases cho `electron-builder`; phiên bản nâng lên 0.4.0.

### Bước 1: tải video từ link tự động

- Dán link là FoodClip tự tải video về ngay, hoặc bấm Enter; không còn báo “thiếu công cụ” rồi bắt người dùng tự cài.
- Nếu máy chưa có `yt-dlp`, FoodClip tự tải bản mới nhất vào `CongCu\yt-dlp.exe` và hiện tiến trình tải.
- Bỏ khung nhập Tên sản phẩm / Caption / Hashtag bị lặp lại ở giữa màn hình; các ô này chỉ còn ở cột trái.
- “Lấy cảnh” chỉ tách cảnh; “Tải lại video” tải lại từ link hoặc file đã chọn.

### Câu lệnh Gem và xoá logo

- Bỏ câu lệnh “bắt đầu làm”. Ảnh dùng đúng `@nano-banana-doi-boi-canh-san-pham`, video dùng đúng `@prompt-video-review-thực`.
- Ô câu lệnh Gem nằm ngay trong Bước 2 và bước Prompt video, tự lưu khi bấm ra ngoài, có nút trả về câu lệnh chuẩn.
- Bật/tắt xoá logo và chỉnh vùng logo chuyển vào Bước 3. Vùng logo dùng toạ độ `x`, `y` theo % từ góc trên-trái ảnh 9:16 cùng chiều rộng, chiều cao theo % ảnh (mặc định x 80,1 · y 88,9 · rộng 6,8 · cao 3,8).

### Cài đặt và giao diện

- Cài đặt chỉ còn **Cập nhật phiên bản** và **Thư mục dữ liệu**; thông số dịch vụ và câu lệnh Gem đã về đúng từng bước.
- Sửa giao diện sáng: thanh bên đọc được chữ, bỏ nền tối cứng.
- Font mảnh hơn, giảm độ đậm tiêu đề và nút, khoảng chữ gọn hơn cho dễ nhìn.

## [0.3.1] – Đóng gói FoodClip và biểu tượng đồ ăn

### Đã có

- Đổi tên hiển thị từ Food Tool sang **FoodClip** trên cửa sổ, khay hệ thống, lối tắt, bộ cài và toàn bộ giao diện.
- Biểu tượng mới hình chiếc bánh burger trên nền cam–hồng, dùng cho cửa sổ, taskbar, khay hệ thống và lối tắt.
- Sửa đường dẫn tài nguyên khi đóng gói: biểu tượng cửa sổ và khay hệ thống giờ đọc đúng từ thư mục tài nguyên của app đã đóng gói.
- Thêm lệnh `npm run deploy:desktop`: dựng bản chạy, chép sang `E:\FoodClip` và tạo lối tắt trên màn hình chính.
- Bộ cài đặt NSIS `FoodClip-0.3.1-setup.exe` tạo bằng `npm run pack`.
- Thanh trên gọn hơn: bỏ tiêu đề “Trang chủ”, bỏ nút “Tạo dự án” và bỏ ô tìm kiếm/bảng lệnh nhanh.
- Nhãn phiên bản hiển thị “Phiên bản 0.3.1” thay cho “Bản 0.3.1”.
- Dữ liệu vẫn giữ nguyên tại `E:\FoodTool`; tệp nhớ đường dẫn trên ổ C không đổi.

### Bước 2: Gemini viết prompt ảnh

- Mở Gem trong Chrome riêng, tải toàn bộ ảnh cảnh đúng thứ tự, gửi câu lệnh “bắt đầu làm”.
- Đọc bảng Gem trả về (Cảnh / Tên cảnh / Đính ảnh / Prompt), ghép ảnh đính kèm đúng thứ tự và lưu prompt cho từng cảnh.
- Màn hình Bước 2 hiển thị tiến trình, ảnh đính kèm và ô prompt sửa tay; nút xác nhận chuyển sang Bước 3.
- Có bộ đọc bảng Gem dùng chung và 10 kiểm thử đơn vị, kể cả trường hợp cảnh 2 = ảnh 3 + ảnh 2.
- Tự đóng tab Gemini khi đọc xong để nhẹ máy.

### Bước 3: Tạo ảnh bằng Google Flow

- Mỗi cảnh một tab Flow riêng, tối đa 4 tab mỗi Chrome; tự tạo dự án, tải ảnh + prompt của cảnh, tắt tác nhân mặc định, chọn 9:16, x4 rồi chạy.
- Tự xử lý khi Flow báo “không tìm thấy dự án” bằng nút “quay lại dự án”.
- Tải ảnh Flow về `05_anh_flow`, hiển thị 4 khung kèm % như Flow; chọn ảnh hoặc làm lại ngay trên ảnh đó.
- Nút “Chạy tất cả”, “Đóng Chrome Flow” và xác nhận sang Bước 4.

### Bước 1: video nguồn hiện ngay

- Dán link TikTok là FoodClip tự tải video và hiện trong khung nguồn; vẫn có nút “Tải lại video”.
- Chọn, kéo thả hoặc dán video từ máy thì video được đưa vào dự án và hiện trong khung nguồn trước.
- Nút “Lấy cảnh” chỉ tách cảnh từ video đã có, không tải lại video.

### Bước 4: Prompt video và xoá logo

- Bước Prompt video có giao diện giống Bước 2: tải toàn bộ ảnh đã chọn lên Gem đúng thứ tự cảnh, gửi câu lệnh `@prompt-video-review-thực`, đọc prompt video từng cảnh và xác nhận sang bước sau.
- Bật xoá logo trong Cài đặt thì quy trình thành 8 bước; Bước 4 là xoá logo bằng Adobe Firefly, các bước sau dồn lại. Mặc định tắt để giữ 7 bước.
- Firefly tự quét vùng logo cố định đã khai báo (vị trí + cỡ vùng), chạy từng cảnh hoặc “Chạy tất cả”, xem ảnh trước/sau, làm lại và đóng Chrome khi xong.
- Ảnh đã xoá logo lưu `canh_1`, `canh_2`… đúng thứ tự cảnh trong `04_anh\_tamanhxoalogo`.
- Cài đặt có câu lệnh Gem cho prompt ảnh và prompt video để đổi khi cần.

### Giao diện Bước 3

- Khung “Quá trình trên Google Flow” nằm ngang, dài toàn bộ màn hình; ảnh sản phẩm bên trái nhỏ, 4 ảnh Flow bên phải đúng tỉ lệ 9:16 kèm %.

## [0.3.0] — Chặng 2: Bước 1, Excel và sắp xếp cảnh

### Đã có

- Bước 1 trong màn Dự án: dán link TikTok hoặc kéo/chọn video từ máy.
- Tải/lưu video nguồn vào `01_nguon` của dự án (yt-dlp cho link, sao chép file cho video máy).
- Đọc thời lượng video và tách cảnh bằng ffmpeg (`select scene`), tạo ảnh xem trước cho từng cảnh.
- Tự tách caption/hashtag và lưu thông tin sản phẩm cùng dự án.
- Ghi một dòng vào Excel theo ngày `Excel\YYYYMMDD.xlsx`.
- Lưới cảnh: chọn/bỏ chọn, đổi thứ tự lên/xuống, khoá/mở khoá thứ tự, xoá cảnh.
- Nút “Sắp xếp theo thời gian” (dựa trên mốc thời gian trong video).
- Kiểm thử đơn vị cho tách caption/hashtag, dHash/độ giống cảnh, đọc mốc ffmpeg và tạo đoạn cảnh.
- Lệnh `npm run verify:step1` kiểm tra nhập video mẫu, tách cảnh và ghi Excel.

### Chưa có (sẽ làm ở chặng sau)

- Sắp xếp thông minh bằng Gemini (đang có sắp xếp theo thời gian làm phương án dự phòng).
- Gộp cảnh trùng tự động bằng dHash/histogram trong luồng tách thật (đã có hàm dùng chung, chưa nối hoàn chỉnh).
- Nâng nét 2K bằng Real-ESRGAN.
- Tải yt-dlp/ffmpeg tự động trong Cài đặt.
- Gọi Gemini để viết prompt và kiểm tra kỹ năng (chặng 3).
- Tự động tạo ảnh bằng Flow, tạo video bằng Firefly và Muse (chặng 4–6).
- Bàn dựng video, giọng đọc, nhạc nền và xuất video (chặng 7–8).

## [0.2.0] — Chặng 1: trình duyệt riêng và đăng nhập

### Đã có

- Mở Chrome thật cho từng tài khoản bằng cổng gỡ lỗi ngẫu nhiên, đọc cổng thật từ `DevToolsActivePort`.
- Xác minh quyền sở hữu phiên: cổng đang nghe phải thuộc đúng PID Chrome có `--user-data-dir` trùng thư mục hồ sơ của FoodClip.
- Không kết nối và không tắt Chrome bên ngoài; chỉ báo các cổng 9222–9232 do chương trình khác giữ.
- Danh sách phiên trong Chẩn đoán có PID, cổng, thư mục hồ sơ và nút “Đóng phiên” cho phiên đã xác minh.
- Mở lại ứng dụng sẽ nhận lại các phiên Chrome còn sống thay vì tạo phiên trùng hoặc xoá nhầm.
- Kiểm tra đăng nhập dựa trên dấu hiệu thật: cookie phiên Google, ô đăng nhập còn hiện trên Muse, địa chỉ cuối cùng của Flow, trạng thái do Adobe Firefly ghi.
- Khi không đủ dấu hiệu, ứng dụng trả “chưa rõ” và mời người dùng tự xác nhận bằng nút “Tôi đã đăng nhập xong”.
- Hộp thoại tài khoản hiện trạng thái phiên, thư mục Chrome riêng và các nút mở / kiểm tra / xác nhận / đóng phiên.
- Kiểm thử đơn vị cho quy tắc nhận biết đăng nhập, đọc `DevToolsActivePort`, đọc `netstat` và so khớp dòng lệnh Chrome.
- Lệnh `npm run verify:browser`: mở một Chrome lạ giữ cổng 9222, mở phiên FoodClip, kiểm tra cách ly, đóng phiên FoodClip rồi chứng minh Chrome lạ vẫn sống.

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
