// Port of web AdminEquipmentPage.jsx (mobile view); also used by the staff "Thiết bị & tài sản" route.
import React, { useCallback, useEffect, useState, useContext } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { EmbeddedContext, CardBody, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import { COLORS, FONTS } from '../../utils/constants';

const STATUS_LABELS: Record<string, string> = { WORKING: 'Đang hoạt động', BROKEN: 'Hỏng', UNDER_REPAIR: 'Đang sửa chữa', RETIRED: 'Đã thanh lý' };
const STATUS_TONE: Record<string, any> = { WORKING: 'success', BROKEN: 'error', UNDER_REPAIR: 'warning', RETIRED: 'muted' };

const unwrapList = (res: any): any[] => {
  if (Array.isArray(res)) return res;
  const d = res && typeof res === 'object' && 'data' in res ? res.data : res;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.content)) return d.content;
  if (Array.isArray(d?.items)) return d.items;
  return [];
};
const normEquipment = (e: any) => ({
  ...e, equipmentId: e.equipmentId ?? e.equipment_id ?? e.id, roomId: e.roomId ?? e.room_id ?? e.room?.roomId ?? e.room?.id ?? null,
  roomNumber: e.roomNumber ?? e.room_number ?? e.room?.roomNumber ?? null, equipmentName: e.equipmentName ?? e.equipment_name ?? e.name ?? '',
  serialNumber: e.serialNumber ?? e.serial_number ?? e.serial ?? '', status: String(e.status ?? e.equipmentStatus ?? 'WORKING').toUpperCase(), note: e.note ?? e.notes ?? '',
});
const normRoom = (r: any) => ({ ...r, roomId: r.roomId ?? r.room_id ?? r.id, roomNumber: r.roomNumber ?? r.room_number ?? r.number ?? r.name });
const readList = (res: any, fallback: string) => (res == null ? { list: [], error: fallback } : res.success === false ? { list: [], error: res.message || fallback } : { list: unwrapList(res), error: null as string | null });
const EMPTY_FORM = { roomId: '', equipmentName: '', serialNumber: '', status: 'WORKING', note: '' };

export default function AdminEquipmentScreen() {
  const embedded = useContext(EmbeddedContext);
  const user = useAuthStore((st) => st.user);
  const canCreate = hasRole(user?.role, ['ADMIN', 'MANAGER']);
  const canEdit = hasRole(user?.role, ['ADMIN', 'MANAGER', 'MAINTENANCE']);
  const canRetire = hasRole(user?.role, ['ADMIN', 'MANAGER']);
  const [equipment, setEquipment] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roomFilter, setRoomFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    const [e, r] = await Promise.all([apiCall('/api/admin/equipment', { silentError: true }), apiCall('/api/admin/rooms', { silentError: true })]);
    const eq = readList(e, 'Không thể tải danh sách thiết bị.');
    const rm = readList(r, 'Không thể tải danh sách phòng.');
    setEquipment(eq.list.map(normEquipment)); setRooms(rm.list.map(normRoom));
    if (eq.error) setLoadError(eq.error);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditTarget(null); setForm(EMPTY_FORM); setModalOpen(true); };
  const openEdit = (item: any) => {
    if (!canEdit) return;
    setEditTarget(item);
    setForm({ roomId: item.roomId ? String(item.roomId) : '', equipmentName: item.equipmentName || '', serialNumber: item.serialNumber || '', status: item.status || 'WORKING', note: item.note || '' });
    setModalOpen(true);
  };
  const submit = async () => {
    if (!form.equipmentName.trim()) { addToast('Vui lòng nhập tên thiết bị.', 'warning'); return; }
    setSubmitting(true);
    try {
      const body = { roomId: form.roomId ? Number(form.roomId) : null, equipmentName: form.equipmentName.trim(), serialNumber: form.serialNumber.trim() || null, status: form.status, note: form.note.trim() || null };
      const res = editTarget ? await apiCall(`/api/admin/equipment/${editTarget.equipmentId}`, { method: 'PUT', body }) : await apiCall('/api/admin/equipment', { method: 'POST', body });
      if (res?.success) { addToast(editTarget ? 'Đã cập nhật thiết bị.' : 'Đã thêm thiết bị mới.', 'success'); setModalOpen(false); await load(); }
    } catch (e: any) { addToast(e.message || 'Không thể lưu thiết bị.', 'error'); }
    finally { setSubmitting(false); }
  };
  const changeStatus = async (item: any, newStatus: string) => {
    try {
      const res = await apiCall(`/api/admin/equipment/${item.equipmentId}/status?status=${encodeURIComponent(newStatus)}`, { method: 'PATCH' });
      if (res?.success) { addToast(`Đã cập nhật trạng thái thiết bị sang ${STATUS_LABELS[newStatus] || newStatus}.`, 'success'); await load(); }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật trạng thái.', 'error'); }
  };

  const filtered = equipment.filter((i) => {
    const q = search.trim().toLowerCase();
    return (statusFilter === 'ALL' || i.status === statusFilter) && (roomFilter === 'ALL' || String(i.roomId) === roomFilter) && (!q || (i.equipmentName || '').toLowerCase().includes(q) || (i.serialNumber || '').toLowerCase().includes(q));
  });
  const roomLabel = (i: any) => {
    if (!i.roomId) return 'Khu vực chung';
    const room = rooms.find((r) => String(r.roomId) === String(i.roomId));
    const n = room?.roomNumber ?? i.roomNumber;
    return n ? `Phòng ${n}` : `Phòng #${i.roomId}`;
  };
  const statusOptions = [{ value: 'ALL', label: 'Tất cả trạng thái' }, ...Object.entries(STATUS_LABELS).map(([v, l]) => ({ value: v, label: l }))];
  const roomOptions = [{ value: 'ALL', label: 'Tất cả vị trí' }, { value: 'null', label: 'Khu vực chung' }, ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}` }))];
  const roomFormOptions = [{ value: '', label: 'Khu vực chung (không thuộc phòng nào)' }, ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}${r.floor ? ` · Tầng ${r.floor}` : ''}` }))];
  const statusFormOptions = Object.entries(STATUS_LABELS).filter(([v]) => canRetire || v !== 'RETIRED').map(([v, l]) => ({ value: v, label: l }));
  const pager = usePaged(filtered, 5);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Thiết Bị & Tài Sản" subtitle="Theo dõi và quản lý tình trạng cơ sở vật chất, thiết bị trong khách sạn.">
        {canCreate && <TitleAction icon="add" title="Thêm Thiết Bị" onPress={openCreate} style={{ flexBasis: '100%' }} />}
      </PageTitle>
      <WCard>
        <TableCardHeader icon={embedded ? 'hardware-chip-outline' : undefined} title={embedded ? 'Thiết bị & tài sản' : undefined} onRefresh={load} loading={loading}
          actions={canCreate && embedded ? <WButton size="sm" fullWidth={false} icon="add" title="Thêm thiết bị" onPress={openCreate} /> : undefined}>
          <SearchField label="Tìm thiết bị" placeholder="Tìm theo tên, số serial..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={statusOptions} />
          <SelectField ariaLabel="Lọc vị trí" icon="location-outline" value={roomFilter} onChange={setRoomFilter} options={roomOptions} />
        </TableCardHeader>
        {!!loadError && !loading && (
          <View style={s.err}><View style={{ flexDirection: 'row', gap: 6, flex: 1 }}><Ionicons name="warning-outline" size={14} color={COLORS.error} /><AppText style={{ color: COLORS.error, flex: 1 }}>{loadError}</AppText></View><WButton size="sm" variant="outline" fullWidth={false} title="Thử lại" onPress={load} /></View>
        )}
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="hardware-chip-outline">Không tìm thấy thiết bị nào phù hợp.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((item, i) => (
                <RowCard key={item.equipmentId ?? i} onPress={canEdit ? () => openEdit(item) : undefined} header={item.equipmentName}
                  lines={[
                    { label: 'Số serial', value: item.serialNumber || '—' },
                    { label: 'Vị trí', value: roomLabel(item) },
                    { label: 'Trạng thái', value: <Badge tone={STATUS_TONE[item.status] || 'muted'}>{STATUS_LABELS[item.status] || item.status}</Badge> },
                    { label: 'Ghi chú', value: item.note, hide: !item.note },
                  ]}
                  actions={<>
                    {item.status !== 'WORKING' && <RowAction variant="outline" title="Hoạt động" onPress={() => changeStatus(item, 'WORKING')} style={{ borderColor: COLORS.success }} textStyle={{ color: COLORS.success }} />}
                    {item.status !== 'UNDER_REPAIR' && item.status !== 'RETIRED' && <RowAction variant="outline" title="Sửa chữa" onPress={() => changeStatus(item, 'UNDER_REPAIR')} />}
                    {item.status !== 'BROKEN' && item.status !== 'RETIRED' && <RowAction variant="dangerOutline" title="Hỏng" onPress={() => changeStatus(item, 'BROKEN')} />}
                  </>} />
              ))}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal isOpen={modalOpen} onClose={() => setModalOpen(false)} icon={editTarget ? 'create-outline' : 'hardware-chip-outline'} title={editTarget ? 'Chỉnh Sửa Thiết Bị' : 'Thêm Thiết Bị Mới'}
        subtitle={editTarget ? `Cập nhật thông tin ${form.equipmentName}` : 'Khai báo thiết bị, tài sản mới trong hệ thống'}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submitting ? 'Đang lưu...' : editTarget ? 'Lưu thông tin' : 'Thêm thiết bị'} disabled={submitting} onPress={submit} /></FooterBtn></>}>
        <WInput label="Tên thiết bị" required placeholder="Ví dụ: Điều hòa, TV, Tủ lạnh..." value={form.equipmentName} onChangeText={(t) => setForm({ ...form, equipmentName: t })} />
        <View style={{ marginBottom: 16 }}><WLabel>Vị trí phòng</WLabel><SelectField ariaLabel="Chọn vị trí phòng" icon="location-outline" value={form.roomId} onChange={(v) => setForm({ ...form, roomId: v })} options={roomFormOptions} /></View>
        <View style={{ marginBottom: 16 }}><WLabel>Trạng thái</WLabel><SelectField ariaLabel="Trạng thái thiết bị" icon="pulse-outline" value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={statusFormOptions} /></View>
        <WInput label="Số serial / Mã tài sản" placeholder="Nhập số serial (tùy chọn)" value={form.serialNumber} onChangeText={(t) => setForm({ ...form, serialNumber: t })} />
        <WInput label="Ghi chú" multiline numberOfLines={3} placeholder="Ghi chú bổ sung về tình trạng thiết bị..." value={form.note} onChangeText={(t) => setForm({ ...form, note: t })} style={{ minHeight: 84 }} />
      </WModal>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  line: { marginTop: 6, fontSize: 13, color: COLORS.text },
  note: { marginTop: 4, fontSize: 13, color: COLORS.textLight },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  err: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
});
