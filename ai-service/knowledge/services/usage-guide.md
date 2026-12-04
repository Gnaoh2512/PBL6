---
document_id: service-usage-guide
title: "Danh mục dịch vụ khách sạn — Azure Bay"
category: service_guide
version: "1.0.0"
status: "approved"
approved: true
approved_by: "user-azure-bay"
approved_at: "2026-12-02"
effective_from: 2026-12-02
effective_to: null
synthetic: false
source_ref: "database:hotel_management/service,service_category;ids=1-15"
observed_at: "2026-12-02"
updated_at: "2026-12-02"
---

# Danh mục dịch vụ — Azure Bay

> Tài liệu đã duyệt, đối chiếu trực tiếp với bảng `service` và `service_category` trong cơ sở dữ liệu `hotel_management` (V4). Đơn giá hiện hành và trạng thái hoạt động (`is_active`) luôn được kiểm tra trực tiếp từ hệ thống backend khi khách tra cứu.

## SVC-01 — Ẩm thực và Đồ uống (Food and Beverage)

Nhóm dịch vụ `Food and Beverage` (`category_id=1`) ghi nhận 5 dịch vụ đang hoạt động:
- `Breakfast Set` (ID `1`, đơn vị `person`).
- `In-room Dining` (ID `5`, đơn vị `order`).
- `Welcome Drink & Fruit Basket` (ID `6`, đơn vị `set`).
- `Afternoon Tea Set` (ID `7`, đơn vị `set`).
- `Minibar Refreshment Package` (ID `8`, đơn vị `package`).

Các dịch vụ ẩm thực không mặc định bao gồm miễn phí trong giá phòng trừ khi khách có quyền lợi hội viên (Loyalty) hoặc voucher được xác nhận riêng.

## SVC-02 — Giặt ủi (Laundry)

Nhóm dịch vụ `Laundry` (`category_id=2`) ghi nhận 3 dịch vụ đang hoạt động:
- `Express Laundry 3kg` (ID `3`, đơn vị `package` — tính theo gói 3kg, không phải đơn giá mỗi kg).
- `Suit & Evening Dress Dry Cleaning` (ID `9`, đơn vị `piece`).
- `Steam Ironing Service` (ID `10`, đơn vị `piece`).

Tên gọi `Express` là tên dịch vụ trong danh mục, không tự cam kết khung giờ trả đồ cố định nếu chưa được nhân viên xác nhận trước khi đặt.

## SVC-03 — Đưa đón và Di chuyển (Transportation)

Nhóm dịch vụ `Transportation` (`category_id=3`) ghi nhận 3 dịch vụ đang hoạt động:
- `Airport Transfer` (ID `2`, đơn vị `trip` — đưa đón sân bay).
- `Motorbike Rental (Full Day)` (ID `11`, đơn vị `day` — thuê xe máy theo ngày).
- `Private City Tour Car (4 Hours)` (ID `12`, đơn vị `trip` — xe riêng tham quan thành phố 4 giờ).

Các dịch vụ sử dụng trước khi nhận phòng (như `Airport Transfer`) cần liên hệ nhân viên xác nhận lịch và báo giá riêng; tên gọi `Full Day` hoặc `4 Hours` không tự cam kết khung giờ mở cửa khi chưa được nhân viên xác nhận.

## SVC-04 — Chăm sóc sức khỏe (Wellness)

Nhóm dịch vụ `Wellness` (`category_id=4`) ghi nhận 4 dịch vụ đang hoạt động:
- `Spa Session` (ID `4`, đơn vị `session`).
- `Foot & Neck Massage (45 mins)` (ID `13`, đơn vị `session`).
- `Sauna & Jacuzzi Access` (ID `14`, đơn vị `person`).
- `Yoga & Meditation Morning Class` (ID `15`, đơn vị `session`).

Cơ sở dữ liệu hiện chỉ ghi nhận 4 dịch vụ chăm sóc sức khỏe nêu trên (Spa, Massage chân cổ, Sauna & Jacuzzi, lớp Yoga & Thiền buổi sáng); không ghi nhận hồ bơi hay phòng tập gym.

## SVC-05 — Tra cứu giá và yêu cầu dịch vụ trong kỳ lưu trú

Đơn giá và trạng thái hoạt động của từng dịch vụ luôn được tra cứu trực tiếp từ hệ thống backend. Yêu cầu sử dụng dịch vụ trong kỳ lưu trú áp dụng cho booking đã thực nhận phòng (`CHECKED_IN`) qua màn hình nghiệp vụ có xác thực; chi phí phát sinh được ghi nhận theo đúng số lượng nguyên dương và đơn vị tính đã xác nhận.
