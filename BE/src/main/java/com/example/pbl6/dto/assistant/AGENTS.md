# DTO assistant — hợp đồng dữ liệu tối thiểu

- Kế thừa `BE/AGENTS.md`. DTO assistant tách khỏi JPA entity và response đầy đủ của khách hàng.
- Request chỉ mang câu hỏi, conversation ID do server quản lý và các bộ lọc công khai; không dùng trường danh tính từ request làm quyền.
- Phân biệt câu trả lời, nguồn tài liệu, dữ liệu nghiệp vụ, lời hỏi bổ sung và trạng thái lỗi/đăng nhập.
- Tool call phải có tên từ allowlist, call ID và arguments typed; tool result phải khớp call ID đang chờ của request đó.
- Giá dùng kiểu tiền chính xác theo backend, có currency, đơn vị theo đêm/kỳ ở và khoản bao gồm khi nguồn cung cấp. Không suy diễn dữ liệu thiếu.
- Citation chứa ID/version/section được retrieval trả về; URL/action phải được server kiểm tra, không nhận URL model tự tạo.
- Không serialize entity Account/Customer/Booking trực tiếp cho AI. Chỉ chọn trường phục vụ câu hỏi đã được phân quyền.
- Contract assistant chưa triển khai; thống nhất schema và kiểm thử Java/Python/FE trước khi mở route.
