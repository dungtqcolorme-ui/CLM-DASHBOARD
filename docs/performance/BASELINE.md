# Mốc đối chiếu ColorME Creative OS

Mốc trước khi sửa là commit `7454aac89ea4ebc00b8192e9d2ed5072e8f46601`. Hai bản chạy ở chế độ Next production. Bộ số liệu trình duyệt dùng danh tính và bộ dữ liệu kiểm thử. Số liệu này cho phép so sánh chi phí ứng dụng, còn p75 của nhân viên trên Vercel cần số đo từ các phiên production thực.

## Điều kiện đo

Máy tham chiếu dùng Apple M2, RAM 8 GiB, macOS arm64, Node 24 và Chrome 157.

| Đường chạy | Phương pháp | Bằng chứng |
|---|---|---|
| Dashboard, đăng nhập mới, mở lại, chờ dữ liệu, đổi tab | Chrome tải ứng dụng Next. Backend loopback phục vụ dữ liệu 3.015 sự kiện. Các route Next kiểm tra phiên và đọc state như khi sử dụng bình thường. | [Phân rã thời gian theo từng bước, môi trường và phân vị](DASHBOARD.md) |
| Mở Marketing lần đầu, reload, chuyển qua lại Overview và Campaigns | Chrome headless 157 trên macOS arm64. Bốn viewport 390×844, 1366×768, 1440×900, 1920×1080. Bốn context mới cho mỗi viewport. Mỗi context thực hiện một lần mở và một lần reload. Đo đến khi chọn được Campaign trên dữ liệu đã tải. | [Mẫu trước thay đổi](evidence/marketing-before.json) · [mẫu sau thay đổi](evidence/marketing-after.json) |
| Thời gian xử lý API Marketing | 12 lần gọi handler trong cùng fixture, có tuần tự hóa JSON. Auth giả lập và PostgreSQL PGlite với RLS thật. Một Campaign, một nội dung và 600 bản ghi lịch sử bổ sung. | Các trường `apiSamples` trong hai tệp trên |
| Đăng nhập | 15 viewport, bao gồm 844×390 nằm ngang. Kiểm tra Tab, phím Enter và nút hiện mật khẩu. axe-core ở 390 và 1440. | [Trước](evidence/login/before/results.json) · [sau](evidence/login/after/results.json) |
| Dashboard legacy và tám mục Marketing | Ảnh chụp, chiều cao, cuộn, tràn ngang, thao tác bàn phím, axe và zoom theo từng trang | [Dashboard](LEGACY.md) · [Marketing](MARKETING.md) |

Playwright chặn các yêu cầu ra ngoài của fixture Marketing. Việc định tuyến request bằng Playwright cũng tắt HTTP cache của Chromium. “Reload” ở đây có cùng phiên. Lượt quay lại tab dùng router đã nạp và iframe đang gắn trên trang. Các thời gian từ Playwright bao gồm chi phí chờ phần tử sẵn sàng. TTFB đo từ Navigation Timing, tổng byte từ Resource Timing của trang cha, có thể không bao gồm mọi request trong iframe. Số mili giây Event Timing theo tương tác trong lab là chỉ báo độ trễ. INP thực địa cần cả vòng đời trang.

## Những điểm nghẽn quan sát được

- Lần mở Overview đọc cả bảng lịch sử trong phạm vi được phép, dù màn hình chỉ dùng trạng thái hiện tại. Fixture có 600 snapshot bổ sung trả về **987.549 byte JSON**. Phiên bản mới dùng cùng profile, vai trò, team và nội dung hiện tại với **3.148 byte**. Người dùng mở lịch sử ngay tại nội dung hoặc Campaign, mỗi lần tối đa 25 phiên bản. API mặc định vẫn đáp ứng ứng dụng khách cũ.
- Dashboard phải đợi profile trước phiên Dashboard. State của fixture dài 2.192.876 byte JSON. Trang đầu dùng dữ liệu từ nhiều bảng cùng lúc. Việc kiểm tra phiên và truyền state được tối ưu tại bước bootstrap. Bảng số đo Dashboard ghi riêng thời gian mạng, tải, phân tích và hiển thị.
- Đăng nhập tại 1366×768 có chiều cao 863 px trong bản cũ. Quy tắc cho laptop thấp dừng ở 760 px, khiến màn hình 768 px nhận khoảng đệm dành cho desktop cao. Ảnh chụp cùng kích thước xác nhận bố cục mới.
- Bộ test trình duyệt đo hình học của canvas 1080×1920 và đọc lại một pixel thumbnail sau khi đổi trang. Hai phép thử phân biệt được việc canvas bị cắt và việc thumbnail mất ảnh dù phần tử vẫn tồn tại.

## Kiểm tra hạ tầng đang hoạt động

Một request công khai tới trang đăng nhập Vercel trả HTTP 200 với TTFB 639 ms, tổng 639 ms, cache HIT tại điểm biên hkg1. Đây là một request chưa đăng nhập. Supabase báo project ở `ap-northeast-2`. Bốn bảng Marketing được xem qua thống kê tổng hợp pg_stat_user_tables có ước lượng 0 hàng sống tại thời điểm đọc. Dữ liệu mẫu 600 snapshot dùng để kiểm tra khi lịch sử tích lũy.

Connector Vercel trả 404 khi truy vấn cấu hình dự án bằng team và tên hiện có. Vì vậy vị trí function, gói cước và phân vị thực địa đang để trống. Không có thay đổi hạ tầng hoặc migration trong đợt cải tiến này.

## Đăng nhập và màn hình thấp

Form dùng chung màu chữ, màu thương hiệu, trạng thái focus và token chuyển động với Dashboard. Ở chiều cao thấp, khoảng cách giữa thương hiệu, form và footer thu lại. Ở điện thoại nằm ngang 844×390, thương hiệu và form xếp cạnh nhau. Thứ tự Tab qua email, mật khẩu và nút hiện mật khẩu đã được kiểm tra trong Chrome.

| Viewport | Chiều cao tài liệu trước → sau (px) | Đáy nút đăng nhập trước → sau (px) | Tràn ngang sau | Ảnh |
|---|---:|---:|---|---|
| 320×600 | 600 → 600 | 501 → 501 | Không | — |
| 360×700 | 700 → 700 | 551 → 551 | Không | — |
| 375×768 | 768 → 768 | 585 → 585 | Không | — |
| 390×844 | 844 → 844 | 623 → 623 | Không | [Trước](evidence/login/before/390x844.png) · [Sau](evidence/login/after/390x844.png) |
| 430×900 | 900 → 900 | 651 → 651 | Không | — |
| 768×1024 | 1024 → 1024 | 774 → 774 | Không | [Trước](evidence/login/before/768x1024.png) · [Sau](evidence/login/after/768x1024.png) |
| 820×1180 | 1180 → 1180 | 852 → 852 | Không | — |
| 1024×600 | 600 → 600 | 500 → 500 | Không | — |
| 1280×700 | 700 → 700 | 550 → 550 | Không | [Trước](evidence/login/before/1280x700.png) · [Sau](evidence/login/after/1280x700.png) |
| 1366×768 | 863 → 768 | 685 → 584 | Không | [Trước](evidence/login/before/1366x768.png) · [Sau](evidence/login/after/1366x768.png) |
| 1440×900 | 900 → 900 | 705 → 705 | Không | [Trước](evidence/login/before/1440x900.png) · [Sau](evidence/login/after/1440x900.png) |
| 1536×900 | 900 → 900 | 706 → 706 | Không | — |
| 1920×1080 | 1080 → 1080 | 796 → 796 | Không | [Trước](evidence/login/before/1920x1080.png) · [Sau](evidence/login/after/1920x1080.png) |
| 2560×1080 | 1080 → 1080 | 796 → 796 | Không | — |
| 844×390 | 723 → 390 | 623 → 328 | Không | — |
