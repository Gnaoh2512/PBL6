# Knowledge khách sạn Azure Bay — Đã duyệt Production (2026-12-02)

Ngày đối chiếu và phê duyệt: **2026-12-02** (theo ủy quyền phê duyệt của người dùng `user-azure-bay`).
Nguồn đối chiếu: cơ sở dữ liệu `hotel_management` V4 (`schema_v4_clean.sql` + `dummy_data.sql`), cấu hình backend (`BE/src/main/resources/application.properties`) và bộ 10 chính sách vận hành Azure Bay (`POL-01`..`POL-10`).

## Nguyên tắc phân tách nguồn đã áp dụng

1. **Hạng phòng, tiện nghi vật lý và dịch vụ** (`faq/general.md`, `faq/room-catalog.md`, `faq/booking-guide.md`, `services/usage-guide.md`): đối chiếu **100% với cơ sở dữ liệu** (`room_type` ID `1..3`, `service` ID `1..15`, `service_category` ID `1..4`, `loyalty_tier` / `tier_benefit`). Không tự thêm tiện ích vật lý chưa có trong cơ sở dữ liệu (như hồ bơi, phòng tập gym, bãi đỗ xe riêng).
2. **Chính sách vận hành & quy định lưu trú** (`policies/approved/pol-01..pol-10.md`): là quy định nghiệp vụ khách sạn (giờ nhận/trả phòng `14:00`/`12:00`, cọc `30%`, giữ chỗ `15 phút`, bậc hủy/hoàn cọc, quy định tuổi/trẻ em, mặc định không tiếp nhận thú cưng, khiếu nại và quyền riêng tư), đồng bộ các tham số hệ thống hiện có (`deposit-percentage=30`, `payment-timeout-minutes=15`, thuế `10%`, sức chứa hạng phòng và tên dịch vụ trong database).

## Danh sách 14 tài liệu Production (`SOURCES["production"]`)

| Nhóm | File | `document_id` | Version | Trạng thái |
| --- | --- | --- | --- | --- |
| FAQ & Danh mục DB | [general.md](faq/general.md) | `faq-general` | `1.0.0` | `approved` |
| FAQ & Danh mục DB | [room-catalog.md](faq/room-catalog.md) | `room-catalog` | `1.0.0` | `approved` |
| FAQ & Danh mục DB | [booking-guide.md](faq/booking-guide.md) | `faq-booking-guide` | `1.0.0` | `approved` |
| FAQ & Danh mục DB | [usage-guide.md](services/usage-guide.md) | `service-usage-guide` | `1.0.0` | `approved` |
| Chính sách vận hành | `policies/approved/pol-01-booking.md` .. `pol-10-privacy.md` | `azure-bay-pol-01` .. `azure-bay-pol-10` | `1.0.0` | `approved` |

## Lưu ý bảo trì

- Thư mục `policies/publication-draft/` được giữ nguyên bất biến để bảo toàn bộ kiểm thử hồi quy `demo_synthetic` hiện có.
- Giá phòng, phòng trống, đơn giá dịch vụ hiện hành và booking cá nhân **luôn tra cứu trực tiếp qua Spring Tool Broker**, không lấy từ tài liệu tĩnh.
- Khi thay đổi `room_type`, `service`, `loyalty_tier` hoặc chính sách khách sạn, cần cập nhật tài liệu tương ứng, build lại snapshot và phát hành catalog grounding mới.
