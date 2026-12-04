---
document_id: faq-general
title: "Câu hỏi thường gặp về phòng, tiện nghi, dịch vụ và hội viên — Azure Bay"
category: faq
version: "1.0.0"
status: "approved"
approved: true
approved_by: "user-azure-bay"
approved_at: "2026-12-02"
effective_from: 2026-12-02
effective_to: null
synthetic: false
source_ref: "database:hotel_management/room_type,service,service_category,loyalty_tier,tier_benefit"
observed_at: "2026-12-02"
updated_at: "2026-12-02"
---

# Câu hỏi thường gặp — Azure Bay

> Tài liệu đã duyệt, đối chiếu với cơ sở dữ liệu `hotel_management` (V4). Giá phòng, phòng trống và đơn giá dịch vụ luôn được tra cứu trực tiếp từ hệ thống backend tại thời điểm hỏi.

## FAQ-01 — Khách sạn có những hạng phòng nào và sức chứa bao nhiêu?

Azure Bay có 4 hạng phòng trong cơ sở dữ liệu: `Standard` (sức chứa `2` khách), `Deluxe` (sức chứa `2` khách), `Suite` (sức chứa `3` khách) và `VIP` (sức chứa `2` khách). Tổng số người lưu trú (kể cả trẻ sơ sinh) phải nằm trong sức chứa xác nhận của hạng phòng.

Nguồn: bảng `room_type`, ID `1`, `2`, `3`, `4`.

## FAQ-02 — Các hạng phòng có Wi-Fi không?

Cả 4 hạng phòng (`Standard`, `Deluxe`, `Suite` và `VIP`) đều ghi nhận tiện nghi `Wi-Fi` trong bảng `room_type`. Tài liệu công khai không lưu mật khẩu Wi-Fi; khách nhận thông tin truy cập trực tiếp tại quầy lễ tân hoặc trong phòng khi nhận phòng.

## FAQ-03 — Hạng phòng nào có hướng biển, ban công, bồn tắm hoặc lounge?

Theo danh mục `room_type`:
- Hạng `VIP` (ID `4`) ghi nhận hướng biển (`sea view`) và quyền sử dụng lounge (`lounge access`).
- Hạng `Deluxe` (ID `2`) ghi nhận ban công (`balcony`) và `minibar`.
- Hạng `Suite` (ID `3`) ghi nhận khu vực tiếp khách (`living area`) và bồn tắm (`bathtub`).
- Hạng `Standard` (ID `1`) ghi nhận Wi-Fi, TV và điều hòa (`air conditioning`).

## FAQ-04 — Chương trình hội viên Loyalty có những hạng nào?

Hệ thống ghi nhận 4 hạng hội viên theo điểm tích lũy (`loyalty_tier`):
- `Seashell` (từ `0` điểm): `1` suất `Welcome Drink & Fruit Basket` mỗi năm.
- `Starfish` (từ `10` điểm): giảm `5%` tiền phòng và `1` `Breakfast Set` mỗi ngày.
- `Coral` (từ `30` điểm): giảm `10%` tiền phòng, `1` `Breakfast Set`/ngày, `1` gói `Express Laundry 3kg`/tháng và `2` lượt `Sauna & Jacuzzi Access`/tháng.
- `Pearl` (từ `80` điểm): giảm `15%` tiền phòng, `2` `Breakfast Set`/ngày, `2` gói `Express Laundry 3kg`/tháng, `2` lượt `Airport Transfer`/năm và `1` `Spa Session`/năm.

Quyền lợi được áp dụng riêng cho đúng hạng hiện tại theo hạn mức (`tier_benefit`), không tự động cộng dồn giữa các hạng.

## FAQ-05 — Khách sạn có dịch vụ ăn uống, đưa đón, spa và chăm sóc sức khỏe không?

Azure Bay cung cấp 4 nhóm dịch vụ đang hoạt động trong cơ sở dữ liệu:
- `Food and Beverage`: `Breakfast Set`, `In-room Dining`, `Welcome Drink & Fruit Basket`, `Afternoon Tea Set`, `Minibar Refreshment Package`.
- `Laundry`: `Express Laundry 3kg`, `Suit & Evening Dress Dry Cleaning`, `Steam Ironing Service`.
- `Transportation`: `Airport Transfer`, `Motorbike Rental (Full Day)`, `Private City Tour Car (4 Hours)`.
- `Wellness`: `Spa Session`, `Foot & Neck Massage (45 mins)`, `Sauna & Jacuzzi Access`, `Yoga & Meditation Morning Class`.

Cơ sở dữ liệu không ghi nhận hồ bơi, phòng tập gym hoặc bãi đỗ xe riêng; không khẳng định các tiện ích chưa có trong dữ liệu hệ thống.

## FAQ-06 — Cách kiểm tra giá phòng, phòng trống và đơn giá dịch vụ

Giá phòng theo đêm, phòng trống và đơn giá dịch vụ hiện hành luôn lấy trực tiếp từ hệ thống backend theo ngày nhận phòng, ngày trả phòng và số khách cụ thể. Tài liệu FAQ này không cố định đơn giá hay tình trạng phòng trống.
