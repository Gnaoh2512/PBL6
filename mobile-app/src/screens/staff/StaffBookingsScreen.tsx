// Port of web StaffBookingsPage.jsx (mobile view).
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDate, formatVND } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning' }, CONFIRMED: { label: 'Đã xác nhận', tone: 'success' }, CHECKED_IN: { label: 'Đang lưu trú', tone: 'info' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted' }, CANCELED: { label: 'Đã hủy', tone: 'error' }, EXPIRED: { label: 'Hết hạn', tone: 'muted' },
};
const STATUS_OPTIONS = [{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(STATUS_META).map(([value, m]) => ({ value, label: m.label }))];

export default function StaffBookingsScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const [bookings, setBookings] = useState<any[]>([]);
  const [keyword, setKeyword] = useState<string>(route.params?.keyword || '');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [refundModal, setRefundModal] = useState<any>(null);
  const [refundNote, setRefundNote] = useState('');
  const [refundWorking, setRefundWorking] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const q: string[] = [];
      if (keyword.trim()) q.push(`keyword=${encodeURIComponent(keyword.trim())}`);
      if (status) q.push(`status=${encodeURIComponent(status)}`);
      const res = await apiCall(`/api/staff/bookings${q.length ? `?${q.join('&')}` : ''}`, { silentError: true });
      setBookings(res?.success ? res.data || [] : []);
    } catch (e: any) {
      setBookings([]);
      addToast(e.message || 'Không thể tải danh sách đặt phòng.', 'error');
    } finally { setLoading(false); }
  }, [keyword, status]);
  useEffect(() => { loadBookings(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (route.params?.keyword != null) setKeyword(String(route.params.keyword)); }, [route.params?.keyword]);
  useEffect(() => { const t = setTimeout(() => loadBookings(), 350); return () => clearTimeout(t); }, [keyword]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateBooking = async (booking: any, action: string) => {
    setWorking(`${booking.bookingCode}-${action}`);
    try {
      const body = action === 'cancel' ? { reason: 'Hủy theo thao tác của nhân viên.' } : undefined;
      const res = await apiCall(
        action === 'check-in' ? `/api/staff/billing/bookings/${encodeURIComponent(booking.bookingCode)}/check-in` : `/api/staff/bookings/${encodeURIComponent(booking.bookingCode)}/${action}`,
        { method: 'POST', body },
      );
      if (res?.success) {
        const messages: Record<string, string> = { 'confirm-deposit': 'Đã xác nhận tiền cọc.', cancel: 'Đã hủy đặt phòng.', 'check-in': 'Check-in thành công! Phòng chuyển sang OCCUPIED.' };
        addToast(messages[action] || 'Cập nhật thành công.', 'success');
        await loadBookings();
      }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật đặt phòng.', 'error'); }
    finally { setWorking(''); }
  };

  const handleCancelWithRefund = async () => {
    if (!refundModal) return;
    setRefundWorking(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(refundModal.bookingCode)}/cancel-with-refund`, { method: 'POST', body: { reason: refundNote || 'Hủy và hoàn tiền cọc.' } });
      if (res?.success) {
        addToast('Đã hủy đặt phòng và tính hoàn cọc theo chính sách.', 'success');
        setRefundModal(null); setRefundNote('');
        await loadBookings();
      }
    } catch (e: any) { addToast(e.message || 'Không thể hủy và hoàn tiền.', 'error'); }
    finally { setRefundWorking(false); }
  };

  const pager = usePaged(bookings, 5);

  return (
    <PortalPage onRefresh={loadBookings}>
      <PageTitle title="Đặt phòng" subtitle="Tìm kiếm, xác nhận cọc, check-in và xử lý các đặt phòng theo trạng thái." divider={false}>
        <TitleAction icon="add" title="Khách vãng lai" onPress={() => nav.navigate('StaffWalkin')} style={{ flexBasis: '100%' }} />
      </PageTitle>

      <WCard>
        <TableCardHeader onRefresh={loadBookings} loading={loading}>
          <SearchField label="Tìm khách hoặc mã đặt phòng" placeholder="Tên khách, số điện thoại, mã đặt phòng" value={keyword} onChangeText={setKeyword} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        </TableCardHeader>

        {loading ? <LoadingCard /> : bookings.length === 0 ? <EmptyState icon="calendar-outline">Không tìm thấy đặt phòng phù hợp.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((b) => {
                const meta = STATUS_META[b.status] || { label: b.status, tone: 'muted' as Tone };
                const busy = !!working;
                return (
                  <RowCard key={b.bookingCode}
                    header={<View><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{b.bookingCode}</AppText>{!!b.source && <AppText style={s.hint}>{b.source}</AppText>}</View>}
                    lines={[
                      { label: 'Khách', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, textAlign: 'right' }}>{b.customerName}</AppText>{!!b.customerPhone && <AppText style={s.hint}>{b.customerPhone}</AppText>}</View> },
                      { label: 'Phòng', value: `${b.roomType?.typeName || b.roomNumber || '—'}${b.roomNumber ? ` · ${b.roomNumber}` : ''}` },
                      { label: 'Lưu trú', value: `${formatDate(b.checkInDate)} – ${formatDate(b.checkOutDate)}` },
                      { label: 'Thanh toán', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold }}>{formatVND(b.totalAmount || b.totalRoomCharge)}</AppText>{b.depositPaid > 0 && <AppText style={s.hint}>Cọc: {formatVND(b.depositPaid)}</AppText>}</View> },
                      { label: 'Trạng thái', value: <Badge tone={meta.tone}>{meta.label}</Badge> },
                    ]}
                    actions={<>
                      {b.status === 'PENDING_DEPOSIT' && <RowAction disabled={busy} title={working === `${b.bookingCode}-confirm-deposit` ? 'Đang xử lý…' : 'Xác nhận cọc'} onPress={() => updateBooking(b, 'confirm-deposit')} />}
                      {b.status === 'CONFIRMED' && <RowAction disabled={busy} title={working === `${b.bookingCode}-check-in` ? 'Đang xử lý…' : 'Check-in'} onPress={() => updateBooking(b, 'check-in')} />}
                      {b.status === 'CHECKED_IN' && <RowAction variant="outline" icon="receipt-outline" title="Quyết toán" onPress={() => nav.navigate('StaffRooms')} />}
                      {b.status === 'CONFIRMED' && <RowAction variant="outline" disabled={busy} title="Hủy & hoàn cọc" onPress={() => { setRefundModal(b); setRefundNote(''); }} />}
                      {!['CANCELED', 'CHECKED_OUT', 'EXPIRED', 'CHECKED_IN'].includes(b.status) && <RowAction variant="outline" disabled={busy} title={working === `${b.bookingCode}-cancel` ? 'Đang hủy…' : 'Hủy đơn'} onPress={() => updateBooking(b, 'cancel')} />}
                    </>} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal
        isOpen={!!refundModal} onClose={() => setRefundModal(null)} title="Hủy đặt phòng & Hoàn cọc" icon="warning-outline" accent={COLORS.warning}
        subtitle={refundModal ? `Đơn đặt phòng #${refundModal.bookingCode}` : undefined}
        footer={<>
          <FooterBtn><WButton size="sm" variant="outline" title="Quay lại" onPress={() => setRefundModal(null)} /></FooterBtn>
          <FooterBtn><WButton size="sm" title={refundWorking ? 'Đang xử lý…' : 'Xác nhận hủy & hoàn cọc'} disabled={refundWorking} onPress={handleCancelWithRefund} /></FooterBtn>
        </>}
      >
        {refundModal && (
          <View>
            <AppText style={{ marginBottom: 12 }}>
              Bạn đang hủy đặt phòng <AppText style={s.strong}>{refundModal.bookingCode}</AppText> của khách <AppText style={s.strong}>{refundModal.customerName}</AppText>.
            </AppText>
            <View style={s.warnBox}><AppText style={{ color: COLORS.warning, fontSize: 13, flex: 1 }}>Hệ thống sẽ tự động tính số tiền hoàn cọc theo chính sách hủy phòng.</AppText></View>
            <WInput label="Ghi chú lý do hủy" multiline numberOfLines={3} placeholder="Nhập lý do hủy (tùy chọn)" value={refundNote} onChangeText={setRefundNote} style={{ minHeight: 84 }} />
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  line: { marginTop: 8, fontSize: FONTS.sizes.sm, color: COLORS.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  strong: { fontFamily: FONTS.family.bodyBold },
  warnBox: { padding: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.warningBackground, marginBottom: 16, flexDirection: 'row', gap: 8 },
});
