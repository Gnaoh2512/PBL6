// Port of web StaffRoomsPage.jsx (mobile view): room map + cleaning requests.
import React, { useCallback, useEffect, useState, useContext } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmbeddedContext, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TabGroup, TableCard, TableCardHeader, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDateTime, formatVND, getRoomBasePrice, getRoomTypeId, getRoomTypeName } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import { confirmAction } from '../../utils/confirm';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  AVAILABLE: { label: 'Trống', tone: 'success' }, OCCUPIED: { label: 'Đang ở', tone: 'error' }, CLEANING: { label: 'Đang dọn', tone: 'warning' }, MAINTENANCE: { label: 'Bảo trì', tone: 'muted' },
};
const BOOKING_STATUS_META: Record<string, { label: string; tone: Tone }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning' }, CONFIRMED: { label: 'Đã xác nhận', tone: 'info' }, CHECKED_IN: { label: 'Đang lưu trú', tone: 'success' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted' }, CANCELED: { label: 'Đã hủy', tone: 'error' }, EXPIRED: { label: 'Hết hạn', tone: 'muted' },
};
const STATUS_FILTER = [{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'AVAILABLE', label: 'Trống' }, { value: 'OCCUPIED', label: 'Đang ở' }, { value: 'CLEANING', label: 'Đang dọn' }, { value: 'MAINTENANCE', label: 'Bảo trì' }];
const STATUS_FORM = [{ value: 'AVAILABLE', label: 'Trống' }, { value: 'CLEANING', label: 'Đang dọn' }, { value: 'MAINTENANCE', label: 'Bảo trì' }];
const CLEAN_PRIORITY: Record<string, { label: string; tone: Tone }> = { LOW: { label: 'Thấp', tone: 'muted' }, MEDIUM: { label: 'Trung bình', tone: 'info' }, HIGH: { label: 'Cao', tone: 'warning' }, URGENT: { label: 'Khẩn cấp', tone: 'error' } };
const CLEAN_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ dọn', tone: 'warning' }, IN_PROGRESS: { label: 'Đang dọn', tone: 'info' }, AWAITING_INSPECTION: { label: 'Chờ kiểm tra', tone: 'primary' },
  COMPLETED: { label: 'Đã hoàn tất', tone: 'success' }, CANCELED: { label: 'Đã hủy', tone: 'muted' },
};
const CLEAN_STATUS_OPTIONS = [{ value: 'ALL', label: 'Tất cả trạng thái dọn' }, { value: 'PENDING', label: 'Chờ dọn' }, { value: 'IN_PROGRESS', label: 'Đang dọn' }, { value: 'AWAITING_INSPECTION', label: 'Chờ kiểm tra' }, { value: 'COMPLETED', label: 'Đã hoàn tất' }];
const PRIORITY_OPTIONS = [{ value: 'LOW', label: 'Thấp' }, { value: 'MEDIUM', label: 'Trung bình' }, { value: 'HIGH', label: 'Cao' }, { value: 'URGENT', label: 'Khẩn cấp' }];

const fmtStaff = (item: any) => {
  const id = item.accountId ?? item.id;
  const name = item.fullName || item.username || `Nhân viên #${id}`;
  const start = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : '';
  const end = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : '';
  return { id: String(id), name: `${name}${item.shiftName ? ` — ${item.shiftName}${start && end ? ` (${start} - ${end})` : ''}` : ''}` };
};

export default function StaffRoomsScreen() {
  const user = useAuthStore((st) => st.user);
  const canEditRoom = hasRole(user?.role, ['ADMIN', 'MANAGER']);
  const isFieldStaff = !hasRole(user?.role, ['RECEPTIONIST', 'MANAGER', 'ADMIN']);
  const [activeTab, setActiveTab] = useState(isFieldStaff ? 'CLEANING' : 'ROOMS');
  const [rooms, setRooms] = useState<any[]>([]);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [cleaning, setCleaning] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<any>(null);

  const [selectedRoom, setSelectedRoom] = useState<any>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [roomBookings, setRoomBookings] = useState<any[]>([]);
  const [loadingRB, setLoadingRB] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editRoomId, setEditRoomId] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({ roomNumber: '', roomTypeId: '', floor: '1', status: 'AVAILABLE', note: '' });
  const [savingRoom, setSavingRoom] = useState(false);

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [cleanFilter, setCleanFilter] = useState('ALL');
  const [floorFilter, setFloorFilter] = useState('ALL');
  const [cleanSearch, setCleanSearch] = useState('');
  const [cleanPriority, setCleanPriority] = useState('ALL');
  const [cleanAssign, setCleanAssign] = useState('ALL');
  const embedded = useContext(EmbeddedContext);

  const [assignOpen, setAssignOpen] = useState(false);
  const [cleaningTarget, setCleaningTarget] = useState<any>(null);
  const [housekeepers, setHousekeepers] = useState<{ id: string; name: string }[]>([]);
  const [hkId, setHkId] = useState('');
  const [assignPriority, setAssignPriority] = useState('MEDIUM');
  const [assignNote, setAssignNote] = useState('');
  const [loadingHK, setLoadingHK] = useState(false);
  const [submittingAssign, setSubmittingAssign] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [r, t, c] = await Promise.all([
        isFieldStaff ? Promise.resolve(null) : apiCall('/api/admin/rooms', { silentError: true }),
        isFieldStaff ? Promise.resolve(null) : apiCall('/api/public/rooms/room-types', { silentError: true }),
        apiCall('/api/staff/room-cleaning', { silentError: true }),
      ]);
      if (r?.success) setRooms(r.data || []);
      if (t?.success) setRoomTypes(t.data || []);
      if (c?.success) setCleaning(c.data || []);
    } catch (e: any) { addToast(e.message || 'Lỗi khi tải danh sách phòng', 'error'); }
    finally { setLoading(false); }
  }, [isFieldStaff]);
  useEffect(() => { loadData(); }, [loadData]);

  const openEdit = (room: any) => {
    setEditRoomId(room.roomId);
    setEditForm({ roomNumber: room.roomNumber, roomTypeId: String(getRoomTypeId(room) || roomTypes[0]?.roomTypeId || ''), floor: String(room.floor || 1), status: room.status || 'AVAILABLE', note: room.note || '' });
    setEditOpen(true);
  };
  const saveRoom = async () => {
    if (!String(editForm.roomNumber).trim() || !editForm.roomTypeId) { addToast('Vui lòng điền số phòng và chọn hạng phòng!', 'warning'); return; }
    setSavingRoom(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${editRoomId}`, { method: 'PUT', body: { roomNumber: String(editForm.roomNumber).trim(), roomTypeId: parseInt(editForm.roomTypeId, 10), floor: parseInt(editForm.floor, 10) || 1, status: editForm.status, note: editForm.note || null } });
      if (res?.success) { addToast(`Cập nhật phòng ${editForm.roomNumber} thành công!`, 'success'); setEditOpen(false); loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi lưu thông tin phòng', 'error'); }
    finally { setSavingRoom(false); }
  };

  const openRoomDetails = async (room: any) => {
    setSelectedRoom(room); setRoomBookings([]); setDetailsOpen(true); setLoadingRB(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${room.roomId}/bookings`, { silentError: true });
      if (res?.success) setRoomBookings((Array.isArray(res.data) ? res.data : []).filter((b: any) => b.status === 'CHECKED_IN'));
      else addToast(res?.message || 'Không tải được thông tin khách đang lưu trú.', 'error');
    } catch (e: any) { addToast(e.message || 'Không tải được thông tin khách đang lưu trú.', 'error'); }
    finally { setLoadingRB(false); }
  };

  const quickStatus = async (roomId: any, newStatus: string) => {
    setUpdatingId(roomId);
    try {
      const res = await apiCall(`/api/admin/rooms/${roomId}/status?status=${newStatus}`, { method: 'PATCH' });
      if (res?.success) { addToast('Cập nhật trạng thái phòng thành công!', 'success'); loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi đổi trạng thái phòng', 'error'); }
    finally { setUpdatingId(null); }
  };

  const fetchHousekeepers = async () => {
    setLoadingHK(true);
    try {
      const res = await apiCall('/api/staff/available-in-shift?roleCode=ROLE_HOUSEKEEPING', { silentError: true });
      const list = (res?.success && Array.isArray(res.data) ? res.data : []).map(fmtStaff);
      setHousekeepers(list);
      if (list.length > 0 && !hkId) setHkId(list[0].id);
    } catch { setHousekeepers([]); }
    finally { setLoadingHK(false); }
  };
  const openAssign = (target: any) => {
    setCleaningTarget(target); setHkId(target.assignedToId ? String(target.assignedToId) : ''); setAssignPriority(target.priority || 'MEDIUM'); setAssignNote(target.note || '');
    setAssignOpen(true); fetchHousekeepers();
  };
  const closeAssign = () => { setAssignOpen(false); setCleaningTarget(null); setHkId(''); setAssignPriority('MEDIUM'); setAssignNote(''); };
  const confirmAssign = async () => {
    if (!cleaningTarget || !hkId) { addToast('Vui lòng chọn nhân viên buồng phòng đang trong ca trực.', 'warning'); return; }
    setSubmittingAssign(true);
    try {
      const res = cleaningTarget.cleaningId
        ? await apiCall(`/api/staff/room-cleaning/${cleaningTarget.cleaningId}/assign?staffId=${encodeURIComponent(hkId)}`, { method: 'POST' })
        : await apiCall('/api/staff/room-cleaning', { method: 'POST', body: { roomId: Number(cleaningTarget.roomId), assignedToId: Number(hkId), priority: assignPriority, note: assignNote.trim() || null } });
      if (res?.success) { addToast(`Đã phân công dọn dẹp phòng ${cleaningTarget.roomNumber} thành công!`, 'success'); closeAssign(); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi khi phân công nhân viên buồng phòng.', 'error'); }
    finally { setSubmittingAssign(false); }
  };

  const completeCleaning = async (item: any) => {
    setUpdatingId(item.cleaningId);
    try {
      const res = await apiCall(`/api/staff/room-cleaning/${item.cleaningId}/complete`, { method: 'POST' });
      if (res?.success) {
        addToast(isFieldStaff ? `Đã báo dọn xong phòng ${item.roomNumber}. Chờ lễ tân/quản lý kiểm tra.` : `Đã hoàn tất dọn dẹp phòng ${item.roomNumber}! Phòng chuyển sang trạng thái TRỐNG (AVAILABLE).`, 'success');
        await loadData();
      }
    } catch (e: any) { addToast(e.message || 'Lỗi khi hoàn tất dọn phòng.', 'error'); }
    finally { setUpdatingId(null); }
  };
  const approveCleaning = async (item: any) => {
    setUpdatingId(item.cleaningId);
    try {
      const res = await apiCall(`/api/staff/room-cleaning/${item.cleaningId}/approve`, { method: 'POST' });
      if (res?.success) { addToast(`Đã duyệt phòng ${item.roomNumber}. Phòng chuyển sang trạng thái TRỐNG (AVAILABLE).`, 'success'); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi khi duyệt phòng.', 'error'); }
    finally { setUpdatingId(null); }
  };
  const rejectCleaning = async () => {
    if (!rejectTarget) return;
    setUpdatingId(rejectTarget.cleaningId);
    try {
      const res = await apiCall(`/api/staff/room-cleaning/${rejectTarget.cleaningId}/reject`, { method: 'POST', body: { reason: rejectReason.trim() } });
      if (res?.success) { addToast(`Đã trả phòng ${rejectTarget.roomNumber} cho nhân viên dọn lại.`, 'success'); setRejectTarget(null); setRejectReason(''); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi khi trả lại yêu cầu.', 'error'); }
    finally { setUpdatingId(null); }
  };
  const deleteCleaning = async (id: any) => {
    if (!(await confirmAction('Bạn có chắc chắn muốn hủy yêu cầu dọn phòng này?'))) return;
    try {
      const res = await apiCall(`/api/staff/room-cleaning/${id}`, { method: 'DELETE' });
      if (res?.success) { addToast('Đã hủy yêu cầu dọn phòng.', 'success'); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Lỗi khi xóa yêu cầu dọn phòng.', 'error'); }
  };

  const filteredRooms = rooms.filter((r) => {
    const q = search.trim().toLowerCase();
    const matchType = typeFilter === 'ALL' || String(r.roomTypeId) === String(typeFilter);
    const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
    const matchFloor = floorFilter === 'ALL' || String(r.floor || 1) === floorFilter;
    const matchSearch = !q || String(r.roomNumber).toLowerCase().includes(q) || String(getRoomTypeName(r) || '').toLowerCase().includes(q);
    return matchType && matchStatus && matchFloor && matchSearch;
  });
  const cq = cleanSearch.trim().toLowerCase();
  const filteredCleaning = cleaning.filter((c) => {
    if (cleanFilter !== 'ALL' && c.status !== cleanFilter) return false;
    if (cleanPriority !== 'ALL' && c.priority !== cleanPriority) return false;
    if (cleanAssign === 'UNASSIGNED' && c.assignedToName) return false;
    if (cleanAssign === 'ASSIGNED' && !c.assignedToName) return false;
    if (cq && ![c.roomNumber, c.assignedToName, c.bookingCode, c.note].some((v) => String(v ?? '').toLowerCase().includes(cq))) return false;
    return true;
  });
  const floorFilterOptions = [{ value: 'ALL', label: 'Tất cả tầng' }, ...[...new Set(rooms.map((r) => r.floor || 1))].sort((x: any, y: any) => x - y).map((f) => ({ value: String(f), label: `Tầng ${f}` }))];
  const cleanPriorityOptions = [{ value: 'ALL', label: 'Mọi mức ưu tiên' }, { value: 'LOW', label: 'Thấp' }, { value: 'MEDIUM', label: 'Trung bình' }, { value: 'HIGH', label: 'Cao' }, { value: 'URGENT', label: 'Khẩn cấp' }];
  const cleanAssignOptions = [{ value: 'ALL', label: 'Mọi người dọn' }, { value: 'UNASSIGNED', label: 'Chưa phân công' }, { value: 'ASSIGNED', label: 'Đã phân công' }];
  const typeFilterOptions = [{ value: 'ALL', label: 'Tất cả hạng phòng' }, ...roomTypes.map((t) => ({ value: String(t.roomTypeId), label: t.typeName }))];
  const typeFormOptions = roomTypes.map((t) => ({ value: String(t.roomTypeId), label: `${t.typeName} - ${formatVND(t.basePrice)}/đêm (${t.capacity} khách)` }));
  const hkOptions = [{ value: '', label: loadingHK ? 'Đang tải nhân viên trong ca trực…' : housekeepers.length ? 'Chọn nhân viên buồng phòng có ca trực' : 'Không có nhân viên buồng phòng trong ca trực' }, ...housekeepers.map((h) => ({ value: h.id, label: h.name }))];
  const roomPager = usePaged(filteredRooms, 5);
  const cleanPager = usePaged(filteredCleaning, 5);

  return (
    <PortalPage onRefresh={loadData}>
      <PageTitle divider={false} title={isFieldStaff ? 'Công Việc Dọn Phòng Của Tôi' : 'Sơ Đồ & Buồng Phòng'}
        subtitle={isFieldStaff ? 'Danh sách phòng được phân công cho bạn. Bấm Hoàn tất khi đã dọn xong.' : 'Theo dõi tình trạng vệ sinh phòng, phân công ca trực dọn phòng chặt chẽ và nghiệm thu buồng phòng.'}>
      </PageTitle>

      {!embedded && (<TabGroup value={activeTab} onChange={setActiveTab} tabs={[...(!isFieldStaff ? [{ value: 'ROOMS', label: 'Sơ đồ phòng', icon: 'enter-outline' as const }] : []), { value: 'CLEANING', label: 'Yêu cầu dọn phòng', icon: 'brush-outline' as const }]} />)}

      {!isFieldStaff && activeTab === 'ROOMS' && (
        <WCard>
          <TableCardHeader onRefresh={loadData} loading={loading}>
            <SearchField label="Tìm phòng" placeholder="Tìm theo số phòng, hạng phòng..." value={search} onChangeText={setSearch} />
            <SelectField ariaLabel="Lọc hạng phòng" icon="layers-outline" value={typeFilter} onChange={setTypeFilter} options={typeFilterOptions} />
            <SelectField ariaLabel="Lọc tầng" icon="business-outline" value={floorFilter} onChange={setFloorFilter} options={floorFilterOptions} />
            <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER} />
          </TableCardHeader>
          {loading ? <LoadingCard /> : filteredRooms.length === 0 ? <EmptyState icon="lock-closed-outline">Không tìm thấy phòng nào phù hợp.</EmptyState> : (
            <>
              <RowList>
                {roomPager.rows.map((r) => {
                  const meta = STATUS_META[r.status] || STATUS_META.MAINTENANCE;
                  const upd = updatingId === r.roomId;
                  return (
                    <RowCard key={r.roomId} header={`Phòng ${r.roomNumber}`}
                      lines={[
                        { label: 'Hạng phòng', value: getRoomTypeName(r) },
                        { label: 'Tầng', value: `Tầng ${r.floor || 1}` },
                        { label: 'Đơn giá', value: `${formatVND(getRoomBasePrice(r))} / đêm` },
                        { label: 'Trạng thái', value: <Badge tone={meta.tone}>{meta.label}</Badge> },
                      ]}
                      actions={<>
                        <RowAction variant="outline" title="Xem khách" onPress={() => openRoomDetails(r)} />
                        {canEditRoom && r.status === 'AVAILABLE' && <RowAction variant="outline" icon="create-outline" title="Sửa" disabled={upd} onPress={() => openEdit(r)} />}
                        {r.status === 'CLEANING' && <RowAction variant="outline" icon="checkmark" title="Đã dọn xong" disabled={upd} onPress={() => quickStatus(r.roomId, 'AVAILABLE')} />}
                        {(r.status === 'AVAILABLE' || r.status === 'CLEANING') && <RowAction icon="person-add-outline" title="Phân công dọn" disabled={upd} onPress={() => openAssign(r)} />}
                        {r.status === 'AVAILABLE' && <RowAction variant="outline" icon="brush-outline" title="Dọn nhanh" disabled={upd} onPress={() => quickStatus(r.roomId, 'CLEANING')} />}
                      </>} />
                  );
                })}
              </RowList>
              <Pager {...roomPager} />
            </>
          )}
        </WCard>
      )}

      {activeTab === 'CLEANING' && (
        <WCard>
          <TableCardHeader icon={isFieldStaff ? undefined : 'brush-outline'} title={isFieldStaff ? undefined : 'Danh sách yêu cầu dọn phòng'} onRefresh={loadData} loading={loading}>
            <SearchField label="Tìm yêu cầu dọn phòng" placeholder={isFieldStaff ? 'Tìm theo số phòng, mã đặt phòng, ghi chú...' : 'Tìm phòng, người dọn, mã đặt phòng, ghi chú...'} value={cleanSearch} onChangeText={setCleanSearch} />
            <SelectField ariaLabel="Lọc trạng thái dọn" icon="funnel-outline" value={cleanFilter} onChange={setCleanFilter} options={CLEAN_STATUS_OPTIONS} />
            <SelectField ariaLabel="Lọc mức ưu tiên" icon="flag-outline" value={cleanPriority} onChange={setCleanPriority} options={cleanPriorityOptions} />
            {!isFieldStaff && <SelectField ariaLabel="Lọc phân công" icon="person-outline" value={cleanAssign} onChange={setCleanAssign} options={cleanAssignOptions} />}
          </TableCardHeader>
          {loading ? <LoadingCard /> : filteredCleaning.length === 0 ? <EmptyState icon="file-tray-outline">Chưa có yêu cầu dọn phòng nào.</EmptyState> : (
            <>
              <RowList>
                {cleanPager.rows.map((c) => {
                  const st = CLEAN_STATUS[c.status] || { label: c.status, tone: 'muted' as Tone };
                  const pr = CLEAN_PRIORITY[c.priority] || CLEAN_PRIORITY.MEDIUM;
                  const busy = updatingId === c.cleaningId;
                  const showActions = c.status === 'AWAITING_INSPECTION' || c.status === 'PENDING' || c.status === 'IN_PROGRESS';
                  return (
                    <RowCard key={c.cleaningId}
                      header={<View><AppText style={s.title}>Phòng {c.roomNumber}</AppText>{!!c.bookingCode && <AppText style={s.hint}>#{c.bookingCode}</AppText>}</View>}
                      lines={[
                        { label: 'Tầng', value: `Tầng ${c.floor || 1}` },
                        { label: 'Người dọn phòng', value: c.assignedToName ? <Badge tone="info">{c.assignedToName}</Badge> : <AppText style={s.italic}>Chưa phân công</AppText> },
                        { label: 'Ưu tiên', value: <Badge tone={pr.tone}>{pr.label}</Badge> },
                        { label: 'Trạng thái', value: <Badge tone={st.tone}>{st.label}</Badge> },
                        { label: 'Thời gian', value: <View style={{ alignItems: 'flex-end' }}><AppText style={s.hint}>Tạo: {formatDateTime(c.requestedAt)}</AppText>{!!c.completedAt && <AppText style={[s.hint, { color: COLORS.success }]}>Xong: {formatDateTime(c.completedAt)}</AppText>}</View> },
                        { label: 'Ghi chú', value: c.note, hide: !c.note },
                      ]}
                      actions={showActions ? <>
                        {c.status === 'AWAITING_INSPECTION' && (isFieldStaff ? <AppText style={s.hint}>Đang chờ kiểm tra</AppText> : (
                          <>
                            <RowAction icon="ribbon-outline" title="Duyệt" disabled={busy} onPress={() => approveCleaning(c)} />
                            <RowAction variant="dangerOutline" icon="arrow-undo-outline" title="Trả lại" disabled={busy} onPress={() => { setRejectTarget(c); setRejectReason(''); }} />
                          </>
                        ))}
                        {(c.status === 'PENDING' || c.status === 'IN_PROGRESS') && (
                          <>
                            {!isFieldStaff && <RowAction variant="outline" icon="person-add-outline" title="Phân công" disabled={busy} onPress={() => openAssign(c)} />}
                            {c.status === 'IN_PROGRESS' && <RowAction icon="checkmark-circle-outline" title="Hoàn tất" disabled={busy} onPress={() => completeCleaning(c)} />}
                            {!isFieldStaff && <RowAction variant="dangerOutline" icon="trash-outline" title="Hủy" disabled={busy} onPress={() => deleteCleaning(c.cleaningId)} />}
                          </>
                        )}
                      </> : undefined} />
                  );
                })}
              </RowList>
              <Pager {...cleanPager} />
            </>
          )}
        </WCard>
      )}

      {/* occupants */}
      <WModal isOpen={detailsOpen} onClose={() => { setDetailsOpen(false); setSelectedRoom(null); setRoomBookings([]); }} icon="people-outline"
        title={`Khách đang lưu trú — Phòng ${selectedRoom?.roomNumber || ''}`} subtitle={selectedRoom ? `${getRoomTypeName(selectedRoom)} · Tầng ${selectedRoom.floor || 1}` : ''}>
        {loadingRB ? <ActivityIndicator color={COLORS.primary} style={{ margin: 24 }} /> : roomBookings.length === 0 ? <EmptyState icon="calendar-outline">Hiện không có khách đang lưu trú tại phòng này.</EmptyState> : (
          <View style={{ gap: 14 }}>
            {roomBookings.map((b) => {
              const bs = BOOKING_STATUS_META[b.status] || { label: b.status || 'Không rõ', tone: 'muted' as Tone };
              return (
                <View key={b.bookingId} style={s.occupant}>
                  <View style={[s.between, { marginBottom: 12 }]}>
                    <View style={{ flex: 1 }}><AppText style={s.title}>{b.customerName || 'Khách chưa cập nhật tên'}</AppText><AppText style={s.hint}>{b.bookingCode}</AppText></View>
                    <Badge tone={bs.tone}>{bs.label}</Badge>
                  </View>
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

      {/* edit room */}
      <WModal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Chỉnh Sửa Phòng" subtitle={`Cập nhật thông tin phòng ${editForm.roomNumber}`} icon="create-outline"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setEditOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={savingRoom ? 'Đang lưu...' : 'Lưu thông tin'} disabled={savingRoom} onPress={saveRoom} /></FooterBtn></>}>
        <WInput label="Số phòng" required value={String(editForm.roomNumber)} onChangeText={(t) => setEditForm({ ...editForm, roomNumber: t })} />
        <View style={{ marginBottom: 16 }}><WLabel required>Hạng phòng</WLabel><SelectField ariaLabel="Hạng phòng" icon="layers-outline" value={editForm.roomTypeId} onChange={(v) => setEditForm({ ...editForm, roomTypeId: v })} options={typeFormOptions} /></View>
        <WInput label="Tầng" keyboardType="numeric" value={String(editForm.floor)} onChangeText={(t) => setEditForm({ ...editForm, floor: t })} />
        <View><WLabel>Trạng thái phòng</WLabel><SelectField ariaLabel="Trạng thái phòng" icon="toggle-outline" value={editForm.status} onChange={(v) => setEditForm({ ...editForm, status: v })} options={STATUS_FORM} /></View>
      </WModal>

      {/* reject */}
      <WModal isOpen={!!rejectTarget} onClose={() => updatingId === null && setRejectTarget(null)} title="Trả lại yêu cầu dọn phòng" icon="arrow-undo-outline"
        subtitle={rejectTarget ? `Phòng ${rejectTarget.roomNumber} · nhân viên sẽ phải dọn lại` : undefined}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" disabled={updatingId !== null} onPress={() => setRejectTarget(null)} /></FooterBtn><FooterBtn><WButton size="sm" title={updatingId !== null ? 'Đang xử lý...' : 'Trả lại'} disabled={updatingId !== null} onPress={rejectCleaning} /></FooterBtn></>}>
        <WInput label="Lý do (tùy chọn)" multiline numberOfLines={3} placeholder="VD: Chưa thay ga giường, nhà tắm còn ướt..." value={rejectReason} onChangeText={setRejectReason} style={{ minHeight: 84 }} />
      </WModal>

      {/* assign cleaning */}
      <WModal isOpen={assignOpen} onClose={closeAssign} title={`Phân công dọn phòng — Phòng ${cleaningTarget?.roomNumber || ''}`} icon="brush-outline"
        subtitle={cleaningTarget ? `Tầng ${cleaningTarget.floor || 1} · Trạng thái: ${cleaningTarget.status || cleaningTarget.roomStatus || 'Đang dọn'}` : undefined}
        footer={<><FooterBtn><WButton variant="outline" title="Đóng" disabled={submittingAssign} onPress={closeAssign} /></FooterBtn><FooterBtn><WButton icon="checkmark-circle-outline" title={submittingAssign ? 'Đang lưu…' : 'Xác nhận phân công'} disabled={submittingAssign || !hkId || housekeepers.length === 0} onPress={confirmAssign} /></FooterBtn></>}>
        {cleaningTarget && (
          <View style={{ gap: 16 }}>
            <View style={s.infoBox}>
              <View><AppText style={s.hint}>Số phòng</AppText><AppText style={s.strong}>Phòng {cleaningTarget.roomNumber}</AppText></View>
              <View><AppText style={s.hint}>Vị trí</AppText><AppText>Tầng {cleaningTarget.floor || 1}</AppText></View>
              <View><AppText style={s.hint}>Trạng thái hiện tại</AppText><AppText>{cleaningTarget.status || cleaningTarget.roomStatus || 'Đang dọn'}</AppText></View>
            </View>
            <View>
              <AppText style={[s.strong, { marginBottom: 6 }]}>Nhân viên buồng phòng (Đang trong ca trực) <AppText style={{ color: COLORS.error }}>*</AppText></AppText>
              {loadingHK ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 10 }}><ActivityIndicator size="small" color={COLORS.primary} /><AppText style={{ color: COLORS.textLight, fontSize: 14 }}>Đang kiểm tra lịch ca trực của nhân viên buồng phòng...</AppText></View>
                : housekeepers.length === 0 ? (
                  <View style={s.warnBox}><Ionicons name="warning" size={16} color={COLORS.warning} /><AppText style={{ flex: 1, fontSize: 13, color: '#7d5700' }}><AppText style={s.strong}>Không có nhân viên trong ca trực:</AppText> Hiện tại không có nhân viên buồng phòng nào có lịch trực hoạt động theo ca. Vui lòng xếp ca trực tại mục <AppText style={s.strong}>Quản lý Lịch làm việc</AppText> trước khi phân công.</AppText></View>
                ) : <SelectField ariaLabel="Chọn nhân viên buồng phòng có ca trực" icon="person-outline" value={hkId} onChange={setHkId} options={hkOptions} />}
            </View>
            <View><WLabel>Mức độ ưu tiên</WLabel><SelectField ariaLabel="Mức độ ưu tiên" icon="flag-outline" value={assignPriority} onChange={setAssignPriority} options={PRIORITY_OPTIONS} /></View>
            <WInput label="Ghi chú dọn phòng (tùy chọn)" multiline numberOfLines={2} placeholder="Ví dụ: Thay toàn bộ ga giường, bổ sung khăn tắm, khách check-in sớm..." value={assignNote} onChangeText={setAssignNote} />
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
  italic: { fontSize: 12, color: COLORS.textMuted, fontStyle: 'italic' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  occupant: { padding: 14, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  strong: { fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.text },
  infoBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: RADIUS.sm },
  warnBox: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: COLORS.warningBackground, borderRadius: RADIUS.md, borderLeftWidth: 4, borderLeftColor: COLORS.warning },
});
