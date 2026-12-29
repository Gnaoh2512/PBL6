// Port of web HistoryPage.jsx (portal mode, mobile view): booking history + detail/folio modal.
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, SearchField, WInput } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge, BookingBadge, ServiceStatusBadge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TabGroup, TableCard, TableCardHeader, TitleAction, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDate, formatDateTime, formatVND } from '../../services/portalApi';
import VietQrPaymentModal from '../../components/payment/VietQrPaymentModal';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const getStatus = (b: any) => b?.status || b?.bookingStatus || 'PENDING';
const STATUS_FILTER = [{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'PENDING', label: 'Chờ xác nhận' }, { value: 'CONFIRMED', label: 'Đã xác nhận' }, { value: 'CHECKED_IN', label: 'Đang lưu trú' }, { value: 'CHECKED_OUT', label: 'Đã trả phòng' }, { value: 'CANCELED', label: 'Đã hủy' }];
const depositOf = (b: any) => Number(b?.depositPaid ?? b?.depositAmount ?? b?.depositApplied ?? 0);

export default function GuestBookingsScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const authUser = useAuthStore((st) => st.user);
  const [activeTab, setActiveTab] = useState(authUser ? 'MEMBER' : 'PHONE');
  const [phoneInput, setPhoneInput] = useState(authUser?.phone || '');
  const [bookings, setBookings] = useState<any[]>([]);
  const [paidTotals, setPaidTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedCode, setSelectedCode] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [folio, setFolio] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [qrTarget, setQrTarget] = useState<{ code: string; amount: number; qrInfo?: any } | null>(null);

  const loadPaidTotals = async (list: any[]) => {
    const paid = (list || []).filter((b) => getStatus(b) === 'CHECKED_OUT' && b.bookingCode);
    if (paid.length === 0) { setPaidTotals({}); return; }
    const results = await Promise.allSettled(paid.map((b) => apiCall(`/api/public/bookings/${encodeURIComponent(b.bookingCode)}/folio`, { silentError: true })));
    const totals: Record<string, number> = {};
    results.forEach((r, i) => { if (r.status === 'fulfilled' && r.value?.success && r.value.data?.totalAmount != null) totals[paid[i].bookingCode] = r.value.data.totalAmount; });
    setPaidTotals(totals);
  };
  const loadMember = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall('/api/customer/bookings/history', { silentError: true });
      if (res?.success) { setBookings(res.data || []); loadPaidTotals(res.data || []); } else setBookings([]);
    } catch { setBookings([]); } finally { setLoading(false); }
  }, []);
  const loadPhone = async () => {
    if (!phoneInput.trim()) { addToast('Vui lòng nhập số điện thoại để tra cứu!', 'warning'); return; }
    setLoading(true);
    try {
      const res = await apiCall(`/api/public/history/lookup?phone=${encodeURIComponent(phoneInput.trim())}`);
      if (res?.success) { setBookings(res.data || []); loadPaidTotals(res.data || []); if ((res.data || []).length === 0) addToast('Không tìm thấy đơn đặt phòng nào với số điện thoại này', 'info'); }
      else setBookings([]);
    } catch (e: any) { setBookings([]); addToast(e.message || 'Lỗi tra cứu đơn đặt phòng', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (authUser && activeTab === 'MEMBER') loadMember(); }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const targetId = route.params?.targetId;
    if (!targetId || !authUser || loading) return;
    const booking = bookings.find((entry) => String(entry.bookingId ?? entry.id) === String(targetId));
    if (booking?.bookingCode) {
      setActiveTab('MEMBER');
      openDetail(booking.bookingCode);
      nav.setParams({ targetId: undefined, notificationType: undefined });
    }
  }, [route.params?.targetId, authUser, loading, bookings]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => (activeTab === 'MEMBER' ? loadMember() : loadPhone());

  const openDetail = async (code: string) => {
    setSelectedCode(code); setDetailOpen(true); setLoadingDetail(true); setDetail(null); setFolio(null);
    try {
      const endpoint = activeTab === 'MEMBER' ? `/api/customer/bookings/history/${encodeURIComponent(code)}` : `/api/public/history/lookup/${encodeURIComponent(code)}?phone=${encodeURIComponent(phoneInput.trim())}`;
      const [d, f] = await Promise.allSettled([apiCall(endpoint), apiCall(`/api/public/bookings/${encodeURIComponent(code)}/folio`, { silentError: true })]);
      setDetail(d.status === 'fulfilled' && d.value?.success ? d.value.data : null);
      if (f.status === 'fulfilled' && f.value?.success) setFolio(f.value.data);
    } catch (e: any) { setDetail(null); setFolio(null); addToast(e.message || 'Không thể tải chi tiết đơn', 'error'); }
    finally { setLoadingDetail(false); }
  };

  const filtered = bookings.filter((b) => {
    const q = query.trim().toLowerCase();
    return (statusFilter === 'ALL' || getStatus(b) === statusFilter) && (!q || `${b.bookingCode || ''} ${b.roomNumber || ''} ${b.roomTypeName || ''} ${b.customerName || b.fullName || ''}`.toLowerCase().includes(q));
  });
  const hasFilter = statusFilter !== 'ALL' || query.trim() !== '';
  const pager = usePaged(filtered, 5);
  const svcPager = usePaged(detail?.servicesUsed || [], 5);
  const goServices = (code: string) => { setDetailOpen(false); nav.navigate('Services', { bookingCode: code }); };
  const bill = folio || detail;
  const totalDiscount = Number(bill?.discountAmount ?? 0);
  const deposit = Number(bill?.depositPaid ?? bill?.depositAmount ?? bill?.depositApplied ?? 0);

  return (
    <PortalPage onRefresh={refresh} refreshing={loading && bookings.length > 0}>
      <PageTitle title="Lịch Sử Đặt Phòng" subtitle="Kiểm tra trạng thái phòng nghỉ, theo dõi lịch trình nhận/trả phòng và xem hóa đơn chi tiết.">
        <TitleAction icon="calendar-outline" title="Đặt thêm phòng" onPress={() => nav.navigate('Rooms')} />
        <TitleAction variant="outline" icon="refresh" title="Làm mới" onPress={refresh} disabled={loading || (activeTab === 'PHONE' && !phoneInput.trim())} />
      </PageTitle>

      {activeTab === 'PHONE' && (
        <WCard style={{ marginBottom: 24 }}>
          <View style={{ padding: 16, gap: 12 }}>
            {authUser && <TabGroup value={activeTab} onChange={setActiveTab} tabs={[{ value: 'MEMBER', label: `Đơn của tôi`, icon: 'person-outline' }, { value: 'PHONE', label: 'Tra cứu theo SĐT', icon: 'call-outline' }]} />}
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ flex: 1 }}><SearchField label="Số điện thoại tra cứu" placeholder="Nhập số điện thoại đã dùng khi đặt phòng..." value={phoneInput} onChangeText={setPhoneInput} /></View>
            </View>
            <WButton icon="search" title={loading ? 'Đang tra cứu...' : 'Tìm đơn'} onPress={loadPhone} disabled={loading} />
          </View>
        </WCard>
      )}
      {authUser && activeTab === 'MEMBER' && <TabGroup value={activeTab} onChange={setActiveTab} tabs={[{ value: 'MEMBER', label: 'Đơn của tôi', icon: 'person-outline' }, { value: 'PHONE', label: 'Tra cứu theo SĐT', icon: 'call-outline' }]} />}

      <WCard>
        <TableCardHeader icon="list-outline" title="Danh sách đơn đặt phòng">
          <SearchField label="Lọc danh sách đơn" placeholder="Lọc theo mã đơn, số phòng, hạng phòng..." value={query} onChangeText={setQuery} />
          <SelectField ariaLabel="Lọc trạng thái đơn" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER} />
        </TableCardHeader>
        {loading ? <LoadingCard /> : filtered.length === 0 ? (
          <EmptyState icon="file-tray-outline" action={!hasFilter ? <WButton icon="search" title="Tìm phòng nghỉ" onPress={() => nav.navigate('Rooms')} style={{ marginTop: 14 }} /> : undefined}>
            {hasFilter ? 'Không tìm thấy đơn đặt phòng nào khớp với bộ lọc.' : activeTab === 'PHONE' ? 'Nhập số điện thoại và bấm "Tìm đơn" để xem các đơn đặt phòng.' : 'Bạn chưa có đơn đặt phòng nào. Hãy khám phá và đặt phòng nghỉ dưỡng tại Azure Bay ngay hôm nay!'}
          </EmptyState>
        ) : (
          <>
            <RowList>
              {pager.rows.map((b) => {
                const status = getStatus(b);
                return (
                  <RowCard key={b.bookingCode || b.bookingId} onPress={() => openDetail(b.bookingCode)}
                    header={<AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.primary }}>{b.bookingCode}</AppText>}
                    lines={[
                      { label: 'Phòng nghỉ', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13, textAlign: 'right' }}>{b.roomNumber ? `Phòng ${b.roomNumber}` : 'Đang bố trí'}</AppText><AppText style={[s.sub, { textAlign: 'right' }]}>{b.roomTypeName || 'Hạng tiêu chuẩn'}</AppText></View> },
                      { label: 'Thời gian lưu trú', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, textAlign: 'right' }}>{formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)}</AppText><AppText style={s.sub}>{b.nights ? `${b.nights} đêm` : ''} {b.guestCount ? `· ${b.guestCount} khách` : ''}</AppText></View> },
                      { label: 'Tổng chi phí', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14 }}>{formatVND(paidTotals[b.bookingCode] ?? b.totalAmount)}</AppText>{status === 'CHECKED_OUT' && <AppText style={s.sub}>Tổng hóa đơn đã thanh toán</AppText>}{depositOf(b) > 0 && <AppText style={[s.sub, { color: COLORS.success }]}>Đã cọc: {formatVND(depositOf(b))}</AppText>}</View> },
                      { label: 'Trạng thái', value: <BookingBadge status={status} /> },
                    ]}
                    actions={status === 'PENDING_DEPOSIT' ? (
                      <>
                        <RowAction icon="qr-code-outline" title="Thanh toán cọc" onPress={() => setQrTarget({ code: b.bookingCode, amount: Number(b.depositRequired ?? b.depositAmount ?? 0), qrInfo: b.qrCode || b.qrInfo })} />
                        <RowAction variant="outline" icon="eye-outline" title="Chi tiết" onPress={() => openDetail(b.bookingCode)} />
                      </>
                    ) : (
                      <RowAction variant="outline" icon="eye-outline" title="Chi tiết" onPress={() => openDetail(b.bookingCode)} />
                    )} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal isOpen={detailOpen} onClose={() => setDetailOpen(false)} icon="receipt-outline" title={`Chi Tiết Đơn Đặt Phòng #${selectedCode}`}
        subtitle={detail ? `${detail.roomNumber ? `Phòng ${detail.roomNumber}` : 'Đang xếp phòng'} · ${formatDate(detail.checkInDate)} → ${formatDate(detail.checkOutDate)}` : undefined}
        headerExtra={detail ? <BookingBadge status={getStatus(detail)} /> : undefined}
        footer={<>
          <FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setDetailOpen(false)} /></FooterBtn>
          {detail && getStatus(detail) === 'PENDING_DEPOSIT' && (
            <FooterBtn><WButton size="sm" icon="qr-code-outline" title="Thanh toán cọc" onPress={() => { setDetailOpen(false); setQrTarget({ code: selectedCode, amount: Number(detail.qrCode?.amount ?? detail.depositRequired ?? 0), qrInfo: detail.qrCode || detail.qrInfo }); }} /></FooterBtn>
          )}
          {detail && getStatus(detail) === 'CHECKED_IN' && <FooterBtn><WButton size="sm" icon="receipt-outline" title="Mở hóa đơn & dịch vụ" onPress={() => goServices(selectedCode)} /></FooterBtn>}
        </>}>
        {loadingDetail ? <ActivityIndicator color={COLORS.primary} style={{ margin: 30 }} /> : !detail ? <EmptyState icon="alert-circle-outline">Không thể tải chi tiết đơn này.</EmptyState> : (
          <View>
            <AppText style={[s.sub, { marginBottom: 16 }]}>Tạo lúc: {formatDateTime(detail.createdAt)}</AppText>
            <View style={s.infoBox}>
              <Info label="Khách hàng" value={detail.customerName || detail.fullName} />
              <Info label="Số điện thoại" value={detail.customerPhone || detail.phone || '—'} />
              <Info label="Phòng nghỉ" value={`${detail.roomNumber ? `Phòng ${detail.roomNumber}` : 'Đang xếp phòng'} (${detail.roomTypeName || 'Tiêu chuẩn'})`} />
              <Info label="Thời gian lưu trú" value={`${formatDate(detail.checkInDate)} → ${formatDate(detail.checkOutDate)}`} />
            </View>

            <View style={{ borderTopWidth: 1, borderTopColor: COLORS.borderLight, paddingTop: 14, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}><Ionicons name="sparkles" size={14} color={COLORS.primaryDark} /><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.primaryDark }}>Dịch vụ đã đăng ký & sử dụng</AppText></View>
              {detail.servicesUsed && detail.servicesUsed.length > 0 ? (
                <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm }}>
                  {svcPager.rows.map((u: any, idx: number) => {
                    const canceled = u.status === 'CANCELED' || u.status === 'CANCELLED';
                    return (
                      <TableCard key={u.usageId ?? `b-${u.serviceRequestId ?? idx}`} last={idx === svcPager.rows.length - 1}>
                        <View style={s.between}>
                          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                            <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{u.serviceName}</AppText>
                            {u.loyaltyBenefit && <Badge tone="primary">Đặc quyền</Badge>}
                          </View>
                          <ServiceStatusBadge status={u.status} />
                        </View>
                        <AppText style={s.sub}>{u.categoryName ? `${u.categoryName} · ` : ''}{formatDateTime(u.usedAt || u.orderTime)}</AppText>
                        <View style={[s.between, { marginTop: 6 }]}>
                          <AppText style={s.sub}>SL: {u.quantity}</AppText>
                          {canceled ? <AppText style={{ textDecorationLine: 'line-through', color: COLORS.textMuted }}>{u.loyaltyBenefit ? 'Miễn phí' : formatVND(u.totalAmount || u.totalPrice)}</AppText>
                            : u.loyaltyBenefit ? <AppText style={{ color: COLORS.success, fontFamily: FONTS.family.bodySemiBold }}>Miễn phí</AppText>
                              : <AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>{formatVND(u.totalAmount || u.totalPrice)}</AppText>}
                        </View>
                      </TableCard>
                    );
                  })}
                  <Pager {...svcPager} />
                </View>
              ) : (
                <View style={s.emptyDash}>
                  <AppText style={{ color: COLORS.textLight, fontSize: 13, textAlign: 'center' }}>Chưa có dịch vụ nào được đăng ký trong lần đặt phòng này.</AppText>
                  {getStatus(detail) === 'CHECKED_IN' && <View style={{ marginTop: 10 }}><WButton size="sm" variant="outline" fullWidth={false} icon="add-circle-outline" title="Gọi dịch vụ lên phòng ngay" onPress={() => goServices(selectedCode)} /></View>}
                </View>
              )}
            </View>

            <View style={{ borderTopWidth: 1, borderTopColor: COLORS.borderLight, paddingTop: 14 }}>
              <BillLine label="Tiền phòng" value={formatVND(bill?.roomCharge ?? detail.roomCharge ?? detail.totalAmount ?? 0)} />
              {Number(bill?.serviceCharge ?? detail.serviceCharge ?? 0) > 0 && <BillLine label="Dịch vụ phát sinh" value={formatVND(bill?.serviceCharge ?? detail.serviceCharge)} />}
              {Number(bill?.taxAmount ?? 0) > 0 && <BillLine label="Thuế giá trị gia tăng" value={formatVND(bill.taxAmount)} />}
              {totalDiscount > 0 && <BillLine success label="Giảm giá (hội viên / voucher)" value={`- ${formatVND(totalDiscount)}`} />}
              {deposit > 0 && <BillLine success label="Tiền cọc đã thanh toán" value={`- ${formatVND(deposit)}`} />}
              <View style={{ height: 1, backgroundColor: COLORS.border, marginVertical: 10 }} />
              <View style={s.between}><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 16 }}>Tổng chi phí</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 16, color: COLORS.primary }}>{formatVND(bill?.totalAmount ?? detail.totalAmount ?? 0)}</AppText></View>
            </View>
          </View>
        )}
      </WModal>

      <VietQrPaymentModal
        isOpen={!!qrTarget}
        bookingCode={qrTarget?.code || ''}
        amount={qrTarget?.amount || 0}
        type="DEPOSIT"
        qrInfo={qrTarget?.qrInfo}
        onClose={() => setQrTarget(null)}
        onSuccess={() => {
          setQrTarget(null);
          refresh();
        }}
      />
    </PortalPage>
  );
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <View style={{ width: '47%', flexGrow: 1 }}><AppText style={s.sub}>{label}</AppText><AppText style={{ fontFamily: FONTS.family.bodySemiBold, fontSize: 14 }}>{value}</AppText></View>
);
const BillLine = ({ label, value, success }: { label: string; value: string; success?: boolean }) => (
  <View style={[s.between, { marginBottom: 8 }]}><AppText style={{ color: success ? COLORS.success : COLORS.textLight, flexShrink: 1 }}>{label}</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, color: success ? COLORS.success : COLORS.text }}>{value}</AppText></View>
);
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  line: { marginTop: 8, fontSize: FONTS.sizes.sm, color: COLORS.text, fontFamily: FONTS.family.bodySemiBold },
  sub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  infoBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 16, marginBottom: 16, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  emptyDash: { padding: 16, alignItems: 'center', backgroundColor: COLORS.background, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.border, borderRadius: RADIUS.md },
});
