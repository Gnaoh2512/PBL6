---
document_id: faq-booking-guide
title: "Hướng dẫn đặt phòng và tra cứu booking — Azure Bay"
category: faq
version: "1.0.0"
status: "approved"
approved: true
approved_by: "user-azure-bay"
approved_at: "2026-12-02"
effective_from: 2026-12-02
effective_to: null
synthetic: false
source_ref: "schema:hotel_management/booking,booking_room,room,room_type,payment,invoice,service_usage"
observed_at: "2026-12-02"
updated_at: "2026-12-02"
---

# Hướng dẫn đặt phòng và tra cứu booking — Azure Bay

> Tài liệu đã duyệt. Nội dung căn cứ cấu trúc hệ thống đặt phòng `hotel_management`; dữ liệu booking và hóa đơn cá nhân luôn được tra cứu sau khi xác thực quyền tại backend.

## BG-01 — Cần thông tin gì để tìm phòng trống?

Để kiểm tra phòng trống và ước tính tiền phòng, khách cần cung cấp ngày nhận phòng, ngày trả phòng và số khách. Hệ thống backend đối chiếu sức chứa từng hạng phòng và lịch đặt phòng thực tế để trả kết quả khả dụng theo thời điểm tra cứu.

## BG-02 — Thông tin hiển thị trong một đơn đặt phòng (Booking)

Mỗi booking ghi nhận mã đơn, ngày nhận/trả dự kiến, số khách, trạng thái đơn, hạng phòng, số đêm và khoản cọc yêu cầu. Khi khách đăng nhập bằng tài khoản khách hàng (`ROLE_CUSTOMER`), hệ thống chỉ hiển thị các đơn thuộc đúng tài khoản đã liên kết.

## BG-03 — Phân biệt lịch lưu trú của đơn với quy định chung

Ngày dự kiến và thời điểm thực tế ghi trên từng đơn (`planned_checkin`, `planned_checkout`, `actual_checkin`, `actual_checkout`) chỉ phản ánh lịch lưu trú của riêng đơn đó, không thay thế quy định chung của khách sạn về khung giờ hoặc điều kiện hủy/hoàn.

## BG-04 — Thông tin tiền phòng, hóa đơn và thanh toán

Hệ thống lưu giá phòng áp dụng, khoản cọc yêu cầu, khoản thanh toán, phí dịch vụ, thuế, giảm giá và số dư hóa đơn. Số tiền thực tế của từng đơn được lấy trực tiếp từ backend sau khi xác thực quyền; trợ lý không tự tính khoản hoàn tiền hay phí phát sinh cuối cùng thay cho nhân viên đối soát.

## BG-05 — Cách xem booking cá nhân an toàn

Khách đăng nhập tài khoản khách hàng để xem danh sách đơn hoặc chi tiết một mã đơn cụ thể. Mã booking, email hoặc số điện thoại nhập trong hội thoại không thay thế bước đăng nhập và kiểm tra quyền sở hữu tại backend; hệ thống không hiển thị đơn của tài khoản khác.

## BG-06 — Xem dịch vụ đã sử dụng trong kỳ lưu trú

Các dịch vụ phát sinh được ghi nhận theo từng booking trong `service_request` và `service_usage` (số lượng, đơn giá áp dụng, giảm giá và tổng tiền). Lịch sử sử dụng dịch vụ là dữ liệu cá nhân của kỳ lưu trú, chỉ tra cứu sau khi xác thực và không đưa vào kho kiến thức dùng chung.
