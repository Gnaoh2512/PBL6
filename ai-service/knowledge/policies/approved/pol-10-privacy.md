---
document_id: "azure-bay-pol-10"
title: "Chính sách quyền riêng tư và dữ liệu — Azure Bay"
category: "policy"
version: "1.0.0"
status: "approved"
approved: true
approved_by: "user-azure-bay"
approved_at: "2026-12-02"
effective_from: 2026-12-02
effective_to: null
synthetic: false
source_ref: "policy:azure-bay/hotel-policies-v1.0.0"
observed_at: "2026-12-02"
updated_at: "2026-12-02"
---

# POL-10 — Quyền riêng tư và lưu giữ dữ liệu (1.0.0)

> Chính sách chính thức Azure Bay · Hiệu lực từ 02/12/2026 (UTC+07:00). Trường hợp chưa rõ phiên bản áp dụng, chứng từ hoặc số tiền thực thu cần nhân viên đối soát.

## POL-10-U01 Dữ liệu cá nhân và quyền truy cập

- Azure Bay áp dụng nguyên tắc thu thập dữ liệu tối thiểu cho mục đích đặt và lưu trú. Chỉ thu trường cần cho mục đích đặt/lưu trú qua luồng bảo vệ, thông báo mục đích và phạm vi dùng.
- Không đưa JWT, mật khẩu/khóa, giấy tờ, liên hệ, hồ sơ/giao dịch khách hoặc hội thoại cá nhân vào FAQ/corpus/model/log trợ lý hay nguồn công khai. Giá/chính sách tĩnh không kèm bản ghi khách; khách dán dữ liệu riêng vào chat cần dùng luồng bảo vệ, không tái dùng làm ví dụ/training.
- Dữ liệu riêng chỉ xem ở màn hình nghiệp vụ có kiểm tra quyền; mã booking/email/số điện thoại trong chat không tự chứng minh quyền. Không dùng yêu cầu xóa chưa xác minh để xóa dữ liệu người khác.
- Không tái dùng marketing/chia sẻ bên thứ ba nếu chưa có đồng ý và review riêng. Không tự tuyên bố mã hóa, tự động xóa, tuân thủ pháp luật hoặc ngân hàng đã bảo mật khi chưa có chứng cứ.

## POL-10-U02 Hạn log gốc và log trong backup

- Theo UTC+07:00, log gốc đã làm sạch tối đa 14 ngày liên tục từ lúc log được tạo. Log trong backup cũng cùng hạn đó, không reset tuổi theo ngày sao chép; backup 30 ngày không được kéo dài hạn log.
- Trước hạn phải loại log hết hạn hoặc xóa cả backup nếu không tách được; backup chứa nhiều log theo hạn sớm nhất còn bên trong. Bản sao gồm nhiều loại dữ liệu áp hạn sớm nhất.
- Chỉ gia hạn nếu quản lý xác nhận lý do, phạm vi tối thiểu, loại/bản sao/bản ghi, người chịu trách nhiệm, ngày kết thúc và lịch xem lại. Giữ log quá 14 ngày phải ghi ngoại lệ log riêng, không ngầm dùng hạn backup hay lưu vô thời hạn.
- Phải kiểm kê backup, bản xuất và bản khôi phục; chưa xóa hết hoặc đang giữ ngoại lệ thì nói rõ phần còn lại, không báo đã xóa hoàn toàn. Đây là quy trình thủ công đề xuất, không cam kết xóa tự động.
- Ví dụ log tạo 01/12/2026 10:00: gốc và mọi backup chứa log hết hạn 15/12 10:00 nếu không có ngoại lệ riêng.

## POL-10-U03 Snapshot, backup không log và bản khôi phục

- UTC+07:00: Bản sao lưu dữ liệu (DB/snapshot/backup) không chứa log được lưu giữ tối đa 30 ngày lịch theo chu kỳ vận hành (hết ngày địa phương UTC+07:00), trừ khi có yêu cầu gia hạn được phê duyệt riêng.
- Log gốc và trong backup tối đa 14 ngày từ lúc log tạo, không reset theo sao chép. Bản có nhiều loại áp hạn sớm nhất; không dùng hạn backup 30 ngày để kéo dài log.
- Bản sao tạm để khôi phục tối đa 24 giờ từ lúc tạo và không vượt hạn gốc sớm nhất của dữ liệu bên trong. Đưa vào dùng tiếp vẫn giữ tuổi/hạn gốc; kiểm tra dấu vết đã xóa/hết hạn trước khôi phục, không đưa log hết hạn trở lại.
- Gia hạn chỉ khi quản lý ghi lý do, phạm vi tối thiểu, loại/bản sao/bản ghi, người chịu trách nhiệm, hạn kết thúc và lịch xem lại; log quá hạn cần ngoại lệ log riêng. Kiểm kê backup/bản xuất/bản khôi phục, chưa xử lý hết thì không nói đã xóa toàn bộ; không hứa tự động xóa.
- Ví dụ log tạo 01/12 10:00, bản khôi phục tạo 14/12 18:00: hạn 15/12 10:00, sớm hơn 24 giờ. Ví dụ chu kỳ kết thúc 10/12/2026: bản sao lưu không chứa log hết hạn cuối ngày 09/01/2027.

## POL-10-U04 Yêu cầu xem, sửa, xóa và sự cố

- Yêu cầu xem/sửa/xóa qua bộ phận hỗ trợ khách sạn, xác minh quyền người yêu cầu và thông báo kết quả hoặc phần còn phải xử lý. Không dùng mã booking/email/số điện thoại trong chat thay kiểm tra quyền, không xóa dữ liệu người khác theo yêu cầu chưa xác minh.
- Phản ánh có dấu thời gian theo UTC+07:00: mục tiêu xác nhận tiếp nhận ≤24 giờ liên tục, hướng xử lý ≤3 ngày làm việc kể cả còn thiếu. Thứ Hai–thứ Sáu theo lịch làm việc, không dùng lịch nghỉ lễ; đếm từ ngày làm việc kế tiếp, hạn 23:59:59 ngày thứ N.
- Nhân viên xác nhận bộ tối thiểu: vụ việc/phiên bản liên quan, quyền và kênh phản hồi, nội dung/thời điểm/yêu cầu/chứng cứ; thêm chứng từ/phân bổ/hoàn/kênh nhận hoàn chỉ nếu liên quan tiền. Từ lần đầu đủ, mục tiêu kết luận ban đầu ≤7 ngày làm việc cùng cách đếm; mốc chưa rõ cần đối soát, không backdate/reset vì xử lý chậm.
- Thiếu thông tin thì nêu phần thiếu/người xử lý/mốc cập nhật; quá thời hạn mục tiêu/mốc cập nhật hoặc chờ duyệt chưa có mốc cập nhật thì chuyển cấp xử lý. Chưa có hạn tổng, thời hạn mục tiêu phê duyệt/ngân hàng hoặc thời hạn pháp lý tự cam kết.
- Nhập nhầm dữ liệu nhạy cảm/lộ secret: dừng dùng/chia sẻ phần đó, chuyển người phụ trách; không sao chép vào policy/ví dụ/log. Còn backup/bản xuất/bản khôi phục hoặc giữ ngoại lệ thì nói rõ, không báo xóa hoàn toàn; gia hạn phải có lý do/phạm vi/người phụ trách/hạn và lịch xem lại.
