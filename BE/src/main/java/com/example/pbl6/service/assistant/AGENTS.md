# Service assistant — điều phối và thực thi tool

- Kế thừa `BE/AGENTS.md`. Đây là broker giữ principal và thực thi tool nghiệp vụ; AI không được tự chọn tài khoản.
- Tái sử dụng `RoomCatalogService`, `CustomerBillingService`, `CustomerBookingService`, `CustomerHistoryService` theo bản đồ trong tài liệu kiến trúc.
- Tool call do model trả về phải qua allowlist/schema/giới hạn lượt. Mọi tham số ID đều kiểm tra lại; không tin chỉ dẫn quyền trong hội thoại.
- Công cụ booking lấy principal đang được xác thực, truy vấn theo quan hệ sở hữu đáng tin cậy, rồi tạo DTO tối thiểu. Không dùng `getBookingByCode` đơn thuần làm bảo đảm ownership.
- Không tự gọi vòng lại assistant khi thực thi tool; gọi service nghiệp vụ trực tiếp để tránh vòng lặp và nhân đôi authentication.
- Xác thực AI service bằng cấu hình server. Không gửi JWT khách cho AI; tool result không chứa giấy tờ, thông tin liên hệ hoặc dữ liệu thanh toán không cần thiết.
- Giới hạn tool calls, token và deadline toàn request; lỗi một nguồn phải có trạng thái rõ, không bịa giá/booking.
- Kiểm tra luồng kết hợp, kết quả muộn sau logout, booking người khác, tool ngoài allowlist và upstream lỗi.
