// Port of web StaffBookingsPage.jsx (mobile view).
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import DateField, { addDaysISO, todayISO } from '../../components/ui/DateField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, usePaged } from '../../components/ui/PortalUI';
import StaffCheckoutModal from '../../components/billing/StaffCheckoutModal';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDate, formatDateTime, formatVND } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning' }, CONFIRMED: { label: 'Đã xác nhận', tone: 'success' }, CHECKED_IN: { label: 'Đang lưu trú', tone: 'info' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted' }, CANCELED: { label: 'Đã hủy', tone: 'error' }, EXPIRED: { label: 'Hết hạn', tone: 'muted' }, NO_SHOW: { label: 'Không đến (No-show)', tone: 'error' },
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

  // Quyết toán & Check-out
  const [checkoutCode, setCheckoutCode] = useState('');

  // Gia hạn lưu trú
  const [extendModal, setExtendModal] = useState<any>(null);
  const [extendDate, setExtendDate] = useState('');
  const [extendNote, setExtendNote] = useState('');
  const [extendWorking, setExtendWorking] = useState(false);

  // Đổi phòng giữa kỳ
  const [transferModal, setTransferModal] = useState<any>(null);
  const [availableRooms, setAvailableRooms] = useState<any[]>([]);
  const [transferTargetRoomId, setTransferTargetRoomId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferWorking, setTransferWorking] = useState(false);

  // Đối soát SePay sai nội dung
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [unmatchedList, setUnmatchedList] = useState<any[]>([]);
  const [loadingUnmatched, setLoadingUnmatched] = useState(false);
  const [reconcileCodes, setReconcileCodes] = useState<Record<number, string>>({});
  const [reconcilingId, setReconcilingId] = useState<number | null>(null);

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

  const openExtendModal = (b: any) => {
    setExtendModal(b);
    setExtendDate(b?.checkOutDate ? addDaysISO(String(b.checkOutDate).slice(0, 10), 1) : addDaysISO(todayISO(), 1));
    setExtendNote('');
  };

  const handleExtendStay = async () => {
    if (!extendModal || !extendDate) { addToast('Vui lòng chọn ngày trả phòng mới.', 'warning'); return; }
    setExtendWorking(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(extendModal.bookingCode)}/extend`, {
        method: 'POST',
        body: { newCheckOutDate: extendDate, note: extendNote.trim() || undefined },
      });
      if (res?.success) {
        addToast(`Đã gia hạn đơn ${extendModal.bookingCode} đến ${formatDate(extendDate)}.`, 'success');
        setExtendModal(null);
        await loadBookings();
      }
    } catch (e: any) { addToast(e.message || 'Không thể gia hạn lưu trú.', 'error'); }
    finally { setExtendWorking(false); }
  };

  const openTransferModal = async (b: any) => {
    setTransferModal(b);
    setTransferTargetRoomId('');
    setTransferReason('');
    try {
      const res = await apiCall('/api/admin/rooms?status=AVAILABLE', { silentError: true });
      const list = Array.isArray(res?.data) ? res.data : [];
      setAvailableRooms(list.filter((r: any) => String(r.roomNumber) !== String(b.roomNumber)));
    } catch { setAvailableRooms([]); }
  };

  const handleTransferRoom = async () => {
    if (!transferModal || !transferTargetRoomId) { addToast('Vui lòng chọn phòng đích để chuyển.', 'warning'); return; }
    setTransferWorking(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(transferModal.bookingCode)}/transfer-room`, {
        method: 'POST',
        body: { targetRoomId: Number(transferTargetRoomId), reason: transferReason.trim() || undefined },
      });
      if (res?.success) {
        addToast(`Đã đổi phòng thành công cho đơn ${transferModal.bookingCode}.`, 'success');
        setTransferModal(null);
        await loadBookings();
      }
    } catch (e: any) { addToast(e.message || 'Không thể đổi phòng.', 'error'); }
    finally { setTransferWorking(false); }
  };

  const openReconcileModal = async () => {
    setReconcileOpen(true);
    setLoadingUnmatched(true);
    try {
      const res = await apiCall('/api/staff/billing/unmatched-payments', { silentError: true });
      setUnmatchedList(Array.isArray(res?.data) ? res.data : []);
    } catch { setUnmatchedList([]); }
    finally { setLoadingUnmatched(false); }
  };

  const handleReconcile = async (auditLogId: number) => {
    const code = (reconcileCodes[auditLogId] || '').trim().toUpperCase();
    if (!code) { addToast('Vui lòng nhập mã đơn đặt phòng (VD: BK-...) để đối soát.', 'warning'); return; }
    setReconcilingId(auditLogId);
    try {
      const res = await apiCall(`/api/staff/billing/unmatched-payments/${auditLogId}/reconcile`, {
        method: 'POST',
        body: { bookingCode: code, note: 'Đối soát thủ công từ Mobile' },
      });
      if (res?.success) {
        addToast(`Đã đối soát giao dịch vào đơn ${code}.`, 'success');
        await openReconcileModal();
        await loadBookings();
      }
    } catch (e: any) { addToast(e.message || 'Không thể đối soát giao dịch.', 'error'); }
    finally { setReconcilingId(null); }
  };

  const pager = usePaged(bookings, 5);

  return (
    <PortalPage onRefresh={loadBookings}>
      <PageTitle title="Đặt phòng" subtitle="Tìm kiếm, xác nhận cọc, check-in, gia hạn, đổi phòng, quyết toán và đối soát SePay." divider={false}>
        <TitleAction icon="add" title="Khách vãng lai" onPress={() => nav.navigate('StaffWalkin')} />
        <TitleAction variant="outline" icon="swap-horizontal-outline" title="Đối soát SePay" onPress={openReconcileModal} />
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
                      {b.status === 'CHECKED_IN' && <RowAction icon="receipt-outline" title="Quyết toán" onPress={() => setCheckoutCode(b.bookingCode)} />}
                      {b.status === 'CHECKED_IN' && <RowAction variant="outline" icon="swap-horizontal-outline" title="Đổi phòng" onPress={() => openTransferModal(b)} />}
                      {(b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') && <RowAction variant="outline" icon="calendar-outline" title="Gia hạn" onPress={() => openExtendModal(b)} />}
                      {b.status === 'CONFIRMED' && <RowAction variant="outline" disabled={busy} title="Hủy & hoàn cọc" onPress={() => { setRefundModal(b); setRefundNote(''); }} />}
                      {!['CANCELED', 'CHECKED_OUT', 'EXPIRED', 'CHECKED_IN', 'NO_SHOW'].includes(b.status) && <RowAction variant="outline" disabled={busy} title={working === `${b.bookingCode}-cancel` ? 'Đang hủy…' : 'Hủy đơn'} onPress={() => updateBooking(b, 'cancel')} />}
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

      <StaffCheckoutModal
        isOpen={!!checkoutCode}
        bookingCode={checkoutCode}
        onClose={() => setCheckoutCode('')}
        onSettled={loadBookings}
      />

      <WModal
        isOpen={!!extendModal}
        onClose={() => setExtendModal(null)}
        title="Gia hạn lưu trú"
        icon="calendar-outline"
        subtitle={extendModal ? `Đơn #${extendModal.bookingCode} · Trả phòng hiện tại: ${formatDate(extendModal.checkOutDate)}` : undefined}
        footer={<>
          <FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setExtendModal(null)} disabled={extendWorking} /></FooterBtn>
          <FooterBtn><WButton size="sm" title={extendWorking ? 'Đang lưu…' : 'Xác nhận gia hạn'} disabled={extendWorking} onPress={handleExtendStay} /></FooterBtn>
        </>}
      >
        <View style={{ gap: 12 }}>
          <View>
            <WLabel>Ngày trả phòng mới</WLabel>
            <DateField
              value={extendDate}
              onChange={setExtendDate}
              min={extendModal?.checkOutDate ? addDaysISO(String(extendModal.checkOutDate).slice(0, 10), 1) : addDaysISO(todayISO(), 1)}
              ariaLabel="Ngày trả phòng mới"
            />
          </View>
          <WInput label="Ghi chú gia hạn" placeholder="Lý do hoặc ghi chú (tùy chọn)" value={extendNote} onChangeText={setExtendNote} />
        </View>
      </WModal>

      <WModal
        isOpen={!!transferModal}
        onClose={() => setTransferModal(null)}
        title="Đổi phòng giữa kỳ"
        icon="swap-horizontal-outline"
        subtitle={transferModal ? `Đơn #${transferModal.bookingCode} · Phòng hiện tại: ${transferModal.roomNumber || '—'}` : undefined}
        footer={<>
          <FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setTransferModal(null)} disabled={transferWorking} /></FooterBtn>
          <FooterBtn><WButton size="sm" title={transferWorking ? 'Đang chuyển…' : 'Xác nhận đổi phòng'} disabled={transferWorking || !transferTargetRoomId} onPress={handleTransferRoom} /></FooterBtn>
        </>}
      >
        <View style={{ gap: 12 }}>
          <View>
            <WLabel>Chọn phòng trống đích</WLabel>
            <SelectField
              ariaLabel="Chọn phòng đích"
              value={transferTargetRoomId}
              onChange={setTransferTargetRoomId}
              options={[
                { value: '', label: availableRooms.length ? '— Chọn phòng sẵn sàng —' : 'Không có phòng trống khả dụng' },
                ...availableRooms.map((r: any) => ({
                  value: String(r.roomId),
                  label: `Phòng ${r.roomNumber} · ${r.roomType?.typeName || ''} (${formatVND(r.roomType?.basePrice)})`,
                })),
              ]}
            />
          </View>
          <WInput label="Lý do đổi phòng" placeholder="VD: Khách muốn nâng hạng / sự cố thiết bị..." value={transferReason} onChangeText={setTransferReason} />
        </View>
      </WModal>

      <WModal
        isOpen={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="Đối soát giao dịch SePay sai nội dung"
        icon="swap-horizontal-outline"
        subtitle="Gán các giao dịch chuyển khoản không khớp mã đơn vào đúng đơn đặt phòng"
        footer={<FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setReconcileOpen(false)} /></FooterBtn>}
      >
        {loadingUnmatched ? (
          <View style={{ paddingVertical: 28, alignItems: 'center' }}><ActivityIndicator color={COLORS.primary} /></View>
        ) : unmatchedList.length === 0 ? (
          <EmptyState icon="checkmark-circle-outline">Không có giao dịch SePay sai nội dung nào cần đối soát.</EmptyState>
        ) : (
          <View style={{ gap: 12 }}>
            {unmatchedList.map((item: any) => {
              const isOpenItem = item.status === 'OPEN';
              return (
                <View key={item.auditLogId} style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, padding: 12, gap: 6, backgroundColor: COLORS.background }}>
                  <View style={s.between}>
                    <AppText style={s.strong}>{formatVND(item.amount)}</AppText>
                    <Badge tone={isOpenItem ? 'warning' : 'success'}>{isOpenItem ? 'Chờ đối soát' : `Đã gán ${item.reconciledBookingCode || ''}`}</Badge>
                  </View>
                  <AppText style={s.hint}>Mã GD: {item.referenceCode} · {formatDateTime(item.loggedAt)}</AppText>
                  <AppText style={{ fontSize: 12, color: COLORS.text }}>Nội dung CK: {item.content}</AppText>
                  {isOpenItem && (
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 4 }}>
                      <View style={{ flex: 1 }}>
                        <WInput
                          label="Mã đơn cần gán"
                          placeholder="VD: BK-20261229-XXXX"
                          value={reconcileCodes[item.auditLogId] || ''}
                          onChangeText={(txt) => setReconcileCodes((prev) => ({ ...prev, [item.auditLogId]: txt }))}
                        />
                      </View>
                      <WButton
                        size="sm"
                        title={reconcilingId === item.auditLogId ? 'Đang gán…' : 'Gán đơn'}
                        disabled={reconcilingId === item.auditLogId}
                        onPress={() => handleReconcile(item.auditLogId)}
                      />
                    </View>
                  )}
                </View>
              );
            })}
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
