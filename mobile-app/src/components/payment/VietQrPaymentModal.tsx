// Port of web VietQrPaymentModal.jsx (bottom sheet on mobile): live VietQR, 3s polling, copy buttons, success state.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { AppText } from '../common/AppText';
import WModal, { FooterBtn } from '../ui/WModal';
import { WButton } from '../ui/WebUI';
import { addToast } from '../common/Toast';
import { apiCall, formatVND } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

export default function VietQrPaymentModal({ isOpen, onClose, bookingCode = '', amount = 0, type = 'DEPOSIT', title, qrInfo, onContinue, onSuccess }: {
  isOpen: boolean; onClose: () => void; bookingCode?: string; amount?: number; type?: 'DEPOSIT' | 'SETTLEMENT'; title?: string; qrInfo?: any;
  onContinue?: () => void; onSuccess?: (data: any) => void;
}) {
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentExpired, setPaymentExpired] = useState(false);
  const [qrImageFailed, setQrImageFailed] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [countdown, setCountdown] = useState(3);
  const [resolvedQr, setResolvedQr] = useState<any>(qrInfo || null);
  const [resolvedAmount, setResolvedAmount] = useState<number>(Number(amount || qrInfo?.amount || 0));
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState('');
  const polling = useRef<ReturnType<typeof setInterval> | null>(null);
  const cd = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanCode = (bookingCode || '').trim().toUpperCase();

  const fetchLiveQr = useCallback(async () => {
    if (!cleanCode) return;
    setLoadingQr(true);
    setQrError('');
    setQrImageFailed(false);
    try {
      if (type === 'SETTLEMENT') {
        const res = await apiCall(`/api/public/bookings/${encodeURIComponent(cleanCode)}/folio`, { silentError: true });
        if (res?.success && res.data) {
          const qr = res.data.settlementQr;
          if (qr?.accountNo) {
            setResolvedQr(qr);
            setResolvedAmount(Number(qr.amount ?? res.data.remainingBalance ?? amount ?? 0));
          } else {
            setQrError('Không lấy được thông tin tài khoản nhận tất toán từ máy chủ.');
          }
        } else {
          setQrError(res?.message || 'Không thể tải thông tin hóa đơn để tạo mã VietQR.');
        }
      } else {
        let res = await apiCall(`/api/customer/bookings/history/${encodeURIComponent(cleanCode)}`, { silentError: true });
        if (!res?.success || !(res.data?.qrCode || res.data?.qrInfo)) {
          res = await apiCall(`/api/public/bookings/${encodeURIComponent(cleanCode)}`, { silentError: true });
        }
        if (res?.success && res.data) {
          const status = String(res.data.status || res.data.bookingStatus || '').toUpperCase();
          if (status === 'EXPIRED') {
            setPaymentExpired(true);
            return;
          }
          const qr = res.data.qrCode || res.data.qrInfo;
          if (qr?.accountNo) {
            setResolvedQr(qr);
            setResolvedAmount(Number(qr.amount ?? res.data.depositRequired ?? amount ?? 0));
          } else {
            setQrError('Không lấy được thông tin tài khoản SePay từ máy chủ.');
          }
        } else {
          setQrError(res?.message || 'Không thể tải mã VietQR thanh toán cọc từ máy chủ.');
        }
      }
    } catch {
      setQrError('Lỗi kết nối khi tải thông tin mã VietQR.');
    } finally {
      setLoadingQr(false);
    }
  }, [cleanCode, type, amount]);

  useEffect(() => {
    if (!isOpen) return;
    setPaymentExpired(false);
    if (qrInfo?.accountNo) {
      setResolvedQr(qrInfo);
      setResolvedAmount(Number(amount || qrInfo.amount || 0));
      setQrError('');
    } else if (cleanCode) {
      fetchLiveQr();
    }
  }, [isOpen, qrInfo, amount, cleanCode, fetchLiveQr]);

  const effectiveQr = resolvedQr || qrInfo || null;
  const effectiveAmount = resolvedAmount || Number(amount || effectiveQr?.amount || 0);
  const bankId = effectiveQr?.bankId || '';
  const accountNo = effectiveQr?.accountNo || '';
  const accountName = effectiveQr?.accountName || '';
  const transferContent = effectiveQr?.transferContent || (type === 'SETTLEMENT' ? `SEVQR PBL6 SETTLE ${cleanCode}` : `SEVQR PBL6 ${cleanCode}`);
  const qrImageUrl = effectiveQr?.qrImageUrl || (bankId && accountNo
    ? `https://img.vietqr.io/image/${bankId}-${accountNo}-compact2.png?amount=${Math.round(effectiveAmount)}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(accountName)}`
    : '');

  const stop = () => { if (polling.current) clearInterval(polling.current); if (cd.current) clearInterval(cd.current); };
  const success = (data: any) => {
    stop(); setPaymentSuccess(true);
    addToast(type === 'SETTLEMENT' ? 'Tất toán chi phí phòng thành công!' : 'Thanh toán tiền cọc thành công! Đơn đặt phòng đã được xác nhận.', 'success', 5000);
    onSuccess?.(data);
    if (onContinue) {
      let t = 3; setCountdown(t);
      cd.current = setInterval(() => { t -= 1; setCountdown(t); if (t <= 0) { if (cd.current) clearInterval(cd.current); onContinue(); } }, 1000);
    }
  };

  useEffect(() => {
    if (!isOpen || paymentSuccess || !cleanCode) return;
    const check = async () => {
      try {
        if (type === 'SETTLEMENT') {
          const res = await apiCall(`/api/public/bookings/${cleanCode}/folio`, { silentError: true });
          if (res?.success && res.data) {
            const settled = res.data.isFullySettled || (res.data.remainingBalance != null && res.data.remainingBalance <= 0) || res.data.bookingStatus === 'CHECKED_OUT';
            if (settled) success(res.data);
          }
        } else {
          const res = await apiCall(`/api/public/bookings/${cleanCode}/payment-status`, { silentError: true });
          if (res?.success && res.data) {
            const st = String(res.data.status || res.data.bookingStatus || '').toUpperCase();
            if (st === 'EXPIRED') {
              stop();
              setPaymentExpired(true);
              addToast('Đơn đặt phòng đã quá hạn thanh toán cọc.', 'warning', 4000);
              return;
            }
            const paid = res.data.isPaid || res.data.paid || st === 'CONFIRMED' || st === 'CHECKED_IN';
            if (paid) success(res.data);
          }
        }
      } catch { /* silent polling failure */ }
    };
    check();
    polling.current = setInterval(check, 3000);
    return () => { if (polling.current) clearInterval(polling.current); };
  }, [isOpen, paymentSuccess, cleanCode, type]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { stop(); setPaymentSuccess(false); onClose(); };
  const simulate = async () => {
    if (!cleanCode) return;
    setSimulating(true);
    try {
      const res = await apiCall(`/api/public/bookings/${cleanCode}/${type === 'SETTLEMENT' ? 'simulate-settlement' : 'simulate-deposit'}`, { method: 'POST' });
      if (res?.success) success(res.data); else addToast('Không thể giả lập thanh toán lúc này', 'error');
    } catch (e: any) { addToast(e.message || 'Lỗi giả lập thanh toán', 'error'); }
    finally { setSimulating(false); }
  };
  const copy = async (text: string, key: string) => {
    await Clipboard.setStringAsync(text);
    setCopiedKey(key); addToast(`Đã sao chép: ${text}`, 'info', 2000);
    setTimeout(() => setCopiedKey(''), 2000);
  };

  const CopyBtn = ({ k, text }: { k: string; text: string }) => (
    <TouchableOpacity onPress={() => copy(text, k)} style={[s.copy, copiedKey === k && { backgroundColor: '#e8f5ef', borderColor: '#bbf7d0' }]}>
      <Ionicons name={copiedKey === k ? 'checkmark' : 'copy-outline'} size={11} color={copiedKey === k ? '#15803d' : COLORS.primary} />
      <AppText style={{ fontSize: 11, color: copiedKey === k ? '#15803d' : COLORS.primary }}>{copiedKey === k ? 'Đã chép' : 'Sao chép'}</AppText>
    </TouchableOpacity>
  );
  const Row = ({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) => (
    <View style={[s.row, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}><AppText style={s.label}>{label}</AppText><View style={s.value}>{children}</View></View>
  );

  return (
    <WModal isOpen={isOpen} onClose={close} icon="qr-code-outline" title={title || (type === 'SETTLEMENT' ? 'Thanh Toán Hóa Đơn Qua VietQR' : 'Thanh Toán Tiền Cọc Qua VietQR')} subtitle={bookingCode ? `Mã đặt phòng #${bookingCode}` : undefined}
      footer={<>
        <FooterBtn><WButton size="sm" variant="outline" title={paymentSuccess ? 'Đóng' : 'Hủy & Để sau'} onPress={close} /></FooterBtn>
        {!paymentSuccess && <FooterBtn><WButton size="sm" variant="outline" icon="flash" title={simulating ? 'Đang xử lý...' : 'Giả lập thanh toán (Demo)'} disabled={simulating} onPress={simulate} textStyle={{ fontSize: 11 }} /></FooterBtn>}
      </>}>
      <View style={{ alignItems: 'center' }}>
        {paymentExpired ? (
          <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12, gap: 10 }}>
            <Ionicons name="time-outline" size={48} color={COLORS.warning} />
            <AppText style={s.successTitle}>Đơn Đã Hết Hạn Giữ Phòng</AppText>
            <AppText style={s.successDesc}>Đơn đặt phòng <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{cleanCode}</AppText> đã quá thời hạn thanh toán tiền cọc. Vui lòng tạo đơn đặt phòng mới.</AppText>
          </View>
        ) : !paymentSuccess ? (
          loadingQr ? (
            <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
              <ActivityIndicator color={COLORS.primary} />
              <AppText style={{ fontSize: 13, color: COLORS.textMuted }}>Đang tải mã VietQR chính xác từ hệ thống...</AppText>
            </View>
          ) : !accountNo || !qrImageUrl ? (
            <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12, gap: 12 }}>
              <Ionicons name="alert-circle-outline" size={42} color={COLORS.warning} />
              <AppText style={{ fontSize: 13, color: COLORS.textMuted, textAlign: 'center' }}>
                {qrError || 'Chưa tải được thông tin tài khoản ngân hàng SePay từ máy chủ.'}
              </AppText>
              <WButton size="sm" variant="outline" icon="refresh-outline" title="Tải lại mã QR" onPress={fetchLiveQr} />
            </View>
          ) : (
          <>
            <View style={s.wait}><View style={s.dot} /><AppText style={s.waitText}>Đang chờ chuyển khoản (tự động kiểm tra mỗi 3s)...</AppText></View>
            <View style={s.qrCard}>
              {!qrImageFailed ? <Image source={{ uri: qrImageUrl }} style={s.qrImg} resizeMode="contain" onError={() => setQrImageFailed(true)} accessibilityLabel={`Mã VietQR thanh toán ${formatVND(effectiveAmount)}`} />
                : <View style={[s.qrImg, s.qrFallback]}><Ionicons name="qr-code-outline" size={48} color={COLORS.primary} /><AppText style={{ fontSize: 13, color: COLORS.textMuted, textAlign: 'center' }}>Không tải được ảnh VietQR trực tiếp. Vui lòng chuyển khoản theo thông tin bên dưới.</AppText></View>}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}><Ionicons name="shield-checkmark" size={13} color={COLORS.success} /><AppText style={{ fontSize: 11, color: COLORS.textLight }}>VietQR chuẩn Napas 24/7</AppText></View>
            </View>
            <View style={s.info}>
              <Row label="Số tiền thanh toán:"><AppText style={s.amount}>{formatVND(effectiveAmount)}</AppText></Row>
              <Row label="Mã đặt phòng:"><AppText style={{ fontFamily: FONTS.family.bodyBold, color: COLORS.primary }}>{cleanCode}</AppText></Row>
              <Row label="Nội dung chuyển khoản:"><View style={s.content}><AppText style={s.contentText}>{transferContent}</AppText></View><CopyBtn k="content" text={transferContent} /></Row>
              <Row label="Ngân hàng thụ hưởng:"><AppText style={{ fontFamily: FONTS.family.bodySemiBold, textAlign: 'right' }}>{bankId === 'MB' ? 'MB Bank (Ngân hàng Quân Đội)' : bankId}</AppText></Row>
              <Row label="Số tài khoản:"><AppText style={{ fontFamily: FONTS.family.bodyBold }}>{accountNo}</AppText><CopyBtn k="account" text={accountNo} /></Row>
              <Row label="Chủ tài khoản:" last><AppText style={{ fontFamily: FONTS.family.bodyBold, textAlign: 'right' }}>{accountName}</AppText></Row>
            </View>
            <View style={s.note}>
              <Ionicons name="warning" size={14} color="#d97706" style={{ marginTop: 2 }} />
              <AppText style={{ flex: 1, fontSize: 12, lineHeight: 17.4, color: COLORS.textMuted }}><AppText style={{ fontFamily: FONTS.family.bodyBold }}>Lưu ý:</AppText> Vui lòng giữ nguyên nội dung chuyển khoản <AppText style={{ fontFamily: 'monospace' as any }}>{transferContent}</AppText> để hệ thống tự động nhận diện và kích hoạt phòng ngay lập tức.</AppText>
            </View>
          </>
          )
        ) : (
          <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12 }}>
            <View style={s.successIcon}><Ionicons name="checkmark" size={38} color="#fff" /></View>
            <AppText style={s.successTitle}>Thanh Toán Thành Công!</AppText>
            <AppText style={s.successDesc}>Hệ thống đã nhận được <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{formatVND(effectiveAmount)}</AppText> cho đơn đặt phòng <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{cleanCode}</AppText>. Trạng thái thanh toán đã được cập nhật thành công!</AppText>
            {onContinue && <View style={s.countdown}><Ionicons name="sync" size={13} color={COLORS.primary} /><AppText style={{ fontSize: 13, color: COLORS.primary }}>Tự động chuyển hướng sau <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{Math.max(0, countdown)}s</AppText>...</AppText></View>}
            <View style={{ marginTop: 16, alignSelf: 'stretch' }}>
              {onContinue ? <WButton icon="arrow-forward-circle-outline" title="Chuyển tiếp ngay" onPress={onContinue} /> : <WButton icon="checkmark-circle-outline" title="Hoàn tất" onPress={close} />}
            </View>
          </View>
        )}
      </View>
    </WModal>
  );
}

const s = StyleSheet.create({
  wait: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#fef7e8', borderWidth: 1, borderColor: '#fde68a', marginBottom: 18 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#d97706' },
  waitText: { fontSize: 13, color: '#b45309', fontFamily: FONTS.family.bodyMedium, flexShrink: 1 },
  qrCard: { alignItems: 'center', backgroundColor: '#fff', padding: 14, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, marginBottom: 20, maxWidth: 280, width: '100%', shadowColor: COLORS.primary, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  qrImg: { width: 250, height: 250, borderRadius: RADIUS.sm, backgroundColor: '#f8fafb' },
  qrFallback: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, backgroundColor: COLORS.background },
  info: { width: '100%', backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, paddingVertical: 14, paddingHorizontal: 18, marginBottom: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, gap: 12 },
  label: { color: COLORS.textLight, fontSize: 12, flexShrink: 0 },
  value: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, justifyContent: 'flex-end', flexWrap: 'wrap' },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2, paddingHorizontal: 7, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
  amount: { fontFamily: FONTS.family.bodyBold, fontSize: 21.6, color: COLORS.error },
  content: { paddingVertical: 2, paddingHorizontal: 6, backgroundColor: '#fff', borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.primary, borderRadius: RADIUS.sm },
  contentText: { fontFamily: 'monospace' as any, fontSize: 14, color: COLORS.primaryDark },
  note: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#fffdf5', borderWidth: 1, borderColor: '#fde68a', paddingVertical: 10, paddingHorizontal: 14, borderRadius: RADIUS.sm, marginBottom: 16 },
  successIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.success, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  successTitle: { fontFamily: FONTS.family.headingSemiBold, fontSize: 20, color: COLORS.text, marginBottom: 8 },
  successDesc: { fontSize: 14, lineHeight: 21, color: COLORS.textLight, textAlign: 'center' },
  countdown: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: COLORS.primarySubtle },
});
