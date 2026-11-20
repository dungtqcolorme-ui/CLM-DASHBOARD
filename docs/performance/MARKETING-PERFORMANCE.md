# Hiệu năng Marketing

Mỗi ô hiển thị p50 / p75 / p95 theo nearest rank. Cùng máy, cùng Chrome, chạy kịch bản trước rồi sau trên hai bản build production cục bộ. Mỗi bản có 32 lượt mở hoặc reload trên bốn kích thước, 24 lượt đo dùng lại tab trên desktop và 12 lượt đo API. Các bảng lịch sử đều qua chính sách RLS của PostgreSQL tạm. Giá trị LCP bằng 0 nghĩa là chưa nhận bản ghi tại thời điểm lấy mẫu và bị loại khỏi phép tính.

| Chỉ số | Trước | Sau | Mục tiêu |
|---|---:|---:|---|
| Mở Overview bằng phiên đã lưu (ms) | 909 / 1080 / 1651 | 914 / 963 / 992 | p75 ≤ 2.000 ms |
| Tải lại Overview (ms) | 865 / 896 / 942 | 877 / 889 / 932 | p75 ≤ 2.000 ms |
| Quay lại Campaigns đã mở (ms) | 62 / 66 / 80 | 63 / 72 / 88 | p75 ≤ 300 ms |
| Phản hồi phím Enter của menu Marketing (ms) | 9 / 12 / 33 | 8 / 9 / 22 | p75 ≤ 200 ms |
| Event Timing tương tác có mẫu (ms) | 32 / 40 / 48 | 32 / 32 / 64 | Chỉ báo lab |
| API Overview với 600 snapshot bổ sung (ms) | 63,3 / 71,2 / 130,8 | 11,7 / 12,7 / 30,5 | — |
| JSON từ API đó (byte) | 987549 / 987549 / 987549 | 3148 / 3148 / 3148 | — |
| TTFB trang cha (ms) | 6,9 / 13,5 / 76,6 | 6,9 / 10,4 / 20,2 | — |
| LCP trang cha có mẫu (ms) | 336 / 356 / 656 | 336 / 348 / 356 | ≤ 2.500 ms |
| CLS trang cha | 0,012 / 0,016 / 0,035 | 0,011 / 0,013 / 0,032 | ≤ 0,1 |
| JS trang cha, kích thước sau giải nén (byte) | 826963 / 826963 / 945649 | 826764 / 826764 / 929504 | — |
| Tổng transfer trang cha (byte) | 1277512 / 1277517 / 1325212 | 293366 / 293367 / 336748 | — |
| Số tác vụ trên 50 ms, trang cha | 0 / 1 / 2 | 0 / 0 / 2 | — |

## Theo viewport

| Kích thước | Mở lần đầu trước (ms) | Mở lần đầu sau (ms) | Reload trước (ms) | Reload sau (ms) |
|---|---:|---:|---:|---:|
| 1366×768 | 1504 / 1609 / 1651 | 956 / 966 / 985 | 864 / 865 / 942 | 838 / 876 / 932 |
| 1440×900 | 893 / 986 / 1080 | 914 / 972 / 992 | 895 / 896 / 900 | 908 / 910 / 915 |
| 1920×1080 | 897 / 909 / 957 | 890 / 958 / 959 | 870 / 898 / 913 | 833 / 877 / 889 |
| 390×844 | 849 / 879 / 915 | 878 / 880 / 963 | 827 / 846 / 885 | 863 / 888 / 889 |

## Chi phí và giới hạn

- Trang đầu chỉ nhận dữ liệu workspace đang sử dụng. Việc mở lịch sử mới tải snapshot theo entity, với chỉ mục có sẵn trên loại, ID và phiên bản. Bộ đo kiểm tra hai trang kế tiếp, đủ 601 phiên bản và phản hồi rỗng sau khi gỡ quyền team.
- Provider dùng chung dữ liệu trong bộ nhớ khi chuyển trang. Các lần tải chồng lên nhau được đánh số để phản hồi cũ không ghi đè lần đọc mới. Sau khi lưu, workspace đọc lại trạng thái nghiệp vụ hiện hành và quyền bằng JWT của tài khoản. Các lần đọc này cũng dùng phép chiếu gọn. Cache dùng chung công khai không chứa nội dung riêng.
- Kích thước ảnh thư viện thu nhỏ theo nhu cầu. Ảnh chỉ được trả khi người dùng còn quyền xem bản gốc. Panel dựng video và chức năng xuất báo cáo nạp khi mở. Chi tiết hình ảnh và thao tác có trong [báo cáo Marketing](MARKETING.md).
- Kết quả API gồm chi phí PostgreSQL tạm và JSON. Số byte này là độ dài nội dung phản hồi. TTFB trang cha, transfer và thời gian đến khi tương tác còn phụ thuộc khởi tạo iframe, bootstrap và bộ lập lịch trình duyệt. Số mẫu theo từng viewport là bốn mỗi hành trình, nên p95 riêng viewport bằng giá trị lớn nhất.
- Thời gian click/Enter đo bằng Playwright gồm cả thời gian chờ control. Event Timing chỉ lấy các tương tác đủ ngưỡng ghi 16 ms. Cần dữ liệu production để kết luận INP và độ trễ người dùng thực.

[Mẫu trước](evidence/marketing-before.json) · [mẫu sau](evidence/marketing-after.json) · [script đo](../../scripts/measure-marketing-workspace.mjs) · [điều kiện baseline](BASELINE.md)
