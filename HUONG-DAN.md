# Hướng dẫn chạy và việc còn lại

## A. Chạy app (máy của bạn đã làm xong bước 1–7; dùng lại khi cài máy khác)

Mở PowerShell trong thư mục `Documents\brand-compliance-ai` (chuột phải vào thư mục → *Open in Terminal*).

**1. Cài thư viện** (Node.js đã cài):

```powershell
npm install
```

**2. Chạy thử test không cần gì thêm.** Phải ra `74 PASS, 0 FAIL` và `41 PASS, 0 FAIL`:

```powershell
npm test
```

**3. Tạo project Supabase**
1. Vào https://supabase.com → **New project** → region Singapore → đặt và lưu database password.
2. **Project Settings → API Keys** (tab Legacy): chép `anon` key và `service_role` key.
3. **Connect → Direct → Session pooler**: chép chuỗi URI (có `[YOUR-DATABASE-PASSWORD]`).

**4. Cấu hình**

```powershell
Copy-Item .env.example .env.local
```

```powershell
notepad .env.local
```

Điền URL và 2 key Supabase, dán chuỗi URI vào `DATABASE_URL=`, đặt `SEED_PASSWORD`, để `AI_PROVIDER=mock`. Lưu file. Rồi điền mật khẩu database vào `DATABASE_URL` (gõ ẩn, tự mã hoá ký tự đặc biệt):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\set-db-password.ps1
```

**5. Tạo bảng trong database** (chạy hết migration 0001–0005, chạy lại nhiều lần cũng không sao):

```powershell
npm run db:migrate
```

**6. Tạo dữ liệu demo**

```powershell
npm run seed -- --allow-remote
```

Muốn làm lại từ đầu (xoá hết campaign, file, lịch sử, tài khoản) rồi seed lại:

```powershell
npm run db:reset-demo -- --yes
```

**7. Chạy web** (không cần chạy worker nữa: app tự chấm ngay sau khi upload):

```powershell
npm run dev
```

Mở http://localhost:3000, đăng nhập `maker@demo.local` với mật khẩu `SEED_PASSWORD`, rồi làm theo [docs/demo-script.md](docs/demo-script.md).

**8. Thử phân quyền trên Supabase thật** (phải ra `9 PASS, 0 FAIL`; chụp ảnh cho slide):

```powershell
npm run test:permissions
```

## B. Sau khi deploy lên Vercel

1. Trên Vercel đặt các biến: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_PROVIDER=mock`, `SITE_URL=https://<tên-app>.vercel.app`. **Không** đặt `DATABASE_URL` trên Vercel.
2. Báo cho Supabase biết địa chỉ app để chạy thử lại mỗi phút: vào **SQL Editor** chạy một lần

```sql
update private.cron_config set app_url = 'https://<tên-app>.vercel.app';
```

3. Supabase gói Free tự tạm dừng project nếu 7 ngày không ai dùng. Trước hôm nộp bài và hôm thuyết trình, mở app hoặc trang Supabase; nếu bị dừng thì bấm **Restore**.

## C. (Tuỳ chọn) Chuyển sang AI thật

1. Lấy API key ở https://console.anthropic.com → API Keys, nạp ít tiền (9 asset × 3 check ≈ 27 lần gọi).
2. Trong `.env.local` (và trên Vercel): `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=...`.
3. Chạy bộ asset mẫu, chỉnh prompt đến khi khớp ≥ 8/9. Mỗi lần sửa `lib/ai/prompts.ts` hoặc `rules/` thì tăng `PROMPT_VERSION`:

```powershell
npm run eval:samples
```

## D. Trạng thái plan

| Giai đoạn | Trạng thái | Ghi chú |
|---|---|---|
| 0.1 Hỏi người ra đề | Xong | Hạn 15/12; không bắt buộc AI thật; cần link có tên miền; thuyết trình tiếng Anh |
| 0.2 Quy tắc gộp | Xong | `rules/rubric.md` |
| 0.3 Tài khoản | Supabase xong | Chính sách lưu dữ liệu của Anthropic ở mục 6.1 `docs/architecture.md` |
| 0.4 Cài môi trường | Node.js xong; **còn Git** | `winget install Git.Git` |
| 1–3. Quy tắc, asset mẫu, thiết kế | Xong | `rules/`, `sample-assets/`, `docs/` + Figma |
| 4–10. Code | Xong | Giao diện tiếng Anh; chấm ngay sau upload + Supabase cron, không cần server worker; mời thành viên bằng link |
| 11. Kiểm thử | Xong phần tự động | `npm test` 74 + 41, `test:permissions` 9/9 trên Supabase thật; **bạn tick tab Checklist** |
| 12.1 Deploy | **Chưa** | Cần Git + GitHub + Vercel; xem mục B |
| 12.2–12.4 README, architecture, asset | Xong (tiếng Anh) | Xuất `docs/architecture.md` ra PDF (~2 trang) |
| 13.1 Slide | **Làm sau cùng** | Slide tiếng Anh |
| 13.2 Kịch bản demo | Xong (tiếng Anh) | `docs/demo-script.md` |
| 13.3 Video | **Bạn làm** | Hướng dẫn quay ở cuối kịch bản demo |
| 13.4 Q&A | Xong (tiếng Anh) | `docs/qa.md`; tập 2 lần có bấm giờ |

## E. Lưu ý

- Đừng đưa `.env.local` lên GitHub hay gửi cho ai: file chứa `service_role` key và mật khẩu database.
- Chạy trên máy thì Supabase cron không gọi tới máy bạn được; các lần thử lại (khi dùng `MOCK_FAIL=error`) chỉ chạy khi có lần upload hoặc Rescore tiếp theo, hoặc khi chạy thêm `npm run worker`. Trên Vercel thì cron tự chạy.
- Thư mục này nằm trong OneDrive. Nếu `npm install` báo lỗi khoá file, bấm chuột phải `node_modules` → *Free up space*, hoặc chuyển project sang `C:\code\`.
