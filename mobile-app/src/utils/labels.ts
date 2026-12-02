// Port of web utils/labels.js — Vietnamese labels for backend codes.
export type ServiceStatus = 'PENDING' | 'DELIVERING' | 'COMPLETED' | 'CANCELED';
export const SERVICE_STATUS_LABEL: Record<ServiceStatus, string> = { PENDING: 'Chờ xử lý', DELIVERING: 'Đang giao', COMPLETED: 'Hoàn tất', CANCELED: 'Đã hủy' };
export const SERVICE_STATUS_HINT: Record<ServiceStatus, string> = {
  PENDING: 'Đã tiếp nhận yêu cầu, nhân viên đang chuẩn bị',
  DELIVERING: 'Nhân viên đang giao dịch vụ lên phòng',
  COMPLETED: 'Dịch vụ đã hoàn tất phục vụ',
  CANCELED: 'Yêu cầu dịch vụ đã bị hủy',
};
export function normalizeServiceStatus(status?: any): ServiceStatus {
  const norm = String(status || 'PENDING').toUpperCase();
  if (['DELIVERING', 'IN_PROGRESS', 'DANG_GIAO'].includes(norm)) return 'DELIVERING';
  if (['COMPLETED', 'SETTLED', 'HOAN_THANH', 'DONE'].includes(norm)) return 'COMPLETED';
  if (['CANCELED', 'CANCELLED'].includes(norm)) return 'CANCELED';
  return 'PENDING';
}
export const serviceStatusLabel = (s?: any) => SERVICE_STATUS_LABEL[normalizeServiceStatus(s)];

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận', PENDING_DEPOSIT: 'Chờ đặt cọc', CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Đang lưu trú',
  CHECKED_OUT: 'Đã trả phòng', CANCELLED: 'Đã hủy', CANCELED: 'Đã hủy', EXPIRED: 'Đã hết hạn', NO_SHOW: 'Không đến',
};
export const bookingStatusLabel = (s?: any) => BOOKING_STATUS_LABEL[String(s || 'PENDING').toUpperCase()] || 'Đang xử lý';

export const LOYALTY_TXN_LABEL: Record<string, string> = {
  EARN: 'Tích điểm', EARNED: 'Tích điểm', ACCRUAL: 'Tích điểm', BONUS: 'Điểm thưởng', REDEEM: 'Đổi điểm', REDEEMED: 'Đổi điểm',
  SPEND: 'Dùng điểm', ADJUST: 'Điều chỉnh điểm', ADJUSTMENT: 'Điều chỉnh điểm', EXPIRE: 'Điểm hết hạn', EXPIRED: 'Điểm hết hạn',
  REFUND: 'Hoàn điểm', REVERSAL: 'Hoàn điểm', TIER_UPGRADE: 'Nâng hạng', TIER_DOWNGRADE: 'Hạ hạng',
};
export const loyaltyTxnLabel = (t?: any) => LOYALTY_TXN_LABEL[String(t || '').toUpperCase()] || 'Giao dịch điểm';

export const BENEFIT_TYPE_LABEL: Record<string, string> = {
  DISCOUNT: 'Giảm giá', DISCOUNT_PERCENT: 'Giảm giá theo phần trăm', PERCENT_DISCOUNT: 'Giảm giá theo phần trăm', FIXED_DISCOUNT: 'Giảm giá cố định',
  FREE_SERVICE: 'Dịch vụ miễn phí', ROOM_UPGRADE: 'Nâng hạng phòng', UPGRADE: 'Nâng hạng phòng', LATE_CHECKOUT: 'Trả phòng muộn',
  EARLY_CHECKIN: 'Nhận phòng sớm', BREAKFAST: 'Bữa sáng miễn phí', SPA: 'Ưu đãi spa', AIRPORT_TRANSFER: 'Đưa đón sân bay', VOUCHER: 'Mã ưu đãi',
};
export const benefitTypeLabel = (t?: any) => BENEFIT_TYPE_LABEL[String(t || '').toUpperCase()] || 'Ưu đãi hội viên';

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', TRANSFER: 'Chuyển khoản', VIETQR: 'VietQR', CARD: 'Thẻ', CREDIT_CARD: 'Thẻ tín dụng', MOMO: 'Ví MoMo',
};
export const paymentMethodLabel = (m?: any) => PAYMENT_METHOD_LABEL[String(m || '').toUpperCase()] || 'Khác';
