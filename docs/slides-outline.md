# Dàn ý slide (công việc 13.1)

Mỗi tiêu chí chấm ("We look at") có ít nhất 1 slide trả lời, ghi ở cột cuối.

| # | Tiêu đề | Nội dung chính | Hình | Tiêu chí |
|---|---|---|---|---|
| 1 | Brand Compliance AI | Tên, người làm, ngày | Logo app | — |
| 2 | Vấn đề | Nhà in nhận nhầm version; quảng cáo vi phạm MAS; duyệt bằng email không có dấu vết | 3 icon | — |
| 3 | Mục tiêu | 4 bước Maker → AI → Checker → Admin; AI chỉ đề xuất | Sơ đồ luồng (Figma page 00) | Luồng |
| 4 | Demo | Kịch bản 7 phút | Video/trực tiếp | Tất cả |
| 5 | Khi bị reject | v1 giữ nguyên, v2 chấm lại, maker thấy comment; sơ đồ trạng thái chỉ đi tiến | `docs/state-machine.md` | #1 Luồng khi reject |
| 6 | Vì sao AI chấm như vậy | Mỗi check: điểm, màu ngưỡng, lý do, mã quy tắc, câu trích nguyên văn, khung đánh dấu | Ảnh màn review A04 | #2 Hiểu vì sao AI chấm |
| 7 | Chặn AI bịa quy định | Không trích được câu gốc thì không được Trượt; code xác minh; ví dụ hạ 10 → 50 | Ảnh test `#7` PASS | #2 |
| 8 | Phân quyền thật | 3 lớp: UI → API 403 → RLS/RPC/trigger; chặn tự duyệt | Ảnh `test:permissions` | #3 Role bị chặn thật |
| 9 | Lịch sử quyết định | Timeline; audit log chỉ thêm, kể cả admin không xoá được | Ảnh trang Lịch sử | #4 Lịch sử |
| 10 | Model lỗi và timeout | Hàng đợi nền, timeout 60s, retry 10/30/90s, scoring_failed + Chấm lại | Sơ đồ worker | #5 Lỗi/timeout |
| 11 | Prompt injection | Chữ trong asset là dữ liệu; A06 không được Đạt | Ảnh A06 + kết quả | #6 Prompt injection |
| 12 | Kiến trúc | Next.js, Supabase (Postgres + RLS + Storage), worker, Claude | Sơ đồ `docs/architecture.md` | — |
| 13 | Kết quả bộ asset mẫu | Bảng 9 asset: mong đợi vs AI, x/9 khớp | `sample-assets/results-*.csv` | Bàn giao |
| 14 | Kiểm thử | 65 test database, 41 test AI, test quyền trên Supabase thật, checklist 21/21 | Ảnh terminal | Bàn giao |
| 15 | Giới hạn & hướng phát triển | Quy tắc cần pháp chế rà; cỡ chữ ước lượng; email; tra ngược logo | — | — |
| 16 | Hỏi đáp | — | — | — |

Có thể dựng slide bằng Google Slides, PowerPoint hoặc nhờ Claude làm bộ slide từ dàn ý này.
