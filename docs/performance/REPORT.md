# Nghiệm thu ColorME Creative OS V2/V3

Bản ứng viên ở nhánh `codex/creative-os-responsive-performance-v3`, so với commit `7454aac`. Dashboard tiếp tục dùng một sidebar, một iframe và dữ liệu nguyên vẹn cho các phép tính. Studio dùng thêm không gian cho canvas, lịch sử nội dung và panel video chỉ tải khi người dùng cần. Số đo bên dưới đến từ Chrome và bản build production trên máy Apple M2, với dữ liệu kiểm thử.

## Kết quả đối chiếu

| Hành trình (p75) | Trước | Sau | Mục tiêu | Kết quả lab |
|---|---:|---:|---:|---|
| Dashboard · mở lại ở 1366×768 với cache lạnh | 2.446 ms | 1.495 ms | 2.000 ms | Đạt |
| Dashboard · tải lại ở 1366×768 với cache ấm | 2.158 ms | 1.171 ms | 2.000 ms | Đạt |
| Dashboard · quay lại tab đã mở ở 1366×768 | 46 ms | 43 ms | 300 ms | Đạt |
| Mở Marketing Overview bằng phiên đã lưu | 1.080 ms | 963 ms | 2.000 ms | Đạt |
| Quay lại Campaigns đã mở | 66 ms | 72 ms | 300 ms | Đạt |
| Phím Enter mở/đóng menu Marketing | 12 ms | 9 ms | 200 ms | Đạt |
| Dashboard · mạng Slow 4G ở 1440×900 | 19.496 ms | 8.314 ms | 2.000 ms | Vượt mục tiêu |

Với 600 snapshot bổ sung, phản hồi API ban đầu của Marketing giảm từ 987.549 xuống 3.148 byte, thời gian xử lý p75 từ 71,2 xuống 12,7 ms. Dashboard của fixture 3.015 sự kiện truyền 42.000 byte gzip cho state thay cho 2.192.876 byte JSON. Mở lại tab Campaigns chậm hơn 6 ms ở p75 trong lần đo này và vẫn dưới ngân sách 300 ms.

## Giao diện và khả năng tiếp cận

| Phạm vi | Thay đổi quan sát được | Kiểm tra |
|---|---|---|
| Đăng nhập | Tại 1366×768, tài liệu cao 863 → 768 px. Ở 844×390 nằm ngang, chiều cao 723 → 390 px. Giữ nguyên form và các điều khiển. | 15 viewport, nút hiện mật khẩu bằng bàn phím và axe ở hai cỡ. [Ảnh và số đo](BASELINE.md#đăng-nhập-và-màn-hình-thấp) |
| Tám tab Dashboard | Thẻ công việc đầu tiên ở 1366×768 chuyển từ y=758 đến 532. Menu di động giữ focus. Chuyển tab nhanh trong lúc chờ dữ liệu mở đúng trang. | 144 tổ hợp, 9/9 thao tác điều hướng, 42 luồng chi tiết. Axe từ 117 lượt phần tử vi phạm xuống 0 trên 16 mẫu. [Bảng từng tab và 98 ảnh](LEGACY.md) |
| Tám mục Marketing và Campaign detail | Canvas Studio ở 1366×768 từ y=1.758 đến 549. Ảnh đầu Library từ y=1.426 đến 527. Ở 390×844, canvas từ y=2.569 đến 605. | 194 phép đo bố cục, 36 phép đo zoom Chrome thật và 58 ảnh mỗi bản. Axe từ sáu màn hình có vi phạm về 0 trong chín trạng thái quét. [Bảng từng trang và ảnh](MARKETING.md) |
| Motion, media và khảo sát màn hình nhỏ | Vòng hoạt ảnh Coloro hữu hạn, còn nhãn trạng thái khi giảm chuyển động. Thư viện dùng thumbnail đã xác thực. Canvas dọc vừa khung và carousel giữ hình xem trước khi đổi trang. | Kiểm tra ảnh, quyền bị thu hồi, Fit 1080×1920, thao tác bàn phím và các trạng thái Coloro trong luồng Studio. [Chi tiết](MARKETING.md) |

## Xác minh chức năng

- `pnpm verify` đạt lint, TypeScript, 228 unit/API, kiểm tra bản Dashboard và build Next production. Bộ Chromium Marketing qua 39 kiểm tra nghiệp vụ, không có lỗi JavaScript được ghi nhận. [Danh sách kiểm tra](evidence/marketing-regression.json)
- Bộ PostgreSQL tạm chạy các migration và kiểm tra hiện hành cho foundation, knowledge, creative, publishing, video, reports, KPI, task, lịch nội dung và thông báo. Kiểm tra reader mới xác nhận phân trang bằng cursor, đủ 601 phiên bản trong fixture và mất quyền đọc sau khi gỡ thành viên khỏi team.
- Kiểm thử bootstrap trong Chrome xác nhận tải lại state khi reload iframe, chọn đúng vai trò và thử lại sau lỗi phiên. Bốn request sai người, sai vai trò, đã thu hồi quyền hoặc khóa tài khoản đều trả 403 trước khi đọc Storage. [Bằng chứng xác thực](evidence/dashboard-auth.json)
- Kiểm tra legacy bao gồm các vai trò, bộ lọc, tạo và sửa task, đổi lịch, mở chi tiết cuộc họp, modal và drawer. Bảng cuộn nội bộ được giữ ở nơi cần xem đủ cột trên điện thoại. [Đối chiếu nghiệp vụ](LEGACY.md)
- Cấu hình và công cụ đã sử dụng có trong [bảng công cụ](TOOLS.md). Tệp mã, test và bằng chứng được liệt kê trong [danh mục tệp](FILES.md).

## Phạm vi kết luận

Đây là bản đã kiểm thử local. Chưa triển khai V2/V3 lên Vercel hoặc đo INP và p75 từ tài khoản production thực. Mạng Slow 4G vẫn vượt 2 giây. Shell HTML và tài sản trang đầu chiếm phần chính của đường tải còn lại trên mạng chậm. Dữ liệu lab không đủ để kết luận thay đổi vùng Vercel hoặc Supabase sẽ cải thiện trải nghiệm của người dùng Việt Nam. Safari, Firefox, VoiceOver và thiết bị cảm ứng vật lý chưa được nghiệm thu.

[Phân vị và waterfall Dashboard](DASHBOARD.md) · [phân vị, độ trễ API và byte của Marketing](MARKETING-PERFORMANCE.md) · [môi trường và mốc trước thay đổi](BASELINE.md)
