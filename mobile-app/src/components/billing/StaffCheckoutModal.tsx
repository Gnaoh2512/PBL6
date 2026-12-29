import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { addToast } from '../common/Toast';
import WModal, { FooterBtn } from '../ui/WModal';
import { WButton, WInput } from '../ui/WebUI';
import SelectField from '../ui/SelectField';
import VietQrPaymentModal from '../payment/VietQrPaymentModal';
import { apiCall, formatDate, formatVND } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

interface Props {
  isOpen: boolean;
  bookingCode: string;
  onClose: () => void;
  onSettled: () => void;
}

const METHOD_OPTIONS = [
  { value: 'CASH', label: 'Tiền mặt (CASH)' },
  { value: 'BANK_TRANSFER', label: 'Chuyển khoản / VietQR (BANK_TRANSFER)' },
  { value: 'CARD', label: 'Thẻ ngân hàng (CARD)' },
];

const EARLY_POLICY_OPTIONS = [
  { value: 'FULL_STAY', label: 'Thu đủ toàn bộ kỳ đặt (FULL_STAY)' },
  { value: 'ACTUAL_PLUS_FEE', label: 'Đêm thực ở + phí 50% đêm còn lại' },
];

export default function StaffCheckoutModal({ isOpen, bookingCode, onClose, onSettled }: Props) {
  const [folio, setFolio] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [earlyPolicy, setEarlyPolicy] = useState('FULL_STAY');
  const [chargeOverstay, setChargeOverstay] = useState(false);
  const [cancelOpenServices, setCancelOpenServices] = useState(false);
  const [note, setNote] = useState('');
  const [qrOpen, setQrOpen] = useState(false);

  const loadFolio = useCallback(async () => {
    if (!bookingCode) return;
    setLoading(true);
    try {
      const res = await apiCall(`/api/public/bookings/${encodeURIComponent(bookingCode)}/folio`);
      if (res?.success && res.data) {
        setFolio(res.data);
      } else {
        setFolio(null);
        addToast(res?.message || 'Không thể tải thông tin hóa đơn.', 'error');
      }
    } catch (e: any) {
      setFolio(null);
      addToast(e?.message || 'Không thể tải thông tin hóa đơn.', 'error');
    } finally {
      setLoading(false);
    }
  }, [bookingCode]);

  useEffect(() => {
    if (isOpen && bookingCode) {
      setPaymentMethod('CASH');
      setEarlyPolicy('FULL_STAY');
      setChargeOverstay(false);
      setCancelOpenServices(false);
      setNote('');
      loadFolio();
    }
  }, [isOpen, bookingCode, loadFolio]);

  const handleSettle = async () => {
    if (!bookingCode) return;
    if ((folio?.openServiceRequestsCount || 0) > 0 && !cancelOpenServices) {
      addToast('Vui lòng xác nhận tự động hủy các phiếu dịch vụ đang mở hoặc hoàn tất chúng trước khi Check-out.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(bookingCode)}/settle-checkout`, {
        method: 'POST',
        body: {
          paymentMethod,
          note: note.trim() || undefined,
          earlyCheckoutPolicy: folio?.earlyCheckoutEligible ? earlyPolicy : 'FULL_STAY',
          chargeOverstayNights: (folio?.overdueNights || 0) > 0 ? chargeOverstay : false,
          cancelOpenServiceRequests: cancelOpenServices,
        },
      });
      if (res?.success) {
        addToast(`Đã quyết toán & Check-out thành công đơn ${bookingCode}!`, 'success');
        onClose();
        onSettled();
      }
    } catch (e: any) {
      addToast(e?.message || 'Không thể quyết toán Check-out.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openRequests: string[] = Array.isArray(folio?.openServiceRequestSummaries) ? folio.openServiceRequestSummaries : [];
  const remaining = Number(folio?.remainingBalance ?? 0);
  const overpaid = Number(folio?.overpaidAmount ?? 0);

  return (
    <>
      <WModal
        isOpen={isOpen}
        onClose={onClose}
        icon="receipt-outline"
        title={`Quyết toán & Check-out #${bookingCode}`}
        subtitle={folio ? `${folio.customerName || 'Khách'} · Phòng ${folio.roomNumber || '—'} · ${formatDate(folio.checkInDate)} → ${formatDate(folio.checkOutDate)}` : 'Đang tải thông tin hóa đơn...'}
        footer={
          <>
            <FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={onClose} disabled={submitting} /></FooterBtn>
            <FooterBtn>
              <WButton
                size="sm"
                icon="checkmark-circle-outline"
                title={submitting ? 'Đang xử lý…' : 'Chốt hóa đơn & Check-out'}
                disabled={loading || submitting || !folio}
                onPress={handleSettle}
              />
            </FooterBtn>
          </>
        }
      >
        {loading ? (
          <View style={{ paddingVertical: 32, alignItems: 'center' }}><ActivityIndicator color={COLORS.primary} /></View>
        ) : !folio ? (
          <AppText style={{ color: COLORS.textMuted, textAlign: 'center', paddingVertical: 20 }}>Không tải được thông tin hóa đơn.</AppText>
        ) : (
          <View style={{ gap: 14 }}>
            {/* Bill breakdown */}
            <View style={s.box}>
              <Line label={`Tiền phòng (${folio.nights || 1} đêm)`} value={formatVND(folio.roomCharge)} />
              {Number(folio.serviceCharge || 0) > 0 && <Line label="Dịch vụ phát sinh" value={formatVND(folio.serviceCharge)} />}
              <Line label="Thuế VAT (10%)" value={formatVND(folio.taxAmount)} />
              {Number(folio.discountAmount || 0) > 0 && <Line label="Giảm giá (Voucher / Hội viên)" value={`- ${formatVND(folio.discountAmount)}`} tone="success" />}
              <Line label="Đã cọc / Đã thanh toán" value={`- ${formatVND(folio.depositPaid)}`} tone="success" />
              <View style={s.divider} />
              <Line label="Tổng hóa đơn" value={formatVND(folio.totalAmount)} bold />
              <Line label="Còn cần thu" value={formatVND(remaining)} bold tone={remaining > 0 ? 'error' : 'success'} />
            </View>

            {/* Overpayment warning */}
            {overpaid > 0 && (
              <View style={s.warnBox}>
                <Ionicons name="alert-circle" size={16} color={COLORS.warning} />
                <AppText style={s.warnText}>
                  Khách đã thanh toán DƯ <AppText style={s.bold}>{formatVND(overpaid)}</AppText>. Sau khi Check-out cần hoàn tiền thừa cho khách.
                </AppText>
              </View>
            )}

            {/* Early checkout policy */}
            {folio.earlyCheckoutEligible && (
              <View style={s.section}>
                <AppText style={s.secTitle}>Chính sách trả phòng sớm</AppText>
                <SelectField ariaLabel="Chính sách trả sớm" value={earlyPolicy} onChange={setEarlyPolicy} options={EARLY_POLICY_OPTIONS} />
                {earlyPolicy === 'ACTUAL_PLUS_FEE' && (
                  <AppText style={s.hint}>
                    Ước tính tiền phòng mới: <AppText style={s.bold}>{formatVND(folio.earlyCheckoutRoomChargeEstimate)}</AppText> (gồm phí 50% đêm chưa ở: {formatVND(folio.earlyCheckoutFeeEstimate)}).
                  </AppText>
                )}
              </View>
            )}

            {/* Overstay nights toggle */}
            {(folio.overdueNights || 0) > 0 && (
              <TouchableOpacity activeOpacity={0.7} style={s.checkRow} onPress={() => setChargeOverstay((v) => !v)}>
                <Ionicons name={chargeOverstay ? 'checkbox' : 'square-outline'} size={20} color={COLORS.primary} />
                <AppText style={s.checkText}>
                  Tính phụ thu ở lố <AppText style={s.bold}>{folio.overdueNights} đêm</AppText> quá hạn trả phòng
                </AppText>
              </TouchableOpacity>
            )}

            {/* Open service requests guard */}
            {(folio.openServiceRequestsCount || 0) > 0 && (
              <View style={s.dangerBox}>
                <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.error, marginBottom: 4 }}>
                  Còn {folio.openServiceRequestsCount} yêu cầu dịch vụ chưa hoàn tất:
                </AppText>
                {openRequests.map((txt, idx) => (
                  <AppText key={idx} style={{ fontSize: 12, color: COLORS.text }}>• {txt}</AppText>
                ))}
                <TouchableOpacity activeOpacity={0.7} style={[s.checkRow, { marginTop: 8 }]} onPress={() => setCancelOpenServices((v) => !v)}>
                  <Ionicons name={cancelOpenServices ? 'checkbox' : 'square-outline'} size={20} color={COLORS.error} />
                  <AppText style={s.checkText}>Tự động hủy các yêu cầu dịch vụ đang mở khi Check-out</AppText>
                </TouchableOpacity>
              </View>
            )}

            {/* Payment method + VietQR */}
            <View style={s.section}>
              <AppText style={s.secTitle}>Phương thức thanh toán</AppText>
              <SelectField ariaLabel="Phương thức thanh toán" value={paymentMethod} onChange={setPaymentMethod} options={METHOD_OPTIONS} />
              {paymentMethod === 'BANK_TRANSFER' && remaining > 0 && (
                <View style={{ marginTop: 8 }}>
                  <WButton size="sm" variant="outline" icon="qr-code-outline" title="Hiển thị mã VietQR tất toán" onPress={() => setQrOpen(true)} />
                </View>
              )}
            </View>

            <WInput label="Ghi chú quyết toán" placeholder="Nhập ghi chú (tùy chọn)" value={note} onChangeText={setNote} />
          </View>
        )}
      </WModal>

      <VietQrPaymentModal
        isOpen={qrOpen}
        bookingCode={bookingCode}
        amount={remaining}
        type="SETTLEMENT"
        qrInfo={folio?.settlementQr}
        onClose={() => setQrOpen(false)}
        onSuccess={() => {
          setQrOpen(false);
          onClose();
          onSettled();
        }}
      />
    </>
  );
}

const Line = ({ label, value, bold, tone }: { label: string; value: string; bold?: boolean; tone?: 'success' | 'error' }) => (
  <View style={s.lineRow}>
    <AppText style={[s.lineLabel, bold && s.bold]}>{label}</AppText>
    <AppText style={[s.lineVal, bold && s.bold, tone === 'success' && { color: COLORS.success }, tone === 'error' && { color: COLORS.error }]}>{value}</AppText>
  </View>
);

const s = StyleSheet.create({
  box: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, padding: 14, gap: 8 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  lineLabel: { fontSize: 13, color: COLORS.textMuted, flexShrink: 1 },
  lineVal: { fontSize: 13, color: COLORS.text, fontFamily: FONTS.family.bodySemiBold },
  bold: { fontFamily: FONTS.family.bodyBold, color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 4 },
  section: { gap: 6 },
  secTitle: { fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: COLORS.textLight },
  hint: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  warnBox: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.warningBackground },
  warnText: { flex: 1, fontSize: 12, color: COLORS.warning, lineHeight: 17 },
  dangerBox: { padding: 12, borderRadius: RADIUS.md, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkText: { flex: 1, fontSize: 13, color: COLORS.text },
});
