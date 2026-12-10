# Brand Compliance AI: chức năng và cách dùng

Brand Compliance AI là nền tảng duyệt ấn phẩm marketing cho ngân hàng. Maker tải file thiết kế lên, AI chấm theo 3 tiêu chí, Checker duyệt hoặc từ chối, Admin phát hành đúng file đã duyệt cho nhà in. Mọi bước đều được ghi lại.

App: https://brand-compliance-ai.vercel.app

## 1. Chức năng

| # | Chức năng | Ai dùng | Ở đâu |
| --- | --- | --- | --- |
| 1 | Đăng nhập bằng email và mật khẩu | Mọi người | Trang Sign in |
| 2 | Kích hoạt tài khoản từ link mời, tự đặt mật khẩu | Người được mời | Link Admin gửi |
| 3 | Tạo chiến dịch (mã, tên, mô tả, hạn chót) | Org admin | Campaigns → New campaign |
| 4 | Sửa chiến dịch, khai báo logo đối tác được phép | Admin | Trang chiến dịch → Edit campaign |
| 5 | Đính kèm tài liệu quy chuẩn PDF cho AI đọc | Admin | Trang chiến dịch → Guideline documents |
| 6 | Mời thành viên, gán và bỏ vai trò, tạo lại link mời | Admin | Trang chiến dịch → Members |
| 7 | Tải asset mới (PNG, JPG, PDF tối đa 20 MB) | Maker | Trang chiến dịch → Assets |
| 8 | AI chấm 3 hạng mục: logo bên ngoài, quy chuẩn thương hiệu, quy định MAS | Tự động | Trang phiên bản |
| 9 | Khung đánh dấu lỗi trên ảnh, trích nguyên văn quy định đã đối chiếu | Mọi người | Trang phiên bản |
| 10 | Phát hiện chữ nhắm vào AI trong ảnh, giới hạn điểm tối đa 70 | Tự động | Trang phiên bản |
| 11 | Tự thử lại tối đa 4 lần khi AI lỗi; nút Rescore khi vẫn lỗi | Maker, Admin | Trang phiên bản |
| 12 | Hàng chờ duyệt, xếp theo hạn chót | Checker | Review queue |
| 13 | Ghi đè kết luận AI của một hạng mục, bắt buộc ghi lý do | Checker | Trang phiên bản → Override this check |
| 14 | Duyệt hoặc từ chối (từ chối bắt buộc ghi lý do) | Checker | Trang phiên bản → Decision |
| 15 | Tải phiên bản mới sau khi bị từ chối, giữ nguyên bản cũ | Maker | Trang asset |
| 16 | So sánh hai phiên bản cạnh nhau | Mọi người | Trang asset → Compare two versions |
| 17 | Hàng chờ phát hành | Admin | Release queue |
| 18 | Phát hành: khóa phiên bản bằng mã hash sha256, tải file in | Admin (phát hành), mọi người (tải) | Trang phiên bản |
| 19 | Thống kê số phiên bản theo trạng thái, tỉ lệ Checker ghi đè AI | Mọi người | Trang chiến dịch |
| 20 | Lịch sử mọi thao tác, lọc theo chiến dịch, không ai sửa hay xóa được | Mọi người | History |
| 21 | Thông báo trong app (bị từ chối, AI lỗi, đã phát hành, được thêm vào chiến dịch) | Người liên quan | Chuông 🔔 |

**Quy tắc bảo vệ:** người tải một phiên bản lên không bao giờ duyệt, từ chối hay ghi đè được phiên bản đó, kể cả khi có vai trò Checker. Cơ sở dữ liệu chặn việc này, không chỉ giao diện.

**Ngưỡng điểm:** 71–100 Pass, 31–70 Needs review, 0–30 Fail. Kết luận chung lấy theo hạng mục tệ nhất. AI chỉ gợi ý, Checker quyết định.

## 2. Cách dùng

### Maker

1. Campaigns → chọn chiến dịch.
2. Ở mục Assets: nhập Asset name, chọn file, bấm **Upload**.
3. Chờ vài giây khi trang hiện "AI is scoring". Trang tự cập nhật sang **In review**.
4. Nếu bị từ chối: chuông 🔔 báo kèm lý do. Mở trang asset, sửa file, chọn file mới rồi bấm **Upload new version**.
5. Nếu trang báo **Scoring failed**: bấm **Rescore**.

### Checker

1. Bấm **Review queue**, mở phiên bản cần duyệt.
2. Xem ảnh bên trái (dùng − / + / Fit để phóng to, ô Highlights để bật khung lỗi) và 3 thẻ kết quả bên phải.
3. Không đồng ý với AI ở hạng mục nào: bấm **Override this check**, chọn kết luận mới, ghi lý do, bấm **Save override**.
4. Bấm **Approve** để duyệt, hoặc ghi lý do rồi bấm **Reject** để từ chối.

### Admin

1. Tạo chiến dịch (nếu là Org admin): Campaigns → **New campaign** → nhập mã, tên, hạn chót → **Create campaign**.
2. Thêm người: trang chiến dịch → **Members** → nhập email, chọn vai trò → **Add / Invite**. Người chưa có tài khoản sẽ có link kích hoạt; bấm **Copy** và gửi qua kênh nội bộ.
3. Đính kèm quy chuẩn: trang chiến dịch → Guideline documents → chọn PDF và loại → **Attach document**.
4. Phát hành: **Release queue** → mở phiên bản → ghi chú → **Confirm release** → **Download print file**. Phát hành không hoàn tác được.

### Mọi người

- **History**: xem ai làm gì, lúc nào; chọn chiến dịch rồi bấm **Filter**.
- **Chuông 🔔**: xem thông báo; **Mark all as read** để đánh dấu đã đọc.

## 3. Trạng thái của một phiên bản

| Trạng thái | Nghĩa | Ai làm tiếp |
| --- | --- | --- |
| Scoring | AI đang chấm | Chờ vài giây |
| Scoring failed | AI lỗi sau 4 lần thử | Maker hoặc Admin bấm Rescore |
| In review | Đã có điểm, chờ duyệt | Checker |
| Rejected | Bị từ chối, có lý do | Maker tải phiên bản mới |
| Approved | Đã duyệt | Admin phát hành |
| Released | Đã phát hành, file bị khóa | Mọi thành viên tải file in |

Hướng dẫn chi tiết từng màn hình và cách xử lý lỗi: tab "Hướng dẫn sử dụng" trong tài liệu https://claude.ai/artifact/8s6WuM6NMBVfSx6McAUQi9
