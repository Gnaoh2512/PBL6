# Frontend — React/Vite

- Tuân thủ `AGENTS.md` gốc; đọc `src/components/assistant/AGENTS.md` khi làm trợ lý.
- Giữ cấu trúc React hiện có; tái sử dụng `src/services/api.js`, `src/contexts/AuthContext.jsx`, React Router và CSS của dự án.
- Widget trợ lý gắn một lần trong cây `AuthProvider`/router tại `src/App.jsx`; vị trí cố định góc dưới bên phải.
- Hiển thị ở luồng khách/public và portal khách hàng; đề xuất ẩn trong portal admin/staff. Đổi phạm vi hiển thị phải ghi trong thiết kế.
- Mọi request AI đi qua Spring; không gọi AI provider hoặc internal FastAPI trực tiếp từ trình duyệt.
- Không coi việc ẩn nút booking là phân quyền. Backend phải kiểm tra mỗi lần truy xuất.
- Xóa nội dung hội thoại riêng khi đăng xuất/đổi tài khoản; không lưu nội dung booking vào localStorage.
- Tài liệu hiện chưa tạo component chạy được. Khi triển khai: kiểm tra build, responsive, bàn phím, logout/account switch và trạng thái mất kết nối.
