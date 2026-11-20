# Hiệu năng dashboard đã đăng nhập

Mốc trước là commit `7454aac89ea4ebc00b8192e9d2ed5072e8f46601`. Trình duyệt Chrome thật mở ứng dụng Next production, xác nhận tổng quan đã có dữ liệu, bấm Truyền thông rồi quay lại Đối ngoại. API Next, kiểm tra danh tính, xác thực vai trò, thiết lập cookie, iframe và cầu RPC đều chạy từ mã ứng dụng. Supabase Auth, REST, RPC ghi nhận truy cập và đối tượng Storage được thay bằng một máy chủ HTTP trên loopback trả dữ liệu tổng hợp. Phép đo này xác định chi phí ứng dụng trong phòng thử nghiệm. Độ trễ vùng Supabase/Vercel và phân vị của nhân viên thực tế cần đo trên môi trường triển khai.

[Bộ đo trình duyệt](../../scripts/benchmark-dashboard.mjs) · [Backend dùng để thử](../../scripts/dashboard-performance-fixture.mjs) · [55 mẫu trước](evidence/dashboard-before.json) · [55 mẫu sau](evidence/dashboard-after.json)

## Thời gian đến khi có thể thao tác

Mỗi ô là **p50 / p75 / p95**, đơn vị ms. Có 5 mẫu cho mỗi tổ hợp. Phân vị dùng nearest rank nên p95 ở đây là mẫu lớn nhất. Cold mở context mới với phiên Auth đã lưu và cache HTTP trống. Warm tải lại trên cùng context, cùng người dùng, cache trình duyệt hoạt động. Mốc bắt đầu là `navigationStart`. Mốc kết thúc là khi React đã mở tương tác iframe và tổng quan thật đã có trong DOM.

| Viewport | Hành trình | Trước (ms) | Sau (ms) | Mục tiêu p75 |
|---|---|---:|---:|---|
| 1366×768 | Trở lại, cache lạnh | 2 282 / 2 446 / 2 532 | 1 339 / 1 495 / 1 743 | Đạt 2.000 ms |
| 1366×768 | Tải lại, cache ấm | 2 067 / 2 158 / 2 324 | 1 160 / 1 171 / 1 174 | Đạt 2.000 ms |
| 1440×900 | Trở lại, cache lạnh | 2 495 / 3 288 / 3 826 | 1 265 / 1 281 / 1 336 | Đạt 2.000 ms |
| 1440×900 | Tải lại, cache ấm | 2 083 / 2 088 / 2 463 | 1 136 / 1 138 / 1 140 | Đạt 2.000 ms |
| 1920×1080 | Trở lại, cache lạnh | 2 162 / 2 163 / 2 248 | 1 216 / 1 219 / 1 241 | Đạt 2.000 ms |
| 1920×1080 | Tải lại, cache ấm | 2 050 / 2 051 / 2 057 | 1 110 / 1 111 / 1 113 | Đạt 2.000 ms |
| 390×844 | Trở lại, cache lạnh | 2 159 / 2 160 / 2 210 | 1 218 / 1 221 / 1 248 | Đạt 2.000 ms |
| 390×844 | Tải lại, cache ấm | 2 054 / 2 056 / 2 057 | 1 112 / 1 114 / 1 120 | Đạt 2.000 ms |
| 1440×900 | Đăng nhập bằng mật khẩu | 2 733 / 2 820 / 4 295 | 1 536 / 1 536 / 1 558 | 1 536 ms so với mốc 2.000 ms |
| 1440×900 | Mạng chậm | 19 460 / 19 496 / 19 602 | 8 273 / 8 314 / 8 334 | 8 314 ms so với mốc 2.000 ms |
| 1440×900 | Backend chậm | 3 252 / 3 261 / 3 318 | 1 995 / 1 998 / 2 006 | 1 998 ms so với mốc 2.000 ms |

## Tương tác trong iframe đã mở

Thời gian tab tính từ sự kiện click thật trên điều hướng tới khi nội dung đích hiển thị và trình duyệt đi qua hai callback animation frame. Người dùng mobile mở menu trước khi bấm tab. Lần quay lại Đối ngoại dùng tab đã nạp. Các lượt dưới đây lấy từ hành trình tải lại. Cùng iframe giữ dữ liệu và trạng thái điều hướng trong mỗi phiên.

| Viewport | Mở Truyền thông, p75 trước → sau (ms) | Quay lại Đối ngoại trước, p50 / p75 / p95 (ms) | Sau, p50 / p75 / p95 (ms) | Mục tiêu p75 |
|---|---:|---:|---:|---|
| 1366×768 | 78 → 102 | 43 / 46 / 743 | 43 / 43 / 103 | Đạt 300 ms |
| 1440×900 | 55 → 64 | 44 / 49 / 53 | 42 / 42 / 44 | Đạt 300 ms |
| 1920×1080 | 54 → 53 | 42 / 42 / 42 | 41 / 42 / 42 | Đạt 300 ms |
| 390×844 | 45 → 44 | 42 / 42 / 44 | 41 / 41 / 42 | Đạt 300 ms |

## Waterfall và tải trên main thread

Số liệu p75 của phiên trở lại, cache lạnh, 1440×900. Với hai yêu cầu shell và state đang chạy song song, tổng các khoảng riêng sẽ lớn hơn thời gian thực. Khoảng iframe sau tải HTML bao gồm đọc state, JS, khởi tạo DOM và commit ở trang cha. LCP và CLS trang cha đo riêng với iframe. LCP trang cha có thể thuộc loader. Event Timing là tương tác lab có interactionId, với ngưỡng ghi 16 ms. INP thực địa cần dữ liệu trong toàn bộ vòng đời các phiên sử dụng.

| Giai đoạn hoặc dung lượng | Trước | Sau |
|---|---:|---:|
| Mốc bắt đầu đọc phiên Auth (ms) | 364,8 | 307,4 |
| Từ đọc phiên tới request xác thực đầu tiên (ms) | 9,7 | 2,0 |
| GET hồ sơ độc lập (ms) | 114,4 | — |
| POST thiết lập phiên (ms) | 155,0 | 152,5 |
| GET user ở Supabase mô phỏng (ms) | 46,3 | 45,6 |
| Đọc hàng profiles ở backend (ms) | 46,1 | 46,2 |
| Đọc vai trò ở backend (ms) | 46,2 | 46,6 |
| Tải object Storage ở backend (ms) | 69,7 | 70,1 |
| TTFB HTML trang cha (ms) | 45,6 | 26,1 |
| Bắt đầu iframe so với điều hướng chính (ms) | 712,3 | 468,5 |
| TTFB shell riêng tư (ms) | 118,9 | 110,6 |
| Tải body shell (ms) | 858,3 | 492,8 |
| Shell, byte body đã truyền | 1 114 847 | 1 118 127 |
| TTFB state (ms) | 192,5 | 169,8 |
| Tải body state (ms) | 1 296,7 | 35,7 |
| State, byte body đã truyền | 2 192 876 | 42 000 |
| JSON gốc, byte | 2 192 876 | 2 192 876 |
| JSON.parse thật trong iframe (ms) | 14,8 | 12,0 |
| Iframe sau khi nhận xong HTML tới ready (ms) | 1 483,2 | 230,7 |
| Render đồng bộ đầu tiên trong iframe (ms) | 247,0 | 46,5 |
| LCP trang cha (ms) | 728,0 | 488,0 |
| LCP iframe (ms từ khi bắt đầu iframe) | 2 560,0 | 920,0 |
| CLS trang cha | 0,0119 | 0,0114 |
| CLS iframe | 0,0000 | 0,0000 |
| Tương tác Event Timing dài nhất (ms) | 464 | 96 |
| Số long task trước khi dùng được, observer ở parent | 3 | 2 |
| Tổng phần long task vượt 50 ms trước khi dùng được (ms) | 849 | 116 |
| JS đã giải mã, trang cha (byte) | 743 708 | 743 939 |
| Byte mạng tới khi quan sát thấy dashboard sẵn sàng, CDP | 3 624 394 | 1 480 365 |

Bài đo độc lập trên cùng JSON, 10 lần sau khởi động, cho p75 giải nén và chuyển UTF-8 thành text trên Node là 4,8 ms. Giá trị này mô tả công việc cũ trong route GET. Sau sửa, Chrome ở 2× CPU giải nén và đọc text từ blob trong RAM mất 9,8 ms, sau đó JSON.parse mất 9,3 ms. Đây là chi phí CPU và lập lịch khi đầu vào đã có đủ byte. Trong luồng thực, DecompressionStream đọc đồng thời trong lúc tải.

## Thay đổi và giới hạn

- POST bootstrap trả về hồ sơ đã xác thực cùng phiên khi chỉ có một vai trò hoặc vai trò đã lưu vẫn hợp lệ. Người có nhiều vai trò tiếp tục thấy màn chọn quyền. Mỗi request shell và state vẫn kiểm tra token qua Auth, đọc trạng thái tài khoản và quyền hiện tại bằng client của người dùng. Cookie, active role và phạm vi người dùng của từng tab phải khớp. Ghi nhận last-seen giữ nguyên ranh giới một lượt mở ứng dụng.
- State trọn vẹn là đầu vào của `normalizeDB()`, các phép tính và thao tác lưu thay thế toàn bộ object. API chuyển tiếp nguyên byte của `main.json.gz` cho caller gửi `X-CLM-State-Accept: gzip`. Trình duyệt đọc stream qua DecompressionStream, rồi iframe parse một lần. Client cũ nhận JSON, Storage cũ có `main.json` vẫn tải được. Thử mã hóa gzip cho HTML ở route handler cho thấy Next production loại bỏ Content-Encoding. Shell dùng HTML thông thường. Cache server chỉ chứa template shell dùng chung. Avatar ký URL và đọc template đồng thời sau kiểm tra quyền.
- Cache state tồn tại trong bộ nhớ của một lần khởi động, được xóa khi iframe sẵn sàng hoặc hủy. State, shell và phản hồi xác thực riêng tư dùng no-store. RPC cũ nay đọc lại qua API có xác thực. Ứng dụng xóa cache trình duyệt `clm-dashboard-state-v1` của bản cũ. Yêu cầu lưu đang xếp hàng giữ người dùng và thế hệ phiên ban đầu. Tải lại iframe đọc trạng thái mới.
- Layout đã có sẵn outlet và portal Marketing, cho phép điều hướng nội bộ giữ nguyên iframe. Nhánh này tiếp tục dùng cơ chế đó. Ở Slow 4G, body HTML shell là 1.118.127 byte và mất 6.079 ms ở p75 để tải. Bước đo tiếp theo là đo content encoding thực tế từ vùng triển khai và phân tích phần JS/CSS bất biến có thể tách ở ranh giới có xác thực. Cache chung của CDN chỉ phù hợp với asset công khai đã rà soát.
- Backend chậm và đăng nhập mới bao gồm xác thực bên ngoài, truy vấn quyền, ghi last-seen và tải Storage. Harness có độ trễ cố định với ít dòng trong bảng quyền. Số đo này không cung cấp căn cứ đổi index, region hoặc gói Vercel. Không có thay đổi schema/RLS hoặc cấu hình triển khai.

## Kiểm tra quyền và phục hồi

Chrome đã thực hiện bốn kịch bản trên cùng bản dựng sau tối ưu. Khi RPC thiết lập phiên trả lỗi, người dùng thử lại thành công và chỉ có một lần tải object được cấp quyền. Tài khoản đa vai trò dừng ở trình chọn quyền, sau đó mở dashboard dưới đúng vai trò Viewer. Khi tải lại riêng iframe, Storage nhận đúng một lượt đọc mới. Bốn yêu cầu có phạm vi người dùng sai, vai trò sai, vai trò đã thu hồi hoặc tài khoản đã khóa đều trả HTTP 403 trước khi đọc object. [Kết quả Chrome](evidence/dashboard-auth.json)

Ba bộ test Node chạy đồng thời có 21 phép thử đạt, gồm hủy khi lỗi/timeout, cô lập phiên, transport gzip/JSON, khóa tài khoản và ghi nhận truy cập. Mã nguồn dashboard được build để đo đã được đối chiếu theo SHA-256 với trang React hiện tại, các route dashboard, bootstrap, xử lý phiên, shell HTML và các script giao diện chính. [Test bootstrap](../../tests/dashboard-bootstrap.test.mjs) · [Test transport](../../tests/dashboard-transport.test.mjs) · [Test tài khoản](../../tests/account-api.test.mjs)

## Chạy lại

Trong bản checkout cần đo, dùng cùng phiên bản Node/pnpm và thư viện dự án. Build và start với cấu hình Supabase giả lập dưới đây. Giữ trống cổng 3574 để trình đo tự mở backend. Không sao chép file môi trường production vào thư mục thử.

```sh
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3574
export NEXT_PUBLIC_SUPABASE_ANON_KEY=performance-fixture-anon
export SUPABASE_SERVICE_ROLE_KEY=performance-fixture-server
pnpm exec next build --webpack
pnpm exec next start -H 127.0.0.1 -p 3572
```

Ở terminal khác, chạy từ checkout có bộ đo. Tham số thứ hai là thư mục nguồn dùng để dựng **fixture**. Dùng cùng bản nguồn mốc cho cả hai lượt. Nếu Playwright nằm trong runtime QA ngoài dự án, đặt CLM_QA_RUNTIME thành đường dẫn tuyệt đối tới package.json của runtime đó. Chrome dùng chế độ headless.

```sh
node scripts/benchmark-dashboard.mjs http://127.0.0.1:3572 /path/to/baseline tmp/dashboard-before.json 5
node scripts/benchmark-dashboard.mjs http://127.0.0.1:3572 /path/to/baseline tmp/dashboard-auth.json security
node --test tests/dashboard-bootstrap.test.mjs tests/dashboard-transport.test.mjs tests/account-api.test.mjs
```

Bản sau chạy lệnh tương tự với server và file kết quả riêng. Có thể bật `CLM_ENFORCE_PERF_BUDGET=1` để trả exit code 1 khi vượt p75 trên các viewport được đo. Chrome dùng CPU throttle 2×. Mạng thường đặt 25 ms, tải xuống 2.500.000 byte/s. Slow 4G dùng 150 ms và 200.000 byte/s. Backend thường chờ 45 ms mỗi thao tác, 70 ms cho Storage. Backend chậm chờ 180 ms và 600 ms. Trình duyệt chặn HTTPS bên ngoài. Bộ dữ liệu 3.015 sự kiện có 2.192.876 byte UTF-8 và 42.000 byte trong Storage gzip.

Chromium ghi nhận phiên bản 157.0.8103.79 ở bản trước và 157.0.8103.80 ở bản sau. Khác biệt bản vá và tải CPU nền có thể ảnh hưởng các số đo trên main thread. Dung lượng body do Resource Timing ghi nhận và số lượt request được kiểm tra độc lập.
