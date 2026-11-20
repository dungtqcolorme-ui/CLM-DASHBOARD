# Công cụ và phạm vi áp dụng

| Công cụ | Trạng thái trong đợt này | Công việc |
|---|---|---|
| Serena, RTK | Đã dùng | Kích hoạt repo TypeScript, tra cứu symbol và đối chiếu diff có phạm vi. |
| UI UX Pro Max, Impeccable | Đã dùng | Kiểm tra thứ tự thông tin, mật độ, reflow, điều khiển cảm ứng, focus và trạng thái mở rộng của các panel. |
| Vercel Web Design Guidelines, Vercel React Best Practices | Đã dùng | Đối chiếu điều hướng bằng bàn phím, giảm chuyển động, giới hạn waterfall và phạm vi dữ liệu cần tải. |
| creative-ui-quality | Đã dùng | Đánh giá bằng trình duyệt, kiểm tra control và phân biệt tràn toàn trang với cuộn trong bảng. |
| Next.js, React, TypeScript, Sharp | Đã cài trong dự án | Build production, tải panel theo nhu cầu và tạo ảnh xem trước đã xác thực. |
| Playwright, Google Chrome, axe-core | Đã dùng ở môi trường QA | So sánh ảnh trước/sau, đo DOM, thao tác bàn phím, zoom và kiểm tra tự động WCAG. axe-core 4.11.0 ở thư mục công cụ tạm. |
| Supabase MCP, PostgreSQL/PGlite | Đã dùng | Đối chiếu khu vực và thống kê bảng production ở chế độ đọc. Kiểm tra SQL, RLS, quyền và phiên bản trên database tạm. |
| Vercel MCP | Đã thử | Project metadata trả 404 trong phạm vi connector. Đo riêng endpoint trang đăng nhập công khai qua HTTPS. |
| Motion 14.9.0 | Đã có bản vendored của ứng dụng | Giữ runtime cục bộ cho các hook workspace có dùng Motion. CSS, SVG Coloro chính thức và media query xử lý chuyển động trong đợt này. |
| GSAP, Three.js, React Three Fiber, Drei, Theatre.js | Thiếu package trong repo, không cần cho thiết kế 2D này | Không có cảnh 3D hay timeline mới cần thêm runtime. |
| Remotion | Có kỹ năng trên host, thiếu package trong repo | Phạm vi là chỉnh giao diện trình dựng và video preview, không yêu cầu render phim. |
| Storybook | Thiếu trong repo | Test component qua đường vào thật trên máy chủ Next và iframe xác thực. |
| Công cụ sinh ảnh/video/giọng nói | Không áp dụng | Tài sản chính thức và media fixture tạo bằng byte mẫu phục vụ kiểm thử. |

Công cụ QA cài tạm không đi vào bundle. Kiểm tra package, lockfile và runtime vendored không phát hiện xung đột thư viện cần nâng cấp.

## Chạy lại

- Dùng Node 24 và pnpm. Tại thư mục dự án, chạy `pnpm verify` để kiểm tra lint, kiểu dữ liệu, unit/API, bản phát hành Dashboard và production build.
- Khởi chạy bản build bằng `pnpm start --hostname 127.0.0.1 --port 3562`. Các script trình duyệt Marketing sử dụng Playwright và Chrome đã cài, đọc URL Supabase công khai để tạo khóa lưu phiên giả. Request ra dịch vụ bên ngoài bị chặn trong fixture.
- Dùng `MARKETING_PGLITE_MODULE` và `CLM_QA_RUNTIME` để chỉ đến bản cài PGlite và Playwright. Fixture dùng PGlite 0.5.3. Các script có đường dẫn mặc định của máy đã đo.
- Chạy `CLM_MARKETING_QA_URL=http://127.0.0.1:3562 node scripts/test-marketing-ui.mjs` để kiểm tra luồng nghiệp vụ. Chạy `node scripts/measure-marketing-workspace.mjs after http://127.0.0.1:3562` để lấy số liệu. Để tái lập mốc trước, thay bằng `before`, origin chạy bản trước và thêm đường dẫn checkout commit 7454aac làm đối số cuối.
- Chạy `node scripts/check-login-layout.mjs after http://127.0.0.1:3562` cho trang đăng nhập. Hướng dẫn chi tiết và thư viện ảnh cho từng nhóm nằm ở [Dashboard](LEGACY.md), [Marketing](MARKETING.md) và [bootstrap](DASHBOARD.md).
