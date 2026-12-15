---
title: CourtHub
emoji: 🏸
colorFrom: green
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# CourtHub – Smart Court Booking, Weather-aware Assistant & Analytics Platform

Web đặt sân cầu lông, pickleball, bóng đá mini cho cụm 3 chi nhánh, 24 sân.

## Chạy trên máy

1. Cài thư viện: `npm install`
2. Tạo file `.env` (xem `.env.example`): điền `MONGO_URI` (MongoDB Atlas), `SESSION_SECRET`
3. Tạo dữ liệu mẫu: `npm run seed`
4. Chạy: `npm run dev` rồi mở http://localhost:3000

Tài khoản mẫu: `admin@courthub.vn / admin123` (admin), `user@courthub.vn / user123` (khách).
Đổi các mật khẩu này trước khi deploy thật.

## Lệnh hữu ích

| Lệnh | Việc |
|---|---|
| `npm run seed` | Xóa và tạo lại dữ liệu mẫu |
| `npm run stress` | Bắn 50 yêu cầu đặt cùng một giờ, chỉ 1 thành công |
| `npm test` | Chạy kiểm thử |

## Cấu trúc

- `src/models`: 7 collection (Branch, Court, User, Booking, Match, Product, Reservation)
- `src/services`: logic nghiệp vụ (đặt sân, giá, thời tiết, kèo, vợt, thống kê, trợ lý)
- `src/routes`: đường dẫn trang (`pages`, `auth`, `admin`) và JSON API (`api`)
- `src/views`, `src/public`: giao diện (Pug, CSS, JavaScript)
- `src/config/constants.js`: quy tắc nghiệp vụ (hủy trước 2 tiếng, giữ chỗ 5 phút, giờ cao điểm)

## Trợ lý AI

- Có `GROQ_API_KEY` trong `.env`: trợ lý dùng AI thật (mặc định mô hình `openai/gpt-oss-120b` của Groq, đổi bằng `GROQ_MODEL`).
  AI chỉ chọn các hàm có sẵn (tìm sân, giải đấu, HLV, vợt, thời tiết...) để lấy dữ liệu thật; đặt sân, đặt buổi học, hủy lịch
  chỉ hiện nút, khách bấm mới thực hiện.
- Không có khóa, mất mạng hoặc hết lượt miễn phí (gói free 8.000 token/phút): tự chuyển sang chế độ luật, vẫn hiểu
  "tối mai 7h", "cuối tuần", "thứ 7 tuần sau", "nhóm 10 người", "quận 7", "trong nhà", câu hỏi nối tiếp "còn 9h thì sao?".
- Mỗi câu trả lời có trường `mode` (`ai` hoặc `rules`) và `aiStatus` cho biết vì sao đang dùng chế độ luật.

## Email và mã đặt sân

- Thanh toán xong: cấp **mã đặt sân** (ví dụ `CH7K2M9Q`) + mã QR, gửi email xác nhận. Admin nhập mã ở **/admin/checkin** để check-in.
- Email tự động: xác nhận thanh toán, hủy lịch (lượt đã thanh toán), HLV nhận/từ chối buổi học, đăng ký đội.
- Không cấu hình: dùng hộp thư thử Ethereal, xem thư ở **/admin/emails**. Muốn gửi thật: điền `GMAIL_USER` và `GMAIL_APP_PASSWORD`.
- Email được gửi ngầm: mạng hay Gmail lỗi thì thao tác chính vẫn thành công, lỗi được ghi vào nhật ký email.
