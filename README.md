# FoodClip

Xưởng làm video đồ ăn vặt ngay trên máy Windows. Từ một link TikTok đến video dọc 9:16 hoàn chỉnh: tách cảnh, viết prompt, tạo ảnh, tạo video, lồng giọng đọc và xuất video.

> **Trạng thái:** đã có Bước 1 (video nguồn hiện ngay, lấy cảnh, lưu Excel theo ngày), Bước 2 (Gemini viết prompt ảnh), Bước 3 (Google Flow tạo 4 ảnh mỗi cảnh trong Chrome riêng, kèm bật/tắt xoá logo), Bước Prompt video (Gemini viết prompt chuyển động) và bước xoá logo bằng Adobe Firefly (bật ngay trong Bước 3 để thành quy trình 8 bước). Các bước tạo video, dựng và xuất sẽ lần lượt được bật ở các chặng sau.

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

`ffmpeg`, `ffprobe` và `yt-dlp` được tìm trên `PATH` hoặc trong `CongCu` của thư mục dữ liệu. Nếu máy chưa có `yt-dlp`, FoodClip tự tải bản mới nhất vào `CongCu\yt-dlp.exe` ngay lần đầu bạn dán link video — bạn không phải cài tay.

## Chạy từ mã nguồn

```powershell
npm install
npm run dev
```

Lần đầu, FoodClip hỏi nơi lưu dữ liệu. Mặc định là `E:\FoodClip`. Nếu máy không có ổ E, hãy chọn một thư mục trên ổ còn nhiều chỗ. Chọn ổ xong, ứng dụng tự tạo thư mục con `FoodClip`.

## Mở app từ màn hình chính

Bản đóng gói nằm ở `E:\FoodClip\FoodClip.exe` và đã có lối tắt **FoodClip** trên màn hình chính. Nhấp đúp lối tắt là mở app; dữ liệu dự án cũng nằm trong `E:\FoodClip`, không bị chuyển sang ổ C.

Khi cần cập nhật bản mới sau này:

```powershell
npm run deploy:desktop
```

Lệnh này dựng bản chạy, chép sang `E:\FoodClip` rồi tạo lại lối tắt trên màn hình chính. Bộ cài đặt chia sẻ cho máy khác nằm trong `dist\FoodClip-0.4.0-setup.exe` (tạo bằng `npm run pack`).

### Tự cập nhật phiên bản

FoodClip có số phiên bản ở thanh trên. Khi có bản mới:

1. Header hiện nút **Phiên bản mới** kèm số phiên bản; bấm vào là tải và cập nhật ngay.
2. Trong **Cài đặt → Cập nhật phiên bản** có nút kiểm tra tay và ô khai báo kho phát hành GitHub.
3. `Ctrl+R` cũng kiểm tra bản mới; nếu có, FoodClip hiện lời mời cập nhật thay vì tải lại giao diện.
4. Tải xong, app báo sẽ tự đóng sau 3 giây, chép bản mới rồi tự mở lại. Bản mới dùng đúng dữ liệu cũ, không di chuyển dự án.

Bản phát hành đặt trên GitHub Releases của kho bạn khai báo (ví dụ `ten-tai-khoan/FoodClip`). Khi phát hành, chạy `npm run pack -- --publish always` với biến môi trường `GH_TOKEN`.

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
E:\FoodClip\
  output\video\    Mỗi ngày một thư mục DD-MM-YYYY chứa dự án và Excel
  KyNang\          Bản sao kỹ năng để bạn sửa
  TrinhDuyet\      Thư mục Chrome riêng cho từng tài khoản
  Nhac\            Nhạc nền
  NhatKy\          Nhật ký hoạt động
  CauHinh\         Cấu hình máy
  DuLieuApp\       Cơ sở dữ liệu SQLite
  TamThoi\         Tệp tạm
  CongCu\          ffmpeg, yt-dlp
  SaoLuu\          Bản sao lưu
```

Trên ổ C chỉ có một tệp nhỏ `%APPDATA%\FoodClip\goc.json` để nhớ đường dẫn. Không có dữ liệu dự án nào trên ổ C.

Mỗi ngày máy tính có một thư mục riêng, bên trong là từng dự án và một file Excel chung của ngày:

```
output\video\DD-MM-YYYY\
  Excel DD-MM-YYYY.xlsx
  <ten-du-an>\
    01_nguon\        Video gốc đã tải
    02_canh\         Ảnh xem trước từng cảnh
    .thumbs\         Ảnh thu nhỏ để xem nhanh
    03_prompt_anh\   Prompt ảnh
    04_anh_san_pham\ Ảnh sản phẩm ghép cho từng cảnh
    05_anh_flow\     Ảnh Flow tạo về
    05_prompt_video\ Prompt video
    06_video\        Clip đã tạo
    07_giong\        Giọng đọc
    08_xuat\         Video xuất cuối
```

## Bước 1: Lấy cảnh

- Dán link TikTok là FoodClip tự tải video về ngay và hiện trong khung nguồn; bấm Enter cũng tải. Nếu máy chưa có công cụ tải, FoodClip tự cài vào `CongCu` rồi tải tiếp.
- Kéo thả hoặc chọn video từ máy (`.mp4`, `.mov`, `.webm`) cũng được đưa vào dự án và hiện trong khung nguồn.
- Nút “Tải lại video” tải lại từ link hoặc file đã chọn; nút “Lấy cảnh” chỉ tách cảnh từ video đã có, không tải lại.
- FoodClip đọc thời lượng và tách cảnh bằng `ffmpeg`.
- Mỗi cảnh có ảnh xem trước; bạn có thể chọn, bỏ chọn, đổi thứ tự lên/xuống, khoá thứ tự hoặc xoá cảnh.
- Caption được tách hashtag tự động; thông tin sản phẩm được lưu cùng dự án.
- Sau khi tách cảnh, ứng dụng ghi một dòng vào file Excel của ngày trong `output\video\DD-MM-YYYY\Excel DD-MM-YYYY.xlsx`.
- Mọi thông tin nhập ở Bước 1 (link, caption, hashtag, tên sản phẩm, thông tin sản phẩm) được tự lưu; thoát ra vào lại vẫn còn.

## Bước 2: Gemini viết prompt ảnh

- FoodClip mở Gem trong cửa sổ Chrome riêng, tải toàn bộ ảnh cảnh theo đúng thứ tự 1 → n, gửi câu lệnh `@nano-banana-doi-boi-canh-san-pham`.
- Ô câu lệnh nằm ngay trong Bước 2, sửa xong bấm ra ngoài là tự lưu; nút “Câu lệnh chuẩn” trả về mặc định.
- Gem trả về bảng gồm Cảnh / Tên cảnh / Đính ảnh (và Prompt nếu có). FoodClip đọc bảng, ghép đúng ảnh đính kèm theo thứ tự Gem ghi (ví dụ cảnh 2 = ảnh 3 + ảnh 2) rồi lưu prompt vào từng cảnh.
- Bạn xem lại prompt và ảnh đính kèm, sửa tay nếu cần (bấm ra ngoài để tự lưu), rồi bấm “Xác nhận và sang Bước 3”.
- Xong việc, tab Gemini tự đóng để không tốn RAM/CPU.

## Bước 3: Tạo ảnh bằng Google Flow

- Mỗi cảnh chạy trong một tab Flow riêng, tối đa 4 tab cùng lúc. Mỗi tab tự tạo dự án mới, tải đúng ảnh sản phẩm + prompt của cảnh đó, tắt tác nhân mặc định, chọn tỉ lệ 9:16, chọn x4 rồi chạy.
- Flow báo “không tìm thấy dự án” thì FoodClip tự bấm “quay lại dự án” rồi tiếp tục.
- Ảnh trả về được tải ngay về `05_anh_flow` để xem nét. Bạn chọn ảnh ưng ý hoặc bấm “Làm lại” ngay trên ảnh đó (không tải lại ảnh sản phẩm).
- Nút “Chạy tất cả” chạy mọi cảnh còn thiếu; “Đóng Chrome Flow” đóng các tab Flow khi đã xong.
- Ngay trong Bước 3 có công tắc **Xoá logo**. Bật lên thì quy trình thành 8 bước, thêm bước Xoá logo bằng Adobe Firefly ngay sau bước này.
- Vùng logo chỉnh trực tiếp trong Bước 3 bằng toạ độ `x`, `y` tính theo % từ góc trên-trái ảnh 9:16, cùng chiều rộng và chiều cao vùng theo % ảnh. Mặc định: x 80,1% · y 88,9% · rộng 6,8% · cao 3,8%.
- Ảnh đã xoá logo lưu tên `canh_1`, `canh_2`… đúng thứ tự cảnh trong `04_anh\_tamanhxoalogo`.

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

- Giao diện tối mặc định, có nút chuyển nhanh giao diện sáng/tối ở thanh trên; lựa chọn được nhớ cho lần mở sau.
- Chữ dùng font Be Vietnam Pro mảnh, hiện đại; mọi chữ trên màn hình bằng tiếng Việt có dấu, không dùng thuật ngữ kỹ thuật.
- Nút nào cũng có chú thích cơ chế khi rê chuột; ô bắt buộc có nhãn “bắt buộc” kèm dòng gợi ý nhỏ.
- Cài đặt chỉ còn **Cập nhật phiên bản** và **Thư mục dữ liệu**. Thông số từng dịch vụ và câu lệnh Gem nằm ngay trong bước làm việc tương ứng.
- Phím tắt: `Ctrl+R` kiểm tra phiên bản mới, `F12` mở công cụ khi chạy từ mã nguồn.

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
