# Widget trợ lý — góc dưới bên phải

## Trách nhiệm
- Nút mở/đóng cố định bên phải và phía dưới; panel mở lên phía trên nút.
- Các phần dự kiến: launcher, panel, danh sách tin nhắn, ô nhập, gợi ý nhanh, thẻ phòng/dịch vụ/booking và nguồn trích dẫn. Chỉ tạo component khi triển khai phần đó.
- Thiết kế chi tiết: `ai-service/docs/UI.md` tính từ gốc repository.

## Ranh giới
- Component chỉ hiển thị và điều khiển tương tác; dùng API client hiện có, không tính giá hoặc tự nhận diện chủ booking.
- Hiển thị đăng nhập khi khách hỏi booking cá nhân; sau đăng nhập chỉ tiếp tục yêu cầu khi người dùng xác nhận gửi lại.
- Hiển thị rõ đang tải, cần bổ sung dữ liệu, không có phòng, cần đăng nhập, lỗi hệ thống và không đủ nguồn.
- Render văn bản/Markdown theo allowlist an toàn; không chèn HTML model trả về. Chỉ cho phép link nguồn/action được backend kiểm tra.
- Không đưa tên tool, prompt, điểm embedding hoặc lỗi nội bộ vào giao diện khách.

## Kiểm tra khi có code
- Một widget duy nhất; hoạt động khi đổi route; không che nút đặt phòng, modal hoặc toast.
- Escape đóng panel, focus trở về launcher; hỗ trợ screen reader, safe area và bàn phím mobile.
- Logout/đổi tài khoản phải hủy request cũ và bỏ phản hồi đến muộn của tài khoản trước.
