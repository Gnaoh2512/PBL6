// Port of web GuestDashboardPage.jsx (mobile view).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import { Badge, BookingBadge, ServiceStatusBadge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, StackGap, StatIcon, ToolbarTitle, TableCard, Pager, usePaged, TitleAction } from '../../components/ui/PortalUI';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDate, formatVND, todayISOString } from '../../services/portalApi';
import { getRoomVisual } from '../../data/webContent';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const stayStates = new Set(['CONFIRMED', 'CHECKED_IN']);

export default function GuestOverviewScreen() {
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  const [bookings, setBookings] = useState<any[]>([]);
  const [folio, setFolio] = useState<any>(null);
  const [loyalty, setLoyalty] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const today = todayISOString();

  const load = useCallback(async () => {
    const [b, l, r] = await Promise.all([
      apiCall('/api/customer/bookings/history', { silentError: true }),
      apiCall('/api/customer/loyalty/profile', { silentError: true }),
      apiCall('/api/customer/service-requests/my-requests', { silentError: true }),
    ]);
    const list: any[] = b.success ? b.data || [] : [];
    setBookings(list);
    setLoyalty(l.success ? l.data : null);
    setRequests(r.success ? r.data || [] : []);
    const next = list.filter((x) => stayStates.has(x.bookingStatus) && String(x.checkOutDate) >= today).sort((a, c) => String(a.checkInDate).localeCompare(String(c.checkInDate)))[0];
    if (next) {
      const billing = await apiCall(`/api/public/bookings/${encodeURIComponent(next.bookingCode)}/folio`, { silentError: true });
      if (billing.success) setFolio(billing.data);
      else {
        const detail = await apiCall(`/api/customer/bookings/history/${encodeURIComponent(next.bookingCode)}`, { silentError: true });
        if (detail.success) setFolio(detail.data);
      }
    }
    setLoading(false);
  }, [today]);
  useEffect(() => { load(); }, [load]);

  const nextStay = bookings.filter((x) => stayStates.has(x.bookingStatus) && String(x.checkOutDate) >= today).sort((a, c) => String(a.checkInDate).localeCompare(String(c.checkInDate)))[0] || null;
  const balance = folio?.remainingBalance ?? (nextStay ? Math.max(0, Number(nextStay.totalAmount || 0) - Number(nextStay.depositPaid ?? nextStay.depositAmount ?? nextStay.depositApplied ?? 0)) : 0);
  const activeRequests = requests.filter((r) => !['COMPLETED', 'CANCELED', 'CANCELLED'].includes(r.status));
  const firstName = user?.fullName?.split(' ').pop() || user?.fullName || user?.username || 'quý khách';
  const paged = usePaged(requests.slice(0, 5), 5);

  const goServices = () => nav.navigate('Services', nextStay ? { bookingCode: nextStay.bookingCode } : undefined);
  const goBookings = () => nav.navigate('MyBookings');
  const payQr = () => nav.navigate('Payment', {
    bookingCode: nextStay.bookingCode,
    depositRequired: nextStay.bookingStatus === 'PENDING_DEPOSIT' ? nextStay.depositRequired || balance : balance,
  });
  const paidFull = nextStay?.isPaidFull || folio?.isFullySettled;

  return (
    <PortalPage onRefresh={load}>
      <PageTitle
        title={`Xin chào, ${firstName}`}
        subtitle={nextStay ? 'Kỳ nghỉ của bạn sắp bắt đầu. Dưới đây là thông tin phòng nghỉ, dịch vụ và thanh toán.' : 'Chào mừng bạn quay trở lại với khu nghỉ dưỡng Azure Bay.'}
      >
        <TitleAction icon="calendar-outline" title="Đặt thêm phòng" onPress={() => nav.navigate('Rooms')} />
        <TitleAction variant="outline" icon="time-outline" title="Lịch sử đặt phòng" onPress={goBookings} />
      </PageTitle>

      {loading ? <LoadingCard /> : (
        <StackGap>
          {/* Next stay */}
          <WCard>
            <ToolbarTitle icon="briefcase-outline" title="Kỳ nghỉ của bạn" right={nextStay ? <BookingBadge status={nextStay.bookingStatus} /> : undefined} />
            {nextStay ? (
              <CardBody>
                <View style={s.photoWrap}>
                  <Image source={{ uri: getRoomVisual({ roomTypeName: nextStay.roomTypeName }).image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  <View style={s.tag}><AppText style={s.tagText}>AZURE BAY RESORT</AppText></View>
                </View>
                <View style={{ marginTop: 16, gap: 16 }}>
                  <View>
                    <AppText style={s.stayName}>{nextStay.roomTypeName || 'Kỳ nghỉ dưỡng cao cấp'}</AppText>
                    <AppText style={s.sub}>
                      Mã đặt phòng: <AppText style={{ color: COLORS.primary, fontSize: 14, fontFamily: FONTS.family.bodyBold }}>{nextStay.bookingCode}</AppText>
                      {nextStay.roomNumber ? <AppText style={s.sub}> · Số phòng: <AppText style={{ fontFamily: FONTS.family.bodyBold, color: COLORS.text }}>{nextStay.roomNumber}</AppText></AppText> : null}
                    </AppText>
                  </View>
                  <View style={s.facts}>
                    <Fact label="Nhận phòng" value={formatDate(nextStay.checkInDate)} sub="Từ 14:00" />
                    <Fact label="Trả phòng" value={formatDate(nextStay.checkOutDate)} sub="Trước 12:00" />
                    <Fact label="Số lượng khách" value={`${nextStay.guestCount || 1} người`} sub={`${nextStay.nights || 1} đêm lưu trú`} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <WButton fullWidth={false} style={{ flex: 1 }} icon="eye-outline" title="Xem chi tiết đặt phòng" onPress={goBookings} />
                    <WButton fullWidth={false} style={{ flex: 1 }} variant="outline" icon="receipt-outline" title="Gọi dịch vụ & Hóa đơn" onPress={goServices} />
                  </View>
                </View>
              </CardBody>
            ) : (
              <EmptyState icon="sunny-outline" action={<WButton icon="search" title="Khám phá & Đặt phòng ngay" onPress={() => nav.navigate('Rooms')} style={{ marginTop: 16 }} />}>
                Bạn chưa có kỳ nghỉ nào sắp tới. Hãy chọn ngày lưu trú để khám phá những căn phòng tuyệt đẹp tại Azure Bay.
              </EmptyState>
            )}
          </WCard>

          {/* Payment */}
          <WCard>
            <ToolbarTitle icon="wallet-outline" title="Thanh toán & Chi phí" right={nextStay ? <Badge tone={paidFull ? 'success' : 'warning'}>{paidFull ? 'Đã thanh toán đủ' : 'Thanh toán tại quầy'}</Badge> : undefined} />
            <CardBody>
              {nextStay ? (
                <>
                  <View style={s.balance}>
                    <View>
                      <AppText style={s.balanceLabel}>Số tiền cần thanh toán</AppText>
                      <AppText style={s.hint}>Cần thanh toán khi làm thủ tục</AppText>
                    </View>
                    <AppText style={s.balanceValue}>{formatVND(balance)}</AppText>
                  </View>
                  <SumRow label="Tiền phòng" value={formatVND(folio?.roomCharge ?? nextStay.roomCharge ?? nextStay.totalAmount ?? 0)} />
                  {Number(folio?.serviceCharge ?? 0) > 0 && <SumRow label="Dịch vụ phát sinh" value={formatVND(folio.serviceCharge)} />}
                  {Number(folio?.taxAmount ?? 0) > 0 && <SumRow label="Thuế giá trị gia tăng" value={formatVND(folio.taxAmount)} />}
                  {Number(folio?.discountAmount ?? 0) > 0 && <SumRow label="Giảm giá (hội viên / voucher)" value={`- ${formatVND(folio.discountAmount)}`} success />}
                  <SumRow label="Tiền cọc đã thanh toán" value={formatVND(folio?.depositPaid ?? nextStay.depositPaid ?? nextStay.depositAmount ?? nextStay.depositApplied ?? 0)} success />
                  <SumRow label="Tổng chi phí dự kiến" value={formatVND(folio?.totalAmount ?? nextStay.totalAmount)} last />
                  <View style={{ marginTop: 16, gap: 8 }}>
                    {balance > 0 && <WButton size="sm" icon="qr-code-outline" title={`Thanh toán VietQR (${formatVND(balance)})`} onPress={payQr} />}
                    <WButton size="sm" variant="outline" icon="receipt-outline" title="Xem chi tiết bảng kê hóa đơn" onPress={goServices} />
                  </View>
                </>
              ) : <EmptyState>Chi tiết thanh toán sẽ xuất hiện sau khi bạn đặt phòng.</EmptyState>}
            </CardBody>
          </WCard>

          {/* Quick access */}
          <WCard>
            <ToolbarTitle icon="compass-outline" title="Dịch vụ & Tiện ích" />
            <LinkRow tone="primary" icon="sparkles-outline" title="Dịch vụ & Hóa đơn" sub="Gọi món tại phòng, spa thư giãn và đồ uống" onPress={goServices} />
            <LinkRow tone="info" icon="calendar-outline" title="Lịch sử đặt phòng" sub={`${bookings.length} đơn đặt phòng trong tài khoản`} onPress={goBookings} />
            <LinkRow tone="warning" icon="diamond-outline" title="Đặc quyền hội viên" sub={loyalty ? `${Number(loyalty.currentScore || 0).toLocaleString('vi-VN')} điểm · Hạng ${loyalty.tierName || 'Thành viên'}` : 'Xem quyền lợi & nâng hạng'} onPress={() => nav.navigate('GuestLoyalty')} />
            <LinkRow tone="success" icon="person-circle-outline" title="Hồ sơ tài khoản" sub="Thông tin cá nhân & bảo mật đăng nhập" onPress={() => nav.navigate('Profile')} last />
          </WCard>

          {/* Requests */}
          {requests.length > 0 && (
            <WCard>
              <ToolbarTitle icon="notifications" title="Tiến độ phục vụ dịch vụ phòng" />
              {paged.rows.map((req, i) => (
                <TableCard key={req.serviceRequestId ?? i} last={i === paged.rows.length - 1}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{req.serviceName}{req.quantity > 1 ? <AppText style={s.sub}> (x{req.quantity})</AppText> : null}</AppText>
                      {!!req.note && <AppText style={s.sub}>"{req.note}"</AppText>}
                    </View>
                    <ServiceStatusBadge status={req.status} />
                  </View>
                  <View style={{ marginTop: 8, flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <View>
                      <AppText style={s.sub}>{req.roomNumber ? `Phòng ${req.roomNumber}` : req.bookingCode || '—'}</AppText>
                      <AppText style={s.sub}>{req.requestedAt ? `${new Date(req.requestedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ${new Date(req.requestedAt).toLocaleDateString('vi-VN')}` : '—'}</AppText>
                    </View>
                    {req.isLoyaltyBenefit ? <AppText style={{ color: COLORS.success, fontFamily: FONTS.family.bodySemiBold }}>Miễn phí</AppText> : <AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>{formatVND(req.feeAmount)}</AppText>}
                  </View>
                </TableCard>
              ))}
              <Pager {...paged} />
            </WCard>
          )}

          {/* Concierge note */}
          <WCard>
            <CardBody style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
              <StatIcon icon="headset-outline" tone="warning" />
              <View style={{ flex: 1, minWidth: 0, flexBasis: '70%' }}>
                <AppText style={{ fontSize: 15, fontFamily: FONTS.family.bodyBold, marginBottom: 2 }}>Dịch vụ Lễ tân & Chăm sóc khách hàng 24/7</AppText>
                <AppText style={s.noteP}>
                  {activeRequests.length ? `Bạn đang có ${activeRequests.length} yêu cầu phục vụ đang được xử lý. Bấm để xem chi tiết.` : 'Đội ngũ phục vụ Azure Bay luôn sẵn sàng đáp ứng mọi nhu cầu của bạn trong suốt kỳ nghỉ.'}
                </AppText>
              </View>
              <View style={{ width: '100%' }}>
                <WButton size="sm" variant="outline" icon="cafe-outline" title="Gọi dịch vụ" onPress={goServices} />
              </View>
            </CardBody>
          </WCard>
        </StackGap>
      )}
    </PortalPage>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={{ width: '47%', flexGrow: 1 }}>
      <AppText style={s.factLabel}>{label.toUpperCase()}</AppText>
      <AppText style={s.factValue}>{value}</AppText>
      <AppText style={s.sub}>{sub}</AppText>
    </View>
  );
}
function SumRow({ label, value, success, last }: { label: string; value: string; success?: boolean; last?: boolean }) {
  return (
    <View style={[s.sumRow, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
      <AppText style={{ color: success ? COLORS.success : COLORS.textLight, fontSize: FONTS.sizes.sm, flexShrink: 1 }}>{label}</AppText>
      <AppText style={{ color: success ? COLORS.success : COLORS.text, fontSize: FONTS.sizes.sm, fontFamily: FONTS.family.bodyBold }}>{value}</AppText>
    </View>
  );
}
function LinkRow({ tone, icon, title, sub, onPress, last }: { tone: 'primary' | 'info' | 'success' | 'warning'; icon: any; title: string; sub: string; onPress: () => void; last?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.6} style={[s.linkRow, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
      <StatIcon icon={icon} tone={tone} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText style={{ fontSize: 14, fontFamily: FONTS.family.bodySemiBold }}>{title}</AppText>
        <AppText style={{ color: COLORS.textMuted, fontSize: 12 }}>{sub}</AppText>
      </View>
      <Ionicons name="chevron-forward" size={14} color={COLORS.textMuted} />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  photoWrap: { height: 220, borderRadius: RADIUS.md, overflow: 'hidden', backgroundColor: COLORS.primarySubtle },
  tag: { position: 'absolute', top: 12, left: 12, paddingVertical: 4, paddingHorizontal: 10, borderRadius: RADIUS.sm, backgroundColor: 'rgba(23,71,81,0.85)' },
  tagText: { color: '#fff', fontSize: 11, fontFamily: FONTS.family.bodySemiBold, letterSpacing: 0.55 },
  stayName: { fontFamily: FONTS.family.heading, fontSize: 25.6, color: COLORS.primaryDark, marginBottom: 6 },
  sub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: COLORS.primarySubtle, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  factLabel: { fontSize: 11, color: COLORS.textLight, letterSpacing: 0.44 },
  factValue: { marginTop: 3, fontSize: 14, fontFamily: FONTS.family.bodySemiBold, color: COLORS.text },
  balance: { gap: 8, marginBottom: 14, paddingVertical: 16, paddingHorizontal: 18, backgroundColor: COLORS.primarySubtle, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  balanceLabel: { fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: COLORS.primaryDark },
  hint: { fontSize: 12, color: COLORS.textMuted },
  balanceValue: { fontSize: 25.6, fontFamily: FONTS.family.bodyBold, color: COLORS.primary },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 20 },
  noteP: { fontSize: FONTS.sizes.sm, color: COLORS.textLight },
});
