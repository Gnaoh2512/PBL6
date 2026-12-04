---
document_id: room-catalog
title: "Hạng phòng và tiện nghi — Azure Bay"
category: room_catalog
version: "1.0.0"
status: "approved"
approved: true
approved_by: "user-azure-bay"
approved_at: "2026-12-02"
effective_from: 2026-12-02
effective_to: null
synthetic: false
source_ref: "database:hotel_management/room_type;ids=1,2,3,4"
observed_at: "2026-12-02"
updated_at: "2026-12-02"
---

# Hạng phòng và tiện nghi — Azure Bay

> Tài liệu đã duyệt, đối chiếu trực tiếp với bảng `room_type` trong cơ sở dữ liệu `hotel_management` (V4). Giá cơ sở và tình trạng phòng trống thay đổi theo ngày, luôn lấy từ hệ thống backend khi khách tra cứu.

## ROOM-01 — Hạng Standard

- Mã hạng phòng: `1` (`Standard`).
- Sức chứa tiêu chuẩn theo cơ sở dữ liệu: `2` khách (mỗi người, kể cả trẻ sơ sinh, tính một chỗ).
- Mô tả nguồn: Standard room.
- Tiện nghi ghi nhận: Wi-Fi, TV, air conditioning (điều hòa).

Không tự bổ sung diện tích, hướng biển, ban công, bồn tắm hoặc ăn sáng miễn phí cho hạng Standard vì cơ sở dữ liệu không ghi nhận các tiện nghi này.

## ROOM-02 — Hạng Deluxe

- Mã hạng phòng: `2` (`Deluxe`).
- Sức chứa tiêu chuẩn theo cơ sở dữ liệu: `2` khách.
- Mô tả nguồn: Deluxe room.
- Tiện nghi ghi nhận: Wi-Fi, TV, minibar, balcony (ban công).

Minibar là tiện nghi có trong hạng phòng Deluxe; không mặc định đồ uống/gói minibar miễn phí trừ khi có ưu đãi được xác nhận riêng.

## ROOM-03 — Hạng Suite

- Mã hạng phòng: `3` (`Suite`).
- Sức chứa tiêu chuẩn theo cơ sở dữ liệu: `3` khách.
- Mô tả nguồn: Suite room.
- Tiện nghi ghi nhận: Wi-Fi, TV, living area (khu vực tiếp khách), bathtub (bồn tắm).

Tổng số khách lưu trú phải nằm trong sức chứa `3` khách được xác nhận cho hạng Suite; không tự tăng sức chứa ngoài dữ liệu hệ thống.

## ROOM-04 — Hạng VIP

- Mã hạng phòng: `4` (`VIP`).
- Sức chứa tiêu chuẩn theo cơ sở dữ liệu: `2` khách.
- Mô tả nguồn: VIP room.
- Tiện nghi ghi nhận: Wi-Fi, sea view (hướng biển), lounge access (quyền sử dụng lounge).

Hướng biển và quyền sử dụng lounge được ghi nhận riêng cho hạng VIP; không tự suy ra áp dụng chung cho mọi hạng phòng khác.

## ROOM-05 — Cập nhật và tra cứu giá phòng

Khi tên hạng phòng, sức chứa hoặc danh sách tiện nghi trong bảng `room_type` thay đổi, tài liệu cần được đối chiếu và phát hành lại. Giá theo đêm, tổng tiền phòng dự kiến và phòng còn trống luôn được tra cứu trực tiếp từ hệ thống backend theo ngày nhận phòng, ngày trả phòng và số khách.
