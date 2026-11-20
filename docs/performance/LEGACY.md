# Dashboard legacy · kiểm tra giao diện và bàn phím

Trên laptop 1366×768, lịch tuần bắt đầu tại **477 px** (trước 670 px). Công việc đầu tiên xuất hiện tại **532 px** (trước 758 px). Cả bảy cột ngày đều hiện trên laptop với thanh điều hướng thu gọn. Trên điện thoại 390×844, người dùng gặp lịch từ vị trí 747 px (trước 1485 px), mở bộ lọc khi cần và cuộn ngang ngay trong lịch để xem các ngày khác.

## Phạm vi và cách đọc

So sánh HTML, JS và CSS trong Git tại `7454aac` với cây làm việc. Playwright chạy Chrome 157.0.8103.80 trên macOS, hai hồ sơ tạm riêng biệt. Chrome nạp shell và các tài nguyên từ cùng phiên bản qua origin QA. Trang dùng dữ liệu minh họa nhất quán, bàn phím và chế độ giảm chuyển động. Thời gian fixture được cố định ở ngày 04/11/2026 để ca làm, lịch tuần và ngày hạn khớp nhau.

Mỗi bên có 144 phép đo ở 8 tab và 18 cấu hình. Các chiều rộng gồm 320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1366, 1440, 1536, 1920 và 2560 px. Có thêm chiều ngang 844×390. Mức zoom 100%, 125%, 150% và 200% được áp dụng bằng thiết lập của Chrome trên 1366×768. Harness đối chiếu lại chiều rộng CSS có hiệu lực. Bộ kích thước ghép chiều cao 600, 700, 768, 844, 900, 1024, 1080 và 1180 px.

Mỗi dòng JSON ghi chiều cao tài liệu, chiều cao nội dung trong khung nhìn, các vùng cuộn con, phần tràn ngang, vị trí các nút hành động và tên ảnh đối chiếu. Vùng cuộn con chỉ được đếm khi nội dung thật sự dài hoặc rộng hơn khung. Thuộc tính `visible` kiểm tra mép dưới của nút so với khung nhìn. Danh sách `oversized` kiểm tra các phần tử vượt ra ngoài trang sau khi loại vùng cuộn có chủ đích. [Số liệu trước](evidence/legacy/before/audit.json) · [Số liệu sau](evidence/legacy/after/audit.json)

## Vấn đề và thay đổi

| Mức độ | Khu vực | Khung nhìn | Nguyên nhân và ảnh hưởng | Thay đổi và kiểm chứng |
|---|---|---|---|---|
| Cao | Chuyển tab | Mọi kích thước | Chuyển khỏi tab nặng trước khi hai frame kế tiếp hoàn tất có thể làm trang tiếp theo giữ nguyên skeleton. | Trạng thái chờ gắn với lần điều hướng hiện tại. Trang nhẹ hiển thị ngay. Tab nặng đã dựng vẫn tính lại dữ liệu mới khi mở lại và bỏ qua lượt dựng skeleton. |
| Cao | Sidebar, menu Marketing, hộp thoại | Di động, tablet, zoom | Drawer mở qua lần dựng lại shell làm mất focus. Hộp thoại thiếu tên và thứ tự đóng chưa hỗ trợ nhiều lớp. | Drawer cập nhật tại chỗ, có tên, trạng thái mở, chặn focus ra nền và trả focus khi Escape. Dialog lấy tên từ tiêu đề và Escape đóng lớp trên cùng. |
| Cao | Điều hướng và bảng | 390 và 1366 px | Chữ trên thanh điều hướng, chú thích, tiêu đề bảng hoặc nút thêm chưa đủ tương phản. Một số khung cuộn không thể truy cập bằng bàn phím. | Điều chỉnh màu chữ và đặt vùng cuộn bảng, biểu đồ và lịch vào thứ tự Tab. |
| Vừa | Đối ngoại | 1366×768, 1440×900, di động | Khoảng cách dọc giữa thông tin tổng hợp, chỉ số nổi bật và biểu đồ kéo dài màn tổng quan. | Thu gọn phần đệm và khoảng trống. Trên điện thoại vẫn ưu tiên cảnh báo nguồn. |
| Vừa | Truyền thông | Tablet và laptop | Các hàng KPI, bộ lọc, đầu bảng và phân trang đẩy bảng nội dung xuống thấp. | Thu gọn đầu trang và bộ lọc, giảm đệm hàng. Các bộ lọc khóa, thời gian và PIC vẫn cùng miền dữ liệu với bảng. |
| Vừa | Ấn phẩm | Di động và laptop | Thẻ chi phí, tồn kho và biểu đồ chiếm nhiều hàng trước khi đến bảng. | KPI và đầu bảng gọn hơn. Bảng rộng và dãy biểu đồ cuộn riêng, truy cập được bằng bàn phím. |
| Vừa | Học bổng | Di động và laptop | Thẻ thống kê cao, bộ lọc mất nhiều chỗ. Debounce dựng lại trang làm mất điểm nhập tại ô tìm kiếm. | Thẻ và bộ lọc chia cột theo chiều rộng. Ô tìm giữ focus và con trỏ sau khi trả kết quả. |
| Vừa | Hiệu suất | 320–820 px | Ba mục Điểm, So sánh và Vinh danh buộc cuộn ngang. Trạng thái chưa chọn người đặt chiều cao tối thiểu lớn. | Ba mục xuống dòng trong cùng hàng và có thể bấm trực tiếp. Thông báo trống cao theo nội dung. |
| Cao | Task hàng ngày | 390×844, 1280×700, 1366×768 | Bảng tuần rộng tối thiểu 1792 px, thẻ KPI và bộ lọc chiếm gần cả màn hình laptop. | KPI nằm một hàng trên laptop, hai cột trên điện thoại. Bộ lọc di động có nút mở và hiển thị số điều kiện đang chọn. Tiêu đề công việc, người phụ trách, trạng thái và ca vẫn đọc được. |
| Vừa | Tài liệu | 390×844 | Ba KPI xếp dọc trước ô tìm kiếm và danh mục. | Đặt ba chỉ số cạnh nhau trên điện thoại, đưa tìm kiếm và danh mục lên sớm hơn. Đã mở nhóm và form thêm tài liệu trên hai kích thước. |
| Vừa | Tài khoản | 320–820 px | Bảng nhiều cột cần cuộn nội bộ. Nhãn cột mờ, một số màn thiếu cách focus trực tiếp vào vùng cuộn. | Giữ nguyên các cột nghiệp vụ và lệnh quản trị, thu gọn chiều cao hàng, làm rõ tiêu đề và hỗ trợ bàn phím. |

## Chiều cao tài liệu theo tác vụ

Đơn vị px. Mỗi ô ghi trước → sau. Bảng số liệu nhiều hàng, thư viện có tài liệu và lịch nhiều công việc tiếp tục cuộn dọc theo dữ liệu.

| Tab | 390×844 | 1366×768 | 1440×900 | Vùng cuộn con sau, 390 / 1366 |
|---|---:|---:|---:|---:|
| Đối ngoại | 2120 → 2014 | 966 → 886 | 966 → 900 | 0 / 0 |
| Truyền thông | 3990 → 3488 | 2577 → 2268 | 2589 → 2280 | 2 / 0 |
| Ấn phẩm | 2806 → 2587 | 2070 → 1899 | 2070 → 1899 | 3 / 2 |
| Học bổng | 2704 → 2373 | 1794 → 1621 | 1794 → 1623 | 2 / 1 |
| Hiệu suất | 844 → 844 | 768 → 768 | 900 → 900 | 0 / 0 |
| Task hàng ngày | 3122 → 2153 | 2133 → 1640 | 2133 → 1642 | 1 / 1 |
| Tài liệu | 1467 → 1108 | 1056 → 1050 | 1056 → 1050 | 0 / 0 |
| Quản lý tài khoản | 844 → 844 | 768 → 768 | 900 → 900 | 1 / 0 |

Có 0/144 trường hợp tràn ngang toàn trang trên bản sau. Bảng dữ liệu, biểu đồ kho và lịch tuần di động giữ vùng cuộn ngang riêng. Các khung ảnh ở sáu kích thước đại diện được đối chiếu bằng mắt với screenshot Chrome.

## Thao tác và khả năng tiếp cận

Axe-core 4.11.0 chạy các quy tắc có thẻ WCAG 2 A/AA, 2.1 A/AA và 2.2 AA ở 390×844 và 1366×768 trên 8 tab, tổng cộng 16 lần kiểm tra mỗi bản. Số lượt phần tử vi phạm qua các màn hình là **117 → 0**. Một thành phần dùng chung có thể xuất hiện trong kết quả của nhiều trang. Kết quả gốc có bộ chọn, quy tắc và mô tả tương phản cho từng phần tử.

| Kiểm tra tương tác | Trước | Sau |
|---|---|---|
| Focus đi vào drawer khi nhấn Enter | Lỗi | Đạt |
| Mở đủ tám trang con Marketing trong drawer | Đạt | Đạt |
| Mở Marketing trên điện thoại giữ lựa chọn rail desktop | Lỗi | Đạt |
| Tab từ lệnh cuối ở trong drawer | Lỗi | Đạt |
| Escape trả focus về nút mở menu | Lỗi | Đạt |
| Dialog tạo việc có tên truy cập | Lỗi | Đạt |
| Tab ở lại trong dialog | Đạt | Đạt |
| Đóng dialog trả focus về nút tạo việc | Đạt | Đạt |
| Chuyển nhanh từ tab nặng sang Truyền thông | Lỗi | Đạt |

Harness còn thực hiện **42 thao tác** trên màn hình điện thoại và laptop. Các luồng gồm lọc truyền thông, chọn khóa kho, tìm học bổng, đổi ba màn Hiệu suất, bộ lọc công việc, lịch tuần/tháng/danh sách, đổi tuần, mở chi tiết việc, mở nhóm tài liệu, form tài liệu, danh sách duyệt tài khoản, thông báo và hồ sơ. Chrome ghi nhận 0 ngoại lệ JavaScript. [Ảnh dialog trước](evidence/legacy/before/task-dialog-390x844.jpg) · [Ảnh dialog sau](evidence/legacy/after/task-dialog-390x844.jpg)

Bộ hồi quy Creative OS đã chạy 29 tổ hợp vai trò/trang qua Admin, Leader, Staff và Viewer, so sánh số liệu ở 5 phạm vi khóa, chụp 12 trạng thái và ghi nhận 0 lỗi JavaScript. Kiểm tra nguồn phát hành dashboard cũng đạt. [Kiểm tra vai trò và dữ liệu](../../scripts/test-creative-os.mjs) · [Kiểm tra nguồn shell](../../scripts/test-dashboard-release.mjs)

Bộ hồi quy bốn workspace đối chiếu với Git trước thay đổi đạt 47 trường hợp ngang bằng dữ liệu và 49 thao tác, gồm nhân bản task, đổi lịch, chỉnh sửa, cập nhật trạng thái và mở/tạo cuộc họp. Có 36 ảnh kiểm tra bổ sung, 0 ngoại lệ. Test giữ so sánh giá trị, biểu đồ, vai trò, trường và hành động. Tiêu chí bố cục hiện hành kiểm tra chiều cao, tràn nội dung, artwork và 17 layer Coloro. [Kiểm tra bốn workspace](../../scripts/test-workspaces.mjs)

UI UX Pro Max cung cấp tiêu chí vùng cuộn bảng và điều hướng bàn phím. Impeccable được dùng để đối chiếu lớp hiển thị thực tế. Bộ dò tĩnh còn nêu bốn dấu hiệu thẩm mỹ trong CSS HTML cũ và phân giải đường dẫn CSS theo thư mục tệp thay vì URL runtime. Đánh giá tương phản trong báo cáo được lấy trực tiếp từ axe trên trang đã nạp CSS. creative-ui-quality và Web Interface Guidelines được dùng để kiểm tra breakpoints, trạng thái giảm chuyển động, khả năng đặt tên, vị trí focus và điều khiển vùng cuộn. [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines)

## Thư viện ảnh

Mỗi ô mở hai ảnh chụp cùng route, kích thước và dữ liệu, theo thứ tự trước / sau.

| Tab | 390×844 | 768×1024 | 1280×700 | 1366×768 | 1440×900 | 1920×1080 |
|---|---|---|---|---|---|---|
| Đối ngoại | [Trước](evidence/legacy/before/doingoai-390x844.jpg) / [Sau](evidence/legacy/after/doingoai-390x844.jpg) | [Trước](evidence/legacy/before/doingoai-768x1024.jpg) / [Sau](evidence/legacy/after/doingoai-768x1024.jpg) | [Trước](evidence/legacy/before/doingoai-1280x700.jpg) / [Sau](evidence/legacy/after/doingoai-1280x700.jpg) | [Trước](evidence/legacy/before/doingoai-1366x768.jpg) / [Sau](evidence/legacy/after/doingoai-1366x768.jpg) | [Trước](evidence/legacy/before/doingoai-1440x900.jpg) / [Sau](evidence/legacy/after/doingoai-1440x900.jpg) | [Trước](evidence/legacy/before/doingoai-1920x1080.jpg) / [Sau](evidence/legacy/after/doingoai-1920x1080.jpg) |
| Truyền thông | [Trước](evidence/legacy/before/truyenthong-390x844.jpg) / [Sau](evidence/legacy/after/truyenthong-390x844.jpg) | [Trước](evidence/legacy/before/truyenthong-768x1024.jpg) / [Sau](evidence/legacy/after/truyenthong-768x1024.jpg) | [Trước](evidence/legacy/before/truyenthong-1280x700.jpg) / [Sau](evidence/legacy/after/truyenthong-1280x700.jpg) | [Trước](evidence/legacy/before/truyenthong-1366x768.jpg) / [Sau](evidence/legacy/after/truyenthong-1366x768.jpg) | [Trước](evidence/legacy/before/truyenthong-1440x900.jpg) / [Sau](evidence/legacy/after/truyenthong-1440x900.jpg) | [Trước](evidence/legacy/before/truyenthong-1920x1080.jpg) / [Sau](evidence/legacy/after/truyenthong-1920x1080.jpg) |
| Ấn phẩm | [Trước](evidence/legacy/before/anpham-390x844.jpg) / [Sau](evidence/legacy/after/anpham-390x844.jpg) | [Trước](evidence/legacy/before/anpham-768x1024.jpg) / [Sau](evidence/legacy/after/anpham-768x1024.jpg) | [Trước](evidence/legacy/before/anpham-1280x700.jpg) / [Sau](evidence/legacy/after/anpham-1280x700.jpg) | [Trước](evidence/legacy/before/anpham-1366x768.jpg) / [Sau](evidence/legacy/after/anpham-1366x768.jpg) | [Trước](evidence/legacy/before/anpham-1440x900.jpg) / [Sau](evidence/legacy/after/anpham-1440x900.jpg) | [Trước](evidence/legacy/before/anpham-1920x1080.jpg) / [Sau](evidence/legacy/after/anpham-1920x1080.jpg) |
| Học bổng | [Trước](evidence/legacy/before/hocbong-390x844.jpg) / [Sau](evidence/legacy/after/hocbong-390x844.jpg) | [Trước](evidence/legacy/before/hocbong-768x1024.jpg) / [Sau](evidence/legacy/after/hocbong-768x1024.jpg) | [Trước](evidence/legacy/before/hocbong-1280x700.jpg) / [Sau](evidence/legacy/after/hocbong-1280x700.jpg) | [Trước](evidence/legacy/before/hocbong-1366x768.jpg) / [Sau](evidence/legacy/after/hocbong-1366x768.jpg) | [Trước](evidence/legacy/before/hocbong-1440x900.jpg) / [Sau](evidence/legacy/after/hocbong-1440x900.jpg) | [Trước](evidence/legacy/before/hocbong-1920x1080.jpg) / [Sau](evidence/legacy/after/hocbong-1920x1080.jpg) |
| Hiệu suất | [Trước](evidence/legacy/before/baocao-390x844.jpg) / [Sau](evidence/legacy/after/baocao-390x844.jpg) | [Trước](evidence/legacy/before/baocao-768x1024.jpg) / [Sau](evidence/legacy/after/baocao-768x1024.jpg) | [Trước](evidence/legacy/before/baocao-1280x700.jpg) / [Sau](evidence/legacy/after/baocao-1280x700.jpg) | [Trước](evidence/legacy/before/baocao-1366x768.jpg) / [Sau](evidence/legacy/after/baocao-1366x768.jpg) | [Trước](evidence/legacy/before/baocao-1440x900.jpg) / [Sau](evidence/legacy/after/baocao-1440x900.jpg) | [Trước](evidence/legacy/before/baocao-1920x1080.jpg) / [Sau](evidence/legacy/after/baocao-1920x1080.jpg) |
| Task hàng ngày | [Trước](evidence/legacy/before/phoihop-390x844.jpg) / [Sau](evidence/legacy/after/phoihop-390x844.jpg) | [Trước](evidence/legacy/before/phoihop-768x1024.jpg) / [Sau](evidence/legacy/after/phoihop-768x1024.jpg) | [Trước](evidence/legacy/before/phoihop-1280x700.jpg) / [Sau](evidence/legacy/after/phoihop-1280x700.jpg) | [Trước](evidence/legacy/before/phoihop-1366x768.jpg) / [Sau](evidence/legacy/after/phoihop-1366x768.jpg) | [Trước](evidence/legacy/before/phoihop-1440x900.jpg) / [Sau](evidence/legacy/after/phoihop-1440x900.jpg) | [Trước](evidence/legacy/before/phoihop-1920x1080.jpg) / [Sau](evidence/legacy/after/phoihop-1920x1080.jpg) |
| Tài liệu | [Trước](evidence/legacy/before/tailieu-390x844.jpg) / [Sau](evidence/legacy/after/tailieu-390x844.jpg) | [Trước](evidence/legacy/before/tailieu-768x1024.jpg) / [Sau](evidence/legacy/after/tailieu-768x1024.jpg) | [Trước](evidence/legacy/before/tailieu-1280x700.jpg) / [Sau](evidence/legacy/after/tailieu-1280x700.jpg) | [Trước](evidence/legacy/before/tailieu-1366x768.jpg) / [Sau](evidence/legacy/after/tailieu-1366x768.jpg) | [Trước](evidence/legacy/before/tailieu-1440x900.jpg) / [Sau](evidence/legacy/after/tailieu-1440x900.jpg) | [Trước](evidence/legacy/before/tailieu-1920x1080.jpg) / [Sau](evidence/legacy/after/tailieu-1920x1080.jpg) |
| Quản lý tài khoản | [Trước](evidence/legacy/before/taikhoan-390x844.jpg) / [Sau](evidence/legacy/after/taikhoan-390x844.jpg) | [Trước](evidence/legacy/before/taikhoan-768x1024.jpg) / [Sau](evidence/legacy/after/taikhoan-768x1024.jpg) | [Trước](evidence/legacy/before/taikhoan-1280x700.jpg) / [Sau](evidence/legacy/after/taikhoan-1280x700.jpg) | [Trước](evidence/legacy/before/taikhoan-1366x768.jpg) / [Sau](evidence/legacy/after/taikhoan-1366x768.jpg) | [Trước](evidence/legacy/before/taikhoan-1440x900.jpg) / [Sau](evidence/legacy/after/taikhoan-1440x900.jpg) | [Trước](evidence/legacy/before/taikhoan-1920x1080.jpg) / [Sau](evidence/legacy/after/taikhoan-1920x1080.jpg) |

## Chạy lại và giới hạn

Từ thư mục gốc, dùng Playwright và Chrome đã cài, khai báo `CLM_AXE_PATH` trỏ đến `axe.min.js`. Chạy `node scripts/audit-legacy-layout.mjs before` và `node scripts/audit-legacy-layout.mjs after`. Biến `CLM_QA_RUNTIME` có thể trỏ tới package QA chứa Playwright và `CLM_QA_BROWSER` chọn kênh Chrome. Dùng hồ sơ tạm cho từng lần chạy. [Mã kiểm tra](../../scripts/audit-legacy-layout.mjs)

Kiểm tra hình học, bàn phím và axe dùng dữ liệu tổng hợp, Chrome desktop cùng zoom trình duyệt thật. Thiết bị cảm ứng vật lý, VoiceOver/NVDA và quy trình ghi dữ liệu trên môi trường có tài khoản thật chưa được kiểm chứng trong phép đo này. Các nút mở tài liệu hoặc hành động gọi dịch vụ ngoài chỉ được kiểm tra vị trí hoặc mở form fixture. Các tác vụ Marketing, đăng nhập, dữ liệu mạng và thời gian tải đầu phiên được báo cáo riêng.
