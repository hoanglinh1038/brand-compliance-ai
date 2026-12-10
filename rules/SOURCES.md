# Nguồn tài liệu cho bộ quy tắc

Mọi trường `quote` trong `mas_rules.json` và `brand_rules.json` được chép **nguyên văn** từ các tài liệu dưới đây (đã đọc trực tiếp file PDF ngày 27/11/2026). Hàm `verifyQuote` (công việc 7.7) so khớp quote của model với `quote` ở đây sau khi chuẩn hoá khoảng trắng, nên **không được sửa chữ nào trong `quote`**, kể cả lỗi chính tả có sẵn trong bản gốc (ví dụ "must included" ở BR-08).

| Mã nguồn | Tài liệu | Bên phát hành | Link | Dùng cho |
|---|---|---|---|---|
| `FAR-DRAFT-2025` | Proposed Amendments to the Advertisement Requirements in the Financial Advisers Regulations (bản dự thảo, gồm reg. 22 và Sixth Schedule) | Monetary Authority of Singapore | https://www.mas.gov.sg/-/media/cp-financial-advertisement-reg-2025/annex-a--draft-financial-advisers-amendment-regulations.pdf | MAS-01 → MAS-09 |
| `ABS-CAP-2010` | Code of Advertising Practice for Banks (sub-code of the Code of Consumer Banking Practice), with effect from 15 June 2010 | The Association of Banks in Singapore | https://abs.org.sg/docs/library/code-of-advertising-practice-for-banks_june2010.pdf | MAS-10 |
| `BOM-BG-2019` | Bank of Melbourne Brand Guidelines, April 2019 | Bank of Melbourne (Westpac) | https://www.westpac.com.au/content/dam/bom/downloads/styleguides/bom-brand-guidelines.pdf | BR-01 → BR-10, logo_rules |

## Lưu ý cần ghi vào architecture note

1. **FAR-DRAFT-2025 là bản dự thảo.** Trang đầu ghi rõ "THIS VERSION OF THE REGULATIONS IS IN DRAFT FORM AND SUBJECT TO CHANGE". Phần chữ không gạch xoá (reg. 22(2)(a)–(f), Sixth Schedule đoạn 1–4) là quy định hiện hành mà bản dự thảo giữ lại. Khi nộp bài nên nói rõ đây là bản MAS công bố để lấy ý kiến.
2. **MAS-10 lấy từ ABS, không phải MAS.** ABS là hiệp hội ngành, quy tắc này là tự quản. Mình vẫn giữ mã `MAS-10` cho thống nhất với check 03 ("Quy định MAS"), nhưng trường `source` ghi đúng là ABS. Nếu muốn chặt chẽ thì đổi thành `ABS-01`.
3. **Brand mẫu là thương hiệu thật.** Bank of Melbourne là ngân hàng có thật ở Úc. Dùng guideline của họ để demo là hợp lý (plan yêu cầu "brand guideline PDF công khai"), nhưng bộ asset mẫu ở công việc 2.1 chỉ được dùng nội bộ cho bài thi, không đăng công khai như quảng cáo thật. Không dùng font Brown có bản quyền nếu chưa mua; guideline cho phép Arial làm font thay thế (BR-03).
4. **Brand ở Úc, quy định ở Singapore.** Đề bài yêu cầu kiểm tra theo MAS, còn brand chỉ cần là guideline công khai. Việc ghép hai nguồn này là chấp nhận được cho demo, nhưng nên nhắc một câu trong slide.
