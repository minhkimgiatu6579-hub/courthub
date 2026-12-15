const C = require('../config/constants');

// Tài liệu hướng dẫn: trợ lý AI chỉ được trả lời dựa trên nội dung này.
// Các con số lấy từ constants.js nên luôn khớp với quy tắc thật của web.
const FAQ = [
  { id: 'book', keys: /(cach|lam sao|the nao|huong dan).*(dat san|dat lich|dat)|huong dan dat/,
    answer: `Cách đặt sân: (1) vào mục "Sân" hoặc "Bảng giờ", (2) chọn sân và ngày, (3) bấm vào một ô giờ màu xanh, (4) bấm "Giữ chỗ và thanh toán". Sân được giữ cho bạn ${C.HOLD_MINUTES} phút, bạn cần bấm thanh toán trong thời gian đó để xác nhận.` },
  { id: 'cancel', keys: /(huy|doi).*(lich|san|dat)|(lich|san|dat).*(huy)/,
    answer: `Hủy lịch: vào "Lịch của tôi" rồi bấm "Hủy" cạnh lượt đặt. Lượt đã thanh toán chỉ hủy được trước giờ chơi ${C.CANCEL_BEFORE_HOURS} tiếng. Lượt đang giữ chỗ thì hủy bất cứ lúc nào.` },
  { id: 'tournament', keys: /giai dau|giai noi bo|dang ky doi|thi dau/,
    answer: 'Vào mục "Giải đấu" để xem các giải đang và sắp diễn ra. Mở một giải, điền tên đội và thành viên rồi bấm "Đăng ký đội". Mỗi tài khoản đăng ký một đội cho mỗi giải, có thể hủy trước hạn đăng ký.' },
  { id: 'coach', keys: /huan luyen vien|\bhlv\b|hoc danh|thue thay|lam hlv/,
    answer: 'Vào mục "Huấn luyện viên", lọc theo môn và chi nhánh, chọn HLV rồi chọn giờ trống và gửi yêu cầu. HLV xác nhận trong ngày, bạn theo dõi ở "Lịch của tôi". Muốn dạy tại CourtHub thì bấm "Đăng ký làm HLV" để gửi hồ sơ.' },
  { id: 'hours', keys: /gio (mo|dong) cua|mo cua|dong cua|may gio (mo|dong)/,
    answer: 'Hầu hết các sân mở từ 6h đến 22h. Giờ mở cửa của từng sân hiện ở trang chi tiết sân.' },
  { id: 'price', keys: /gia (san|thue|tien)|bao nhieu tien|gio cao diem|phi thue|gia the nao/,
    answer: `Giá có hai mức: giá thường và giá cao điểm. Giờ cao điểm là ${C.PEAK_START}h-${C.PEAK_END}h và cả ngày thứ bảy, chủ nhật. Giá cụ thể hiện ngay trên từng ô giờ.` },
  { id: 'account', keys: /dang ky|tao tai khoan|dang nhap|quen mat khau/,
    answer: 'Bấm "Đăng ký" ở góc trên bên phải, nhập tên, email và mật khẩu từ 6 ký tự. Bạn cần đăng nhập mới đặt được sân.' },
  { id: 'match', keys: /ghep keo|tim ban|ban choi|doi thu|tim nguoi|keo/,
    answer: 'Mục "Kèo ghép" giúp tìm người chơi chung. Nếu bạn đã đặt và thanh toán một sân nhưng thiếu người, hãy đăng kèo (số người cần thêm, trình độ, ghi chú). Người khác xem danh sách kèo và bấm "Tham gia".' },
  { id: 'shop', keys: /mua vot|cua hang|giu hang|nhan hang/,
    answer: 'Mục "Cửa hàng vợt" có bài trắc nghiệm 4 câu (môn, trình độ, lối chơi, ngân sách) để gợi ý 3 cây vợt phù hợp. Bạn có thể giữ hàng và nhận tại sân, không cần thanh toán online.' },
  { id: 'pay', keys: /thanh toan|chuyen khoan|tra tien/,
    answer: 'Hiện tại thanh toán là bước mô phỏng: sau khi giữ chỗ, bấm "Thanh toán" để xác nhận lượt đặt. Thanh toán online thật là hướng phát triển sau.' }
];

const helpText = FAQ.map((f) => `- ${f.answer}`).join('\n');

module.exports = { FAQ, helpText };
