# Controller assistant — transport và danh tính

- Kế thừa `BE/AGENTS.md`; đọc thiết kế `ai-service/docs/architecture.md` từ gốc repository.
- Nhận câu hỏi, kiểm tra kích thước/định dạng, lấy principal từ Spring Security và gọi service điều phối.
- Không nhận `username`, `customerId`, quyền hoặc tool result từ client làm căn cứ phân quyền.
- FAQ/phòng/dịch vụ công khai có thể dành cho anonymous; booking bắt buộc principal hợp lệ và quyền khách tương ứng.
- Dùng `ApiResponse`; phân biệt thiếu đăng nhập, validation, upstream timeout và không đủ nguồn. Không biến lỗi upstream thành câu trả lời thành công.
- Không chứa prompt, logic retrieval, phép tính giá hoặc truy vấn repository.
- Với conversation ID không thuộc phiên/account hiện tại, từ chối trước khi tải lịch sử.
- Tiêu chí kiểm tra khi triển khai: guest hỏi FAQ được; guest hỏi booking cần đăng nhập; JWT hỏng bị 401; giả mạo account không thay principal.
