// Port of web StaffMaintenancePage.jsx (mobile view).
import React, { useCallback, useEffect, useState, useContext } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { SearchField, WButton, WCard, WCardBody, WCardHeader, WInput, WLabel } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { EmbeddedContext, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowCard, RowList, TableCard, TableCardHeader, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDateTime } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const TECH_ENDPOINT = '/api/staff/available-in-shift?roleCode=ROLE_MAINTENANCE';
const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  OPEN: { label: 'Chờ xử lý', tone: 'warning' }, IN_PROGRESS: { label: 'Đang xử lý', tone: 'info' },
  DONE: { label: 'Đã sửa xong', tone: 'primary' }, CONFIRMED: { label: 'Đã nghiệm thu', tone: 'success' },
};
const PRIORITY_META: Record<string, { label: string; tone: Tone }> = {
  LOW: { label: 'Thấp', tone: 'muted' }, MEDIUM: { label: 'Trung bình', tone: 'info' }, HIGH: { label: 'Cao', tone: 'warning' }, URGENT: { label: 'Khẩn cấp', tone: 'error' },
};
const PRIORITY_ACCENT: Record<string, string> = { LOW: COLORS.textMuted, MEDIUM: COLORS.info, HIGH: COLORS.warning, URGENT: COLORS.error };
const STATUS_OPTIONS = [{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(STATUS_META).map(([value, m]) => ({ value, label: m.label }))];
const PRIORITY_FILTER = [{ value: '', label: 'Mọi mức độ' }, ...Object.entries(PRIORITY_META).map(([value, m]) => ({ value, label: m.label }))];
const PRIORITY_FORM = Object.entries(PRIORITY_META).map(([value, m]) => ({ value, label: m.label }));
const EMPTY_FORM = { roomId: '', title: '', description: '', priority: 'MEDIUM' };
const STEPS = [
  { label: 'Đã báo cáo', icon: 'flag-outline' }, { label: 'Phân công', icon: 'person-outline' },
  { label: 'Sửa xong', icon: 'construct-outline' }, { label: 'Nghiệm thu', icon: 'ribbon-outline' },
];
const stepIndexOf = (r: any) => (r.status === 'CONFIRMED' ? 3 : r.status === 'DONE' ? 2 : r.status === 'IN_PROGRESS' || r.assignedToStaff ? 1 : 0);

const toTechnician = (item: any) => {
  const id = item.accountId ?? item.staffId ?? item.userId ?? item.id;
  if (!id) return null;
  const name = item.fullName || item.name || item.username || `Nhân viên #${id}`;
  const start = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : '';
  const end = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : '';
  return { id: String(id), name: `${name}${item.shiftName ? ` — ${item.shiftName}${start && end ? ` (${start} - ${end})` : ''}` : ''}` };
};

export default function StaffMaintenanceScreen() {
  const embedded = useContext(EmbeddedContext);
  const user = useAuthStore((st) => st.user);
  const canComplete = hasRole(user?.role, ['MAINTENANCE', 'MANAGER', 'ADMIN']);
  const canAssign = hasRole(user?.role, ['MANAGER', 'ADMIN']);
  const canConfirm = hasRole(user?.role, ['MANAGER', 'RECEPTIONIST', 'ADMIN']);
  const canReport = hasRole(user?.role, ['HOUSEKEEPING', 'RECEPTIONIST', 'MANAGER', 'ADMIN']);

  const [requests, setRequests] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [workingId, setWorkingId] = useState<any>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedId, setSelectedId] = useState<any>(null);
  const [technicianId, setTechnicianId] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [loadingTech, setLoadingTech] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const q: string[] = [];
      if (status) q.push(`status=${encodeURIComponent(status)}`);
      if (priority) q.push(`priority=${encodeURIComponent(priority)}`);
      if (roomFilter) q.push(`roomId=${encodeURIComponent(roomFilter)}`);
      const [r, rm] = await Promise.all([
        apiCall(`/api/staff/maintenance/requests${q.length ? `?${q.join('&')}` : ''}`, { silentError: true }),
        canReport ? apiCall('/api/admin/rooms', { silentError: true }) : Promise.resolve(null),
      ]);
      setRequests(r.success ? r.data || [] : []);
      setRooms(rm?.success ? rm.data || [] : []);
    } catch (e: any) { addToast(e.message || 'Không thể tải yêu cầu bảo trì.', 'error'); }
    finally { setLoading(false); }
  }, [canReport, priority, roomFilter, status]);
  useEffect(() => { loadData(); }, [loadData]);

  const fetchTechnicians = useCallback(async () => {
    if (!canAssign) return;
    setLoadingTech(true);
    try {
      const res = await apiCall(TECH_ENDPOINT, { silentError: true });
      setTechnicians((res.success ? res.data || [] : []).map(toTechnician).filter(Boolean) as any);
    } catch { setTechnicians([]); }
    finally { setLoadingTech(false); }
  }, [canAssign]);
  useEffect(() => { fetchTechnicians(); }, [fetchTechnicians]);

  const reportIssue = async () => {
    if (!form.roomId) { addToast('Vui lòng chọn phòng gặp sự cố.', 'warning'); return; }
    if (!form.title.trim()) { addToast('Vui lòng nhập tiêu đề sự cố.', 'warning'); return; }
    setSubmitting(true);
    try {
      const res = await apiCall('/api/staff/maintenance/report', { method: 'POST', body: { ...form, roomId: Number(form.roomId) } });
      if (res?.success) { addToast('Đã gửi báo cáo bảo trì.', 'success'); setForm(EMPTY_FORM); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Không thể gửi báo cáo.', 'error'); }
    finally { setSubmitting(false); }
  };

  const openRequest = (r: any) => { setSelectedId(r.requestId); setTechnicianId(''); setResolutionNote(''); fetchTechnicians(); };
  const closeModal = () => setSelectedId(null);

  const updateRequest = async (request: any, action: 'assign' | 'complete' | 'confirm') => {
    setWorkingId(request.requestId);
    try {
      const note = resolutionNote.trim();
      if (action === 'assign' && !technicianId) throw new Error('Vui lòng chọn kỹ thuật viên.');
      if (action === 'complete' && !note) throw new Error('Vui lòng nhập ghi chú xử lý.');
      const endpoint = action === 'assign'
        ? `/api/staff/maintenance/requests/${request.requestId}/assign?technicianId=${encodeURIComponent(technicianId)}`
        : `/api/staff/maintenance/requests/${request.requestId}/${action}`;
      const res = await apiCall(endpoint, { method: 'POST', body: action === 'complete' ? { resolutionNote: note } : undefined });
      if (res?.success) {
        addToast(action === 'complete' ? 'Đã cập nhật hoàn tất bảo trì.' : action === 'assign' ? 'Đã phân công kỹ thuật viên.' : 'Đã xác nhận nghiệm thu.', 'success');
        await loadData();
        if (action !== 'assign') closeModal();
      }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật yêu cầu.', 'error'); }
    finally { setWorkingId(null); }
  };

  const roomFormOptions = [{ value: '', label: 'Chọn phòng' }, ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}${r.floor ? ` · Tầng ${r.floor}` : ''}` }))];
  const roomFilterOptions = [{ value: '', label: 'Tất cả phòng' }, ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}` }))];
  const techOptions = [
    { value: '', label: loadingTech ? 'Đang tải danh sách ca trực…' : technicians.length ? 'Chọn kỹ thuật viên có ca trực' : 'Không có kỹ thuật viên trong ca trực' },
    ...technicians.map((t) => ({ value: t.id, label: t.name })),
  ];

  const selected = requests.find((r) => r.requestId === selectedId) || null;
  const selectedClosed = selected ? ['DONE', 'CONFIRMED'].includes(selected.status) : false;
  const selStatus = selected ? STATUS_META[selected.status] || { label: selected.status, tone: 'muted' as Tone } : null;
  const selPriority = selected ? PRIORITY_META[selected.priority] || { label: selected.priority, tone: 'muted' as Tone } : null;
  const showAssign = !!selected && canAssign && !selectedClosed;
  const showComplete = !!selected && canComplete && selected.status === 'IN_PROGRESS';
  const showConfirm = !!selected && canConfirm && selected.status === 'DONE';
  const busy = workingId !== null;
  const keyword = search.trim().toLowerCase();
  const visible = keyword ? requests.filter((r) => [r.title, r.description, r.roomNumber, r.equipmentName, r.assignedToStaff, r.requestId].some((v) => String(v ?? '').toLowerCase().includes(keyword))) : requests;
  const pager = usePaged(visible, 5);

  return (
    <PortalPage onRefresh={loadData}>
      <PageTitle title="Bảo trì & sự cố" subtitle="Báo cáo, theo dõi và nghiệm thu các yêu cầu sửa chữa." divider={false} />

      {canReport && (
        <WCard style={{ marginBottom: 24 }}>
          <WCardHeader icon="warning-outline" title="Tạo yêu cầu bảo trì" />
          <WCardBody>
            <View style={{ marginBottom: 16 }}><WLabel required>Phòng</WLabel><SelectField ariaLabel="Chọn phòng" icon="enter-outline" value={form.roomId} onChange={(v) => setForm({ ...form, roomId: v })} options={roomFormOptions} /></View>
            <View style={{ marginBottom: 16 }}><WLabel>Mức độ ưu tiên</WLabel><SelectField ariaLabel="Mức độ ưu tiên" icon="flag-outline" value={form.priority} onChange={(v) => setForm({ ...form, priority: v })} options={PRIORITY_FORM} /></View>
            <WInput label="Tiêu đề" required placeholder="Mô tả ngắn sự cố" value={form.title} onChangeText={(t) => setForm({ ...form, title: t })} />
            <WInput label="Mô tả" placeholder="Thông tin bổ sung" value={form.description} onChangeText={(t) => setForm({ ...form, description: t })} />
            <WButton title={submitting ? 'Đang gửi…' : 'Gửi báo cáo'} loading={submitting} disabled={!rooms.length} onPress={reportIssue} />
          </WCardBody>
        </WCard>
      )}

      <WCard>
        <TableCardHeader icon={embedded ? 'construct-outline' : undefined} title={embedded ? 'Yêu cầu bảo trì' : undefined} onRefresh={loadData} loading={loading}>
          <SearchField label="Tìm yêu cầu bảo trì" placeholder="Tìm sự cố, phòng, thiết bị, người xử lý" value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
          <SelectField ariaLabel="Lọc ưu tiên" icon="flag-outline" value={priority} onChange={setPriority} options={PRIORITY_FILTER} />
          {canReport && <SelectField ariaLabel="Lọc phòng" icon="enter-outline" value={roomFilter} onChange={setRoomFilter} options={roomFilterOptions} />}
        </TableCardHeader>
        {loading ? <LoadingCard /> : visible.length === 0 ? <EmptyState icon="construct-outline">Không có yêu cầu bảo trì phù hợp.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((r) => {
                const sm = STATUS_META[r.status] || { label: r.status, tone: 'muted' as Tone };
                const pm = PRIORITY_META[r.priority] || { label: r.priority, tone: 'muted' as Tone };
                return (
                  <RowCard key={r.requestId} onPress={() => openRequest(r)}
                    header={<View><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{r.title}</AppText>{!!r.description && <AppText style={s.desc}>{r.description}</AppText>}{!!r.equipmentName && <AppText style={s.hint}>Thiết bị: {r.equipmentName}</AppText>}</View>}
                    lines={[
                      { label: 'Phòng', value: r.roomNumber || '—' },
                      { label: 'Ưu tiên', value: <Badge tone={pm.tone}>{pm.label}</Badge> },
                      { label: 'Người xử lý', value: r.assignedToStaff || 'Chưa phân công' },
                      { label: 'Báo lúc', value: formatDateTime(r.reportedAt) },
                      { label: 'Trạng thái', value: <Badge tone={sm.tone}>{sm.label}</Badge> },
                    ]} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal isOpen={!!selected} onClose={closeModal} title={selected ? selected.title : 'Chi tiết yêu cầu'} icon="construct-outline"
        subtitle={selected ? `Yêu cầu #${selected.requestId}${selected.roomNumber ? ` · Phòng ${selected.roomNumber}` : ''}` : undefined}
        accent={selected ? PRIORITY_ACCENT[selected.priority] : undefined}
        headerExtra={selStatus ? <Badge tone={selStatus.tone}>{selStatus.label}</Badge> : undefined}
        footer={<FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={closeModal} /></FooterBtn>}>
        {selected && (
          <View>
            {/* stepper */}
            <View style={s.steps}>
              {STEPS.map((step, i) => {
                const idx = stepIndexOf(selected);
                const done = i <= idx;
                return (
                  <View key={step.label} style={s.step}>
                    {i > 0 && <View style={[s.stepLine, done && { backgroundColor: COLORS.primary }]} />}
                    <View style={[s.dot, done && { backgroundColor: COLORS.primary, borderColor: COLORS.primary }, i === idx && { borderColor: COLORS.primary }]}>
                      <Ionicons name={(i < idx ? 'checkmark' : step.icon) as any} size={16} color={done ? '#fff' : COLORS.textMuted} />
                    </View>
                    <AppText style={[s.stepLabel, done && { color: COLORS.primary }, i === idx && { color: COLORS.primaryDark }]}>{step.label}</AppText>
                  </View>
                );
              })}
            </View>

            <View style={s.tiles}>
              <Tile icon="enter-outline" label="Phòng" value={selected.roomNumber || '—'} />
              <Tile icon="hardware-chip-outline" label="Thiết bị" value={selected.equipmentName || 'Sự cố chung'} />
              <Tile icon="flag-outline" label="Ưu tiên" badge={selPriority ? <Badge tone={selPriority.tone}>{selPriority.label}</Badge> : undefined} />
              <Tile icon="time-outline" label="Báo lúc" value={formatDateTime(selected.reportedAt)} />
              <View style={[s.tile, { width: '100%' }]}>
                <View style={[s.avatar, !selected.assignedToStaff && { backgroundColor: COLORS.backgroundAlt }]}>
                  {selected.assignedToStaff ? <AppText style={{ color: '#fff', fontFamily: FONTS.family.bodyBold }}>{String(selected.assignedToStaff).trim().charAt(0).toUpperCase()}</AppText> : <Ionicons name="remove-circle-outline" size={18} color={COLORS.textMuted} />}
                </View>
                <View style={{ flex: 1 }}><AppText style={s.label}>NGƯỜI XỬ LÝ</AppText><AppText style={s.value}>{selected.assignedToStaff || 'Chưa phân công'}</AppText></View>
              </View>
            </View>

            {!!selected.description && <View style={s.block}><AppText style={s.label}>MÔ TẢ SỰ CỐ</AppText><AppText style={s.blockText}>{selected.description}</AppText></View>}
            {!!selected.resolutionNote && (
              <View style={[s.block, { borderColor: '#bbf7d0', backgroundColor: COLORS.successBackground }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name="checkmark-circle" size={14} color={COLORS.success} /><AppText style={[s.label, { color: COLORS.success }]}>GHI CHÚ XỬ LÝ</AppText></View>
                <AppText style={s.blockText}>{selected.resolutionNote}</AppText>
              </View>
            )}

            {showAssign && (
              <View style={s.panel}>
                <View style={s.panelTitle}><Ionicons name="person-outline" size={16} color={COLORS.primary} /><AppText style={s.panelTitleText}>Phân công kỹ thuật viên (Theo ca trực)</AppText></View>
                {loadingTech ? (
                  <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8, alignItems: 'center' }}><ActivityIndicator size="small" color={COLORS.primary} /><AppText style={{ color: COLORS.textLight, fontSize: 14 }}>Đang kiểm tra lịch trực của kỹ thuật viên...</AppText></View>
                ) : technicians.length === 0 ? (
                  <View style={s.warn}>
                    <Ionicons name="warning" size={16} color="#92400e" />
                    <AppText style={{ flex: 1, fontSize: 13.6, color: '#92400e' }}><AppText style={s.bold}>Không có kỹ thuật viên trong ca trực:</AppText> Hiện không có nhân viên bảo trì nào có lịch trực hoạt động trong ca hiện tại. Vui lòng phân công ca tại mục <AppText style={s.bold}>Quản lý Lịch làm việc</AppText>.</AppText>
                  </View>
                ) : (
                  <View style={{ gap: 8, marginTop: 8 }}>
                    <SelectField ariaLabel="Chọn kỹ thuật viên có ca trực" icon="person-outline" value={technicianId} onChange={setTechnicianId} options={techOptions} />
                    <WButton title={workingId === selected.requestId ? 'Đang xử lý…' : 'Phân công'} disabled={busy || !technicianId} onPress={() => updateRequest(selected, 'assign')} />
                  </View>
                )}
              </View>
            )}
            {showComplete && (
              <View style={s.panel}>
                <View style={s.panelTitle}><Ionicons name="clipboard-outline" size={16} color={COLORS.primary} /><AppText style={s.panelTitleText}>Hoàn tất sửa chữa</AppText></View>
                <WInput multiline numberOfLines={3} placeholder="Mô tả công việc đã thực hiện, linh kiện thay thế..." value={resolutionNote} onChangeText={setResolutionNote} style={{ minHeight: 84 }} />
                <WButton icon="checkmark-circle-outline" title={workingId === selected.requestId ? 'Đang xử lý…' : 'Hoàn tất yêu cầu'} disabled={busy} onPress={() => updateRequest(selected, 'complete')} />
              </View>
            )}
            {showConfirm && (
              <View style={s.panel}>
                <View style={s.panelTitle}><Ionicons name="ribbon-outline" size={16} color={COLORS.primary} /><AppText style={s.panelTitleText}>Nghiệm thu</AppText></View>
                <WButton icon="ribbon-outline" title="Xác nhận nghiệm thu" disabled={busy} onPress={() => updateRequest(selected, 'confirm')} />
              </View>
            )}
            {!showAssign && !showComplete && !showConfirm && !selectedClosed && (
              <View style={s.readonly}><Ionicons name="eye-outline" size={14} color={COLORS.textLight} /><AppText style={{ color: COLORS.textLight, fontSize: 13 }}>Bạn chỉ có quyền xem yêu cầu này.</AppText></View>
            )}
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

function Tile({ icon, label, value, badge }: { icon: any; label: string; value?: string; badge?: React.ReactNode }) {
  return (
    <View style={[s.tile, { width: '47.5%', flexGrow: 1 }]}>
      <View style={s.tileIcon}><Ionicons name={icon} size={17} color={COLORS.primary} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText style={s.label}>{label.toUpperCase()}</AppText>
        {badge || <AppText numberOfLines={1} style={s.value}>{value}</AppText>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  desc: { fontSize: 12, color: COLORS.textLight, marginTop: 2 },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  steps: { flexDirection: 'row', marginBottom: 20 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepLine: { position: 'absolute', top: 17, right: '50%', width: '100%', height: 2, backgroundColor: COLORS.border },
  dot: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: COLORS.border, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: COLORS.textMuted, textAlign: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md },
  tileIcon: { width: 36, height: 36, borderRadius: RADIUS.sm, backgroundColor: COLORS.primarySubtle, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontFamily: FONTS.family.bodySemiBold, letterSpacing: 0.44, color: COLORS.textMuted },
  value: { fontFamily: FONTS.family.bodySemiBold, fontSize: 14, color: COLORS.text },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  block: { padding: 14, marginBottom: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md },
  blockText: { marginTop: 4, fontSize: 14, lineHeight: 21, color: COLORS.text },
  panel: { padding: 14, marginBottom: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md },
  panelTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  panelTitleText: { fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.text, flexShrink: 1 },
  warn: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 8, padding: 10, paddingHorizontal: 14, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fef3c7', borderRadius: RADIUS.sm },
  bold: { fontFamily: FONTS.family.bodyBold },
  readonly: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, justifyContent: 'center' },
});
