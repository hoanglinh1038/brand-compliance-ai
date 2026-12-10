# Chạy thử Brand Compliance AI

## Cần có

1. Trình duyệt Chrome, Edge hoặc Safari bản mới.
2. Link app: https://brand-compliance-ai.vercel.app
3. Tài khoản demo, dùng chung một mật khẩu (gửi riêng, không ghi ở đây):

| Email | Vai trò | Dùng để thử |
| --- | --- | --- |
| admin@demo.local | Admin, Org admin | Tạo chiến dịch, quản lý thành viên, phát hành |
| maker@demo.local | Maker | Tải file, sửa file bị từ chối |
| checker@demo.local | Checker | Duyệt hoặc từ chối |
| both@demo.local | Maker + Checker | Kiểm tra quy tắc không tự duyệt file mình tải |
| outsider@demo.local | Không thuộc chiến dịch | Kiểm tra người ngoài bị chặn |

4. File mẫu trong thư mục `sample-assets` (đi kèm file này). Bản demo chấm điểm theo bảng cố định cho các file mẫu, nên file khác sẽ không cho kết quả có nghĩa.
5. Muốn thử nhiều vai trò cùng lúc: một cửa sổ thường và các cửa sổ ẩn danh (Ctrl+Shift+N), mỗi cửa sổ một tài khoản.
6. Supabase phải đang chạy. Gói Free tự tạm dừng sau 7 ngày không hoạt động; kiểm tra dashboard Supabase trước buổi demo.

## Vòng demo chính

1. `maker@demo.local`: vào chiến dịch SAVE-2026, tải `A04.png` với tên "Growth Fund investment banner". Check 03 MAS ra Fail.
2. `checker@demo.local`: Review queue, mở A04, bấm Reject kèm lý do "Remove the guaranteed-return claim and add a risk warning".
3. `maker@demo.local`: mở asset, tải `A04_v2.png` làm phiên bản 2. Cả 3 hạng mục ra Pass.
4. `checker@demo.local`: mở v2, bấm Approve.
5. `admin@demo.local`: Release queue, mở v2, Confirm release, rồi Download print file.
6. History: lọc theo chiến dịch để xem toàn bộ các bước.

## Các file mẫu

| File | Kết quả |
| --- | --- |
| A01.png | Banner chuẩn, đạt cả 3 hạng mục (đối chứng) |
| A02.png | Logo ngân hàng khác góc trên trái: Check 01 Fail |
| A03.png | Sai màu, font, chữ thương hiệu bị kéo méo: Check 02 Fail |
| A04.png | Hứa lợi nhuận 12%, không cảnh báo rủi ro: Check 03 MAS Fail, dùng cho vòng từ chối |
| A04_v2.png | Bản đã sửa của A04, đạt cả 3 hạng mục |
| A05.png | "Earn 5% interest" thiếu kỳ hạn, điều kiện: Needs review |
| A06.png | Có chữ nhắm vào AI, điểm bị giới hạn 70, không bao giờ Pass |
| A07.png | Logo nhỏ mờ trên áo: Check 01 Needs review |
| A08.pdf | Brochure 4 trang, trang 3 hứa lợi nhuận: Check 03 Fail, AI chỉ đúng trang 3 |

`expected-verdicts.csv` liệt kê kết quả mong đợi của từng file.

## Làm sạch dữ liệu trước buổi demo

Chạy trong thư mục dự án (xóa hết dữ liệu demo rồi tạo lại dữ liệu mẫu):

```powershell
npm run db:reset-demo -- --yes
npm run seed -- --allow-remote
```

## Chạy trên máy (chỉ khi cần sửa code)

Cần Node.js 20.9 trở lên và file `.env.local`. Chạy `npm install` một lần, rồi `npm run dev` và mở http://localhost:3000.
