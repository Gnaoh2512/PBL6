// Port of web AdminRoomsPage.jsx (mobile view): room catalog with create / edit / assign cleaning.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatVND, getRoomBasePrice, getRoomTypeId, getRoomTypeName } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'success' | 'error' | 'warning' | 'muted' | 'info';
const STATUS_META: Record<string, { label: string; tone: Tone }> = { AVAILABLE: { label: 'Trống', tone: 'success' }, OCCUPIED: { label: 'Đang ở', tone: 'error' }, CLEANING: { label: 'Đang dọn', tone: 'warning' }, MAINTENANCE: { label: 'Bảo trì', tone: 'muted' } };
const BOOKING_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning' }, CONFIRMED: { label: 'Đã xác nhận', tone: 'info' }, CHECKED_IN: { label: 'Đang lưu trú', tone: 'success' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted' }, CANCELED: { label: 'Đã hủy', tone: 'error' }, EXPIRED: { label: 'Hết hạn', tone: 'muted' },
};
const STATUS_FILTER = [{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'AVAILABLE', label: 'Trống' }, { value: 'OCCUPIED', label: 'Đang ở' }, { value: 'CLEANING', label: 'Đang dọn' }, { value: 'MAINTENANCE', label: 'Bảo trì' }];
const STATUS_FORM = [{ value: 'AVAILABLE', label: 'Trống' }, { value: 'CLEANING', label: 'Đang dọn' }, { value: 'MAINTENANCE', label: 'Bảo trì' }];
const PRIORITY_OPTIONS = [{ value: 'LOW', label: 'Thấp' }, { value: 'MEDIUM', label: 'Trung bình' }, { value: 'HIGH', label: 'Cao' }, { value: 'URGENT', label: 'Khẩn cấp' }];

export default function AdminRoomsScreen() {
  const user = useAuthStore((st) => st.user);
  const canEditRoom = hasRole(user?.role, ['ADMIN', 'MANAGER']);
  const [rooms, setRooms] = useState<any[]>([]);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<any>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [roomBookings, setRoomBookings] = useState<any[]>([]);
  const [loadingRB, setLoadingRB] = useState(false);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editRoomId, setEditRoomId] = useState<any>(null);
  const [form, setForm] = useState<any>({ roomNumber: '', roomTypeId: '', floor: '1', status: 'AVAILABLE', note: '' });
  const [submitting, setSubmitting] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [cleaningTarget, setCleaningTarget] = useState<any>(null);
  const [housekeepers, setHousekeepers] = useState<{ id: string; name: string }[]>([]);
  const [hkId, setHkId] = useState('');
  const [assignPriority, setAssignPriority] = useState('MEDIUM');
  const [assignNote, setAssignNote] = useState('');
  const [loadingHK, setLoadingHK] = useState(false);
  const [submittingAssign, setSubmittingAssign] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [r, t] = await Promise.all([apiCall('/api/admin/rooms', { silentError: true }), apiCall('/api/public/rooms/room-types', { silentError: true })]);
      if (r?.success) setRooms(r.data || []);
      if (t?.success) { setRoomTypes(t.data || []); if ((t.data || []).length > 0 && !form.roomTypeId) setForm((p: any) => ({ ...p, roomTypeId: String(t.data[0].roomTypeId) })); }
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => { setEditRoomId(null); setForm({ roomNumber: '', roomTypeId: String(roomTypes[0]?.roomTypeId || ''), floor: '1', status: 'AVAILABLE', note: '' }); setModalOpen(true); };
  const openEdit = (room: any) => { setEditRoomId(room.roomId); setForm({ roomNumber: room.roomNumber, roomTypeId: String(getRoomTypeId(room) || roomTypes[0]?.roomTypeId || ''), floor: String(room.floor || 1), status: room.status || 'AVAILABLE', note: room.note || '' }); setModalOpen(true); };
  const saveRoom = async () => {
    if (!String(form.roomNumber).trim() || !form.roomTypeId) { addToast('Vui lòng điền số phòng và chọn hạng phòng!', 'warning'); return; }
    setSubmitting(true);
    const payload = { roomNumber: String(form.roomNumber).trim(), roomTypeId: parseInt(form.roomTypeId, 10), floor: parseInt(form.floor, 10) || 1, status: form.status, note: form.note || null };
    try {
      const res = editRoomId ? await apiCall(`/api/admin/rooms/${editRoomId}`, { method: 'PUT', body: payload }) : await apiCall('/api/admin/rooms', { method: 'POST', body: payload });
      if (res?.success) { addToast(`${editRoomId ? 'Cập nhật' : 'Thêm'} phòng ${form.roomNumber} thành công!`, 'success'); setModalOpen(false); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi lưu thông tin phòng', 'error'); }
    finally { setSubmitting(false); }
  };
  const quickStatus = async (roomId: any, status: string) => {
    try { const res = await apiCall(`/api/admin/rooms/${roomId}/status?status=${status}`, { method: 'PATCH' }); if (res?.success) { addToast('Cập nhật trạng thái phòng thành công!', 'success'); load(); } }
    catch (e: any) { addToast(e.message || 'Lỗi đổi trạng thái', 'error'); }
  };

  const fetchHK = async () => {
    setLoadingHK(true);
    try {
      const res = await apiCall('/api/staff/available-in-shift?roleCode=ROLE_HOUSEKEEPING', { silentError: true });
      const list = (res?.success && Array.isArray(res.data) ? res.data : []).map((item: any) => {
        const id = item.accountId ?? item.id; const name = item.fullName || item.username || `Nhân viên #${id}`;
        const st = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : ''; const en = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : '';
        return { id: String(id), name: `${name}${item.shiftName ? ` — ${item.shiftName}${st && en ? ` (${st} - ${en})` : ''}` : ''}` };
      });
      setHousekeepers(list); if (list.length > 0 && !hkId) setHkId(list[0].id);
    } catch { setHousekeepers([]); }
    finally { setLoadingHK(false); }
  };
  const openAssign = (room: any) => { setCleaningTarget(room); setHkId(''); setAssignPriority('MEDIUM'); setAssignNote(''); setAssignOpen(true); fetchHK(); };
  const closeAssign = () => { setAssignOpen(false); setCleaningTarget(null); setHkId(''); setAssignPriority('MEDIUM'); setAssignNote(''); };
  const confirmAssign = async () => {
    if (!cleaningTarget || !hkId) { addToast('Vui lòng chọn nhân viên buồng phòng đang trong ca trực.', 'warning'); return; }
    setSubmittingAssign(true);
    try {
      const res = await apiCall('/api/staff/room-cleaning', { method: 'POST', body: { roomId: Number(cleaningTarget.roomId), assignedToId: Number(hkId), priority: assignPriority, note: assignNote.trim() || null } });
      if (res?.success) { addToast(`Đã phân công nhân viên dọn phòng ${cleaningTarget.roomNumber} thành công!`, 'success'); closeAssign(); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi khi phân công nhân viên buồng phòng.', 'error'); }
    finally { setSubmittingAssign(false); }
  };

  const openDetails = async (room: any) => {
    setSelectedRoom(room); setRoomBookings([]); setDetailsOpen(true); setLoadingRB(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${room.roomId}/bookings`, { silentError: true });
      if (res?.success) setRoomBookings((Array.isArray(res.data) ? res.data : []).filter((b: any) => b.status === 'CHECKED_IN'));
      else addToast(res?.message || 'Không tải được thông tin khách đang lưu trú.', 'error');
    } catch (e: any) { addToast(e.message || 'Không tải được thông tin khách đang lưu trú.', 'error'); }
    finally { setLoadingRB(false); }
  };

  const filtered = rooms.filter((r) => (typeFilter === 'ALL' || String(r.roomTypeId) === String(typeFilter)) && (statusFilter === 'ALL' || r.status === statusFilter));
  const typeFilterOptions = [{ value: 'ALL', label: 'Tất cả hạng phòng' }, ...roomTypes.map((t) => ({ value: String(t.roomTypeId), label: t.typeName }))];
  const typeFormOptions = roomTypes.map((t) => ({ value: String(t.roomTypeId), label: `${t.typeName} - ${formatVND(t.basePrice)}/đêm (${t.capacity} khách)` }));
  const hkOptions = [{ value: '', label: loadingHK ? 'Đang tải nhân viên trong ca trực…' : housekeepers.length ? 'Chọn nhân viên buồng phòng có ca trực' : 'Không có nhân viên buồng phòng trong ca trực' }, ...housekeepers.map((h) => ({ value: h.id, label: h.name }))];
  const pager = usePaged(filtered, 5);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Danh Mục Phòng & Hạng Phòng" subtitle="Quản lý danh sách phòng và trạng thái phòng.">
        <TitleAction icon="add" title="Thêm Phòng Mới" onPress={openCreate} style={{ flexBasis: '100%' }} />
      </PageTitle>
      <WCard>
        <TableCardHeader onRefresh={load} loading={loading}>
          <SelectField ariaLabel="Lọc hạng phòng" icon="layers-outline" value={typeFilter} onChange={setTypeFilter} options={typeFilterOptions} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER} />
        </TableCardHeader>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="lock-closed-outline">Không tìm thấy phòng nào.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((r) => {
                const meta = STATUS_META[r.status] || STATUS_META.MAINTENANCE;
                const acts = [
                  canEditRoom && r.status === 'AVAILABLE' ? <RowAction key="e" variant="outline" icon="create-outline" title="Sửa" onPress={() => openEdit(r)} /> : null,
                  r.status === 'CLEANING' ? <RowAction key="d" variant="outline" icon="checkmark" title="Đã dọn xong" onPress={() => quickStatus(r.roomId, 'AVAILABLE')} /> : null,
                  (r.status === 'AVAILABLE' || r.status === 'CLEANING') ? <RowAction key="a" variant="outline" icon="person-add-outline" title="Phân công dọn" onPress={() => openAssign(r)} /> : null,
                ].filter(Boolean);
                return (
                  <RowCard key={r.roomId} onPress={() => openDetails(r)} header={`Phòng ${r.roomNumber}`}
                    lines={[
                      { label: 'Hạng phòng', value: getRoomTypeName(r) },
                      { label: 'Tầng', value: `Tầng ${r.floor || 1}` },
                      { label: 'Đơn giá', value: `${formatVND(getRoomBasePrice(r))} / đêm` },
                      { label: 'Trạng thái', value: <Badge tone={meta.tone}>{meta.label}</Badge> },
                    ]}
                    actions={acts.length ? <>{acts}</> : undefined} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal isOpen={detailsOpen} onClose={() => { setDetailsOpen(false); setSelectedRoom(null); setRoomBookings([]); }} icon="people-outline" title={`Khách đang lưu trú — Phòng ${selectedRoom?.roomNumber || ''}`} subtitle={selectedRoom ? `${getRoomTypeName(selectedRoom)} · Tầng ${selectedRoom.floor || 1}` : ''}>
        {loadingRB ? <ActivityIndicator color={COLORS.primary} style={{ margin: 24 }} /> : roomBookings.length === 0 ? <EmptyState icon="calendar-outline">Hiện không có khách đang lưu trú tại phòng này.</EmptyState> : (
          <View style={{ gap: 14 }}>
            {roomBookings.map((b) => {
              const bs = BOOKING_STATUS[b.status] || { label: b.status || 'Không rõ', tone: 'muted' as Tone };
              return (
                <View key={b.bookingId} style={s.occupant}>
                  <View style={[s.between, { marginBottom: 12 }]}><View style={{ flex: 1 }}><AppText style={s.title}>{b.customerName || 'Khách chưa cập nhật tên'}</AppText><AppText style={s.hint}>{b.bookingCode}</AppText></View><Badge tone={bs.tone}>{bs.label}</Badge></View>
                  <View style={s.grid}>
                    {([['Số điện thoại', b.customerPhone], ['Email', b.customerEmail], ['CCCD / CMND', b.idNumber], ['Số khách', b.guestCount], ['Ngày nhận phòng', b.checkInDate], ['Ngày trả phòng', b.checkOutDate]] as [string, any][]).map(([l, v]) => (
                      <View key={l} style={{ width: '47%', flexGrow: 1 }}><AppText style={s.hint}>{l}</AppText><AppText style={s.strong}>{v ?? '—'}</AppText></View>
                    ))}
                  </View>
                  {!!b.note && <AppText style={[s.hint, { marginTop: 12 }]}>Ghi chú: {b.note}</AppText>}
                </View>
              );
            })}
          </View>
        )}
      </WModal>

      <WModal isOpen={modalOpen} onClose={() => setModalOpen(false)} icon={editRoomId ? 'create-outline' : 'enter-outline'} title={editRoomId ? 'Chỉnh Sửa Phòng' : 'Thêm Phòng Mới'} subtitle={editRoomId ? `Cập nhật thông tin phòng ${form.roomNumber}` : 'Tạo phòng mới trong hệ thống'}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submitting ? 'Đang lưu...' : editRoomId ? 'Lưu thông tin' : 'Thêm phòng'} disabled={submitting} onPress={saveRoom} /></FooterBtn></>}>
        <WInput label="Số phòng" required placeholder="Ví dụ: 101, 202, 305..." value={String(form.roomNumber)} onChangeText={(t) => setForm({ ...form, roomNumber: t })} />
        <View style={{ marginBottom: 16 }}><WLabel required>Hạng phòng</WLabel><SelectField ariaLabel="Hạng phòng" icon="layers-outline" value={String(form.roomTypeId)} onChange={(v) => setForm({ ...form, roomTypeId: v })} options={typeFormOptions} /></View>
        <WInput label="Tầng" keyboardType="numeric" value={String(form.floor)} onChangeText={(t) => setForm({ ...form, floor: t })} />
        <View><WLabel>Trạng thái phòng</WLabel><SelectField ariaLabel="Trạng thái phòng" icon="toggle-outline" value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={STATUS_FORM} /></View>
      </WModal>

      <WModal isOpen={assignOpen} onClose={closeAssign} icon="brush-outline" title={`Phân công dọn phòng — Phòng ${cleaningTarget?.roomNumber || ''}`} subtitle={cleaningTarget ? `Tầng ${cleaningTarget.floor || 1} · Trạng thái: ${cleaningTarget.status || 'Đang dọn'}` : undefined}
        footer={<><FooterBtn><WButton variant="outline" title="Đóng" disabled={submittingAssign} onPress={closeAssign} /></FooterBtn><FooterBtn><WButton icon="checkmark-circle-outline" title={submittingAssign ? 'Đang lưu…' : 'Xác nhận phân công'} disabled={submittingAssign || !hkId || housekeepers.length === 0} onPress={confirmAssign} /></FooterBtn></>}>
        {cleaningTarget && (
          <View style={{ gap: 16 }}>
            <View style={s.infoBox}>
              <View><AppText style={s.hint}>Số phòng</AppText><AppText style={s.strong}>Phòng {cleaningTarget.roomNumber}</AppText></View>
              <View><AppText style={s.hint}>Vị trí</AppText><AppText>Tầng {cleaningTarget.floor || 1}</AppText></View>
              <View><AppText style={s.hint}>Hạng phòng</AppText><AppText>{getRoomTypeName(cleaningTarget)}</AppText></View>
            </View>
            <View>
              <AppText style={[s.strong, { marginBottom: 6 }]}>Nhân viên buồng phòng (Đang trong ca trực) <AppText style={{ color: COLORS.error }}>*</AppText></AppText>
              {loadingHK ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 10 }}><ActivityIndicator size="small" color={COLORS.primary} /><AppText style={{ color: COLORS.textLight, fontSize: 14 }}>Đang kiểm tra lịch ca trực của nhân viên buồng phòng...</AppText></View>
                : housekeepers.length === 0 ? <View style={s.warnBox}><Ionicons name="warning" size={16} color={COLORS.warning} /><AppText style={{ flex: 1, fontSize: 13, color: '#7d5700' }}><AppText style={s.strong}>Không có nhân viên trong ca trực:</AppText> Hiện tại không có nhân viên buồng phòng nào có lịch trực hoạt động theo ca. Vui lòng xếp ca trực tại mục <AppText style={s.strong}>Quản lý Lịch làm việc</AppText> trước khi phân công.</AppText></View>
                  : <SelectField ariaLabel="Chọn nhân viên buồng phòng có ca trực" icon="person-outline" value={hkId} onChange={setHkId} options={hkOptions} />}
            </View>
            <View><WLabel>Mức độ ưu tiên</WLabel><SelectField ariaLabel="Mức độ ưu tiên" icon="flag-outline" value={assignPriority} onChange={setAssignPriority} options={PRIORITY_OPTIONS} /></View>
            <WInput label="Ghi chú dọn phòng (tùy chọn)" multiline numberOfLines={2} placeholder="Ví dụ: Khách check-in sớm, thay chăn ga, bổ sung đồ dùng..." value={assignNote} onChangeText={setAssignNote} />
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  title: { fontFamily: FONTS.family.bodyBold, fontSize: 15, color: COLORS.text },
  line: { marginTop: 8, fontSize: FONTS.sizes.sm, color: COLORS.text },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  strong: { fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  occupant: { padding: 14, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  infoBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: RADIUS.sm },
  warnBox: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: COLORS.warningBackground, borderRadius: RADIUS.md, borderLeftWidth: 4, borderLeftColor: COLORS.warning },
});
