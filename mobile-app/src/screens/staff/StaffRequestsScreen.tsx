// Port of web StaffRequestsPage.jsx (mobile view).
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { SearchField, WButton, WCard } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge, ServiceStatusBadge, VioletBadge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDateTime, formatVND } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import { SERVICE_STATUS_LABEL } from '../../utils/labels';
import { confirmAction } from '../../utils/confirm';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'PENDING', label: SERVICE_STATUS_LABEL.PENDING },
  { value: 'DELIVERING', label: SERVICE_STATUS_LABEL.DELIVERING },
  { value: 'COMPLETED', label: SERVICE_STATUS_LABEL.COMPLETED },
  { value: 'CANCELED', label: SERVICE_STATUS_LABEL.CANCELED },
];
const CLOSED = ['COMPLETED', 'CANCELED', 'CANCELLED'];
const getRequestTime = (r: any) => r?.requestedAt ?? r?.reqTime ?? r?.req_time ?? r?.requestTime ?? null;

const isLoyaltyBenefitRequest = (r: any): boolean | null => {
  if (r?.isLoyaltyBenefit === true || r?.loyaltyBenefit === true || r?.freeByLoyalty === true) return true;
  const marker = [r?.benefitType, r?.requestType, r?.serviceSource, r?.source, r?.benefitCode].filter(Boolean).join(' ').toUpperCase();
  if (marker.includes('LOYALTY') || marker.includes('TIER_BENEFIT') || r?.benefitRedemptionId || r?.tierBenefitId || r?.loyaltyBenefitId) return true;
  if (r?.isLoyaltyBenefit === false || r?.loyaltyBenefit === false || marker.includes('NORMAL') || marker.includes('REGULAR') || marker.includes('STANDARD')) return false;
  return null;
};
const typeLabel = (l: boolean | null) => (l === true ? 'Ưu đãi hội viên' : l === false ? 'Dịch vụ thường' : 'Chưa xác định');
const sortNewest = (items: any[]) => [...items].sort((a, b) => (Date.parse(getRequestTime(b) || '') || 0) - (Date.parse(getRequestTime(a) || '') || 0));

export default function StaffRequestsScreen() {
  const user = useAuthStore((st) => st.user);
  const canManage = hasRole(user?.role, ['RECEPTIONIST', 'MANAGER', 'ADMIN']);
  const isServiceStaff = hasRole(user?.role, ['SERVICE_STAFF']);
  const [requests, setRequests] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [assignment, setAssignment] = useState('ALL');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<any>(null);
  const [completeTarget, setCompleteTarget] = useState<any>(null);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [targetRequest, setTargetRequest] = useState<any>(null);
  const [serviceStaff, setServiceStaff] = useState<{ id: string; name: string }[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [submittingAssign, setSubmittingAssign] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await apiCall(`/api/staff/service-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`);
      const items = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      setRequests(sortNewest(items));
    } catch (e: any) {
      setRequests([]);
      addToast(e.message || 'Không thể tải yêu cầu dịch vụ.', 'error');
    } finally { setLoading(false); }
  }, [status]);
  useEffect(() => { loadRequests(); }, [loadRequests]);

  const updateRequest = async (request: any, action: string) => {
    setWorkingId(request.serviceRequestId);
    try {
      const res = await apiCall(`/api/staff/service-requests/${request.serviceRequestId}/${action}`, { method: 'POST' });
      if (res?.success) {
        const messages: Record<string, string> = { assign: 'Đã tiếp nhận yêu cầu, trạng thái chuyển sang Đang giao!', complete: 'Đã hoàn tất yêu cầu dịch vụ!', cancel: 'Đã hủy yêu cầu dịch vụ.' };
        addToast(messages[action] || 'Cập nhật thành công.', 'success');
        await loadRequests();
      }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật yêu cầu.', 'error'); }
    finally { setWorkingId(null); }
  };
  const confirmComplete = async () => { if (!completeTarget) return; await updateRequest(completeTarget, 'complete'); setCompleteTarget(null); };

  const openAssign = async (request: any) => {
    setTargetRequest(request);
    setSelectedStaffId(request.assignedToId ? String(request.assignedToId) : '');
    setAssignOpen(true);
    setLoadingStaff(true);
    try {
      const res = await apiCall('/api/staff/available-in-shift?roleCode=ROLE_SERVICE_STAFF', { silentError: true });
      const list: any[] = res?.success && Array.isArray(res.data) ? res.data : [];
      const formatted = list.map((item) => {
        const id = item.accountId ?? item.id;
        const name = item.fullName || item.username || `Nhân viên #${id}`;
        const start = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : '';
        const end = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : '';
        const timeStr = start && end ? ` (${start} - ${end})` : '';
        return { id: String(id), name: `${name}${item.shiftName ? ` — ${item.shiftName}${timeStr}` : ''}` };
      });
      setServiceStaff(formatted);
      if (formatted.length > 0 && !request.assignedToId) setSelectedStaffId(formatted[0].id);
    } catch { setServiceStaff([]); }
    finally { setLoadingStaff(false); }
  };
  const closeAssign = () => { setAssignOpen(false); setTargetRequest(null); setSelectedStaffId(''); };
  const confirmAssign = async () => {
    if (!targetRequest || !selectedStaffId) { addToast('Vui lòng chọn nhân viên phục vụ.', 'warning'); return; }
    setSubmittingAssign(true);
    try {
      const res = await apiCall(`/api/staff/service-requests/${targetRequest.serviceRequestId}/assign?staffId=${encodeURIComponent(selectedStaffId)}`, { method: 'POST' });
      if (res?.success) { addToast('Đã phân công nhân viên phục vụ thành công! (Trạng thái: Đang giao)', 'success'); closeAssign(); await loadRequests(); }
    } catch (e: any) { addToast(e.message || 'Không thể phân công nhân viên.', 'error'); }
    finally { setSubmittingAssign(false); }
  };

  const staffOptions = [
    { value: '', label: loadingStaff ? 'Đang tải nhân viên trong ca trực…' : serviceStaff.length ? 'Chọn nhân viên phục vụ có ca trực' : 'Không có nhân viên trong ca trực' },
    ...serviceStaff.map((s) => ({ value: s.id, label: s.name })),
  ];
  const filtered = requests.filter((r) => {
    const q = search.trim().toLowerCase();
    if (q && !`${r.roomNumber || ''} ${r.serviceName || ''} ${r.customerName || ''} ${r.bookingCode || ''} ${r.note || ''} ${r.assignedToStaff || ''}`.toLowerCase().includes(q)) return false;
    if (assignment === 'UNASSIGNED' && (r.assignedToId || r.assignedToStaff)) return false;
    if (assignment === 'ASSIGNED' && !(r.assignedToId || r.assignedToStaff)) return false;
    return true;
  });
  const ASSIGNMENT_OPTIONS = [{ value: 'ALL', label: 'Mọi phân công' }, { value: 'UNASSIGNED', label: 'Chưa có người nhận' }, { value: 'ASSIGNED', label: 'Đã có người nhận' }];
  const pager = usePaged(filtered, 5);
  const busy = workingId !== null;

  return (
    <PortalPage onRefresh={loadRequests}>
      <PageTitle title="Yêu cầu dịch vụ" subtitle="Tiếp nhận, xử lý và hoàn tất các yêu cầu từ khách lưu trú." divider={false} />
      <WCard>
        <TableCardHeader onRefresh={loadRequests} loading={loading}>
          <SearchField label="Tìm yêu cầu dịch vụ" placeholder="Tìm theo phòng, dịch vụ, khách, mã đặt phòng..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
          {!isServiceStaff && <SelectField ariaLabel="Lọc phân công" icon="person-outline" value={assignment} onChange={setAssignment} options={ASSIGNMENT_OPTIONS} />}
        </TableCardHeader>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="file-tray-outline">Không có yêu cầu dịch vụ phù hợp.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((r, i) => {
                const loyalty = isLoyaltyBenefitRequest(r);
                return (
                  <RowCard key={r.serviceRequestId ?? i}
                    header={<View><AppText onPress={() => setEditTarget(r)} style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{r.serviceName || 'Yêu cầu dịch vụ'}</AppText>{!!r.note && <AppText style={s.note}>{r.note}</AppText>}</View>}
                    lines={[
                      { label: 'Loại dịch vụ', value: loyalty === true ? <Badge tone="info">Ưu đãi hội viên</Badge> : loyalty === false ? <VioletBadge>Dịch vụ thường</VioletBadge> : <Badge tone="muted">Chưa xác định</Badge> },
                      { label: 'Khách', value: r.customerName || '—' },
                      { label: 'Phòng', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold }}>{r.roomNumber ? `Phòng ${r.roomNumber}` : '—'}</AppText>{!!r.bookingCode && <AppText style={s.small}>{`#${r.bookingCode}`}</AppText>}</View> },
                      { label: 'Số lượng', value: String(r.quantity || 1) },
                      { label: 'Thành tiền', value: <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: loyalty === true ? COLORS.success : COLORS.text, textAlign: 'right' }}>{loyalty === true ? 'Miễn phí' : formatVND(r.feeAmount || 0)}</AppText> },
                      { label: 'Người phục vụ', value: r.assignedToStaff ? <Badge tone="info">{r.assignedToStaff}</Badge> : <AppText style={s.italic}>Chưa phân công</AppText> },
                      { label: 'Yêu cầu lúc', value: formatDateTime(getRequestTime(r)) },
                      { label: 'Trạng thái', value: <ServiceStatusBadge status={r.status} /> },
                    ]}
                    actions={<>
                      {isServiceStaff && r.status === 'PENDING' && !r.assignedToStaff && <RowAction variant="primary" icon="hand-left-outline" title="Nhận việc" disabled={busy} onPress={() => updateRequest(r, 'claim')} />}
                      {canManage && r.status === 'PENDING' && <RowAction icon="person-add-outline" title="Phân công" disabled={busy} onPress={() => openAssign(r)} />}
                      {(r.status === 'DELIVERING' || r.status === 'IN_PROGRESS') && (
                        <>
                          <RowAction icon="checkmark-circle-outline" title={workingId === r.serviceRequestId ? 'Đang xử lý…' : 'Hoàn tất'} disabled={busy} onPress={() => setCompleteTarget(r)} />
                          {canManage && <RowAction variant="outline" icon="swap-horizontal" title="Đổi" disabled={busy} onPress={() => openAssign(r)} />}
                        </>
                      )}
                      {canManage && !['CANCELED', 'CANCELLED', 'COMPLETED'].includes(r.status) && (
                        <RowAction variant="dangerOutline" icon="close-circle-outline" title="Hủy" disabled={busy} onPress={async () => { if (await confirmAction('Xác nhận hủy yêu cầu dịch vụ này?')) updateRequest(r, 'cancel'); }} />
                      )}
                      <RowAction variant="outline" title="Chi tiết" onPress={() => setEditTarget(r)} />
                    </>} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      {/* complete */}
      <WModal isOpen={!!completeTarget} onClose={() => !busy && setCompleteTarget(null)} title="Xác nhận hoàn tất" icon="checkmark-circle-outline"
        subtitle={completeTarget ? `${completeTarget.serviceName || 'Yêu cầu dịch vụ'}${completeTarget.roomNumber ? ` · Phòng ${completeTarget.roomNumber}` : ''}` : undefined}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" disabled={busy} onPress={() => setCompleteTarget(null)} /></FooterBtn><FooterBtn><WButton size="sm" title={busy ? 'Đang xử lý...' : 'Xác nhận hoàn tất'} disabled={busy} onPress={confirmComplete} /></FooterBtn></>}>
        {completeTarget && (
          <View style={{ gap: 16 }}>
            <AppText style={{ fontSize: 13 }}>Xác nhận bạn đã giao <AppText style={s.strong}>{completeTarget.serviceName || 'dịch vụ'}</AppText>{completeTarget.quantity > 1 ? ` (x${completeTarget.quantity})` : ''} tới <AppText style={s.strong}>{completeTarget.roomNumber ? `phòng ${completeTarget.roomNumber}` : 'khách'}</AppText>?</AppText>
            <AppText style={{ fontSize: 13, color: COLORS.textLight }}>Yêu cầu sẽ chuyển sang trạng thái Hoàn tất và được tính vào hóa đơn của khách.</AppText>
          </View>
        )}
      </WModal>

      {/* details */}
      <WModal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title={`Yêu cầu dịch vụ #${editTarget?.serviceRequestId || ''}`} icon="notifications-outline"
        subtitle={editTarget ? `${editTarget.serviceName || 'Yêu cầu dịch vụ'}${editTarget.roomNumber ? ` · Phòng ${editTarget.roomNumber}` : ''}` : undefined}
        headerExtra={editTarget ? <ServiceStatusBadge status={editTarget.status} /> : null}
        footer={<FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setEditTarget(null)} /></FooterBtn>}>
        {editTarget && (() => {
          const l = isLoyaltyBenefitRequest(editTarget);
          const rows: [string, string][] = [
            ['Dịch vụ', editTarget.serviceName || '—'], ['Loại dịch vụ', typeLabel(l)], ['Khách', editTarget.customerName || '—'],
            ['Phòng', editTarget.roomNumber ? `Phòng ${editTarget.roomNumber}` : '—'], ['Mã đặt phòng', editTarget.bookingCode ? `#${editTarget.bookingCode}` : '—'],
            ['Số lượng', String(editTarget.quantity || 1)], ['Thành tiền', l === true ? 'Miễn phí' : formatVND(editTarget.feeAmount || 0)],
            ['Người phục vụ', editTarget.assignedToStaff || 'Chưa phân công'], ['Yêu cầu lúc', getRequestTime(editTarget) ? formatDateTime(getRequestTime(editTarget)) : '—'],
          ];
          return (
            <View style={{ gap: 16 }}>
              <View style={s.detailGrid}>{rows.map(([label, value]) => <View key={label} style={{ width: '47%', flexGrow: 1 }}><AppText style={s.small}>{label}</AppText><AppText style={s.strong}>{value}</AppText></View>)}</View>
              <View><AppText style={s.small}>Ghi chú</AppText><AppText style={{ fontSize: 13, marginTop: 2 }}>{editTarget.note || '—'}</AppText></View>
            </View>
          );
        })()}
      </WModal>

      {/* assign */}
      <WModal isOpen={assignOpen} onClose={closeAssign} title={`Phân công phục vụ — Yêu cầu #${targetRequest?.serviceRequestId || ''}`} icon="notifications-outline"
        subtitle={targetRequest ? `${targetRequest.serviceName} · ${targetRequest.roomNumber ? `Phòng ${targetRequest.roomNumber}` : ''}` : undefined}
        footer={<><FooterBtn><WButton variant="outline" title="Đóng" disabled={submittingAssign} onPress={closeAssign} /></FooterBtn><FooterBtn><WButton icon="checkmark-circle-outline" title={submittingAssign ? 'Đang lưu…' : 'Xác nhận phân công'} disabled={submittingAssign || !selectedStaffId || serviceStaff.length === 0} onPress={confirmAssign} /></FooterBtn></>}>
        {targetRequest && (
          <View style={{ gap: 16 }}>
            <View style={s.infoBox}>
              <Info label="Dịch vụ" value={`${targetRequest.serviceName} (SL: ${targetRequest.quantity || 1})`} />
              <Info label="Phòng / Đặt phòng" value={`${targetRequest.roomNumber ? `Phòng ${targetRequest.roomNumber}` : '—'}${targetRequest.bookingCode ? ` (${targetRequest.bookingCode})` : ''}`} />
              <Info label="Khách hàng" value={targetRequest.customerName || '—'} />
              <Info label="Loại dịch vụ" value={typeLabel(isLoyaltyBenefitRequest(targetRequest))} />
              <Info label="Thành tiền" value={isLoyaltyBenefitRequest(targetRequest) === true ? 'Miễn phí' : formatVND(targetRequest.feeAmount || 0)} color={isLoyaltyBenefitRequest(targetRequest) === true ? COLORS.success : COLORS.primary} />
              {!!targetRequest.note && <View><AppText style={s.small}>Ghi chú của khách</AppText><AppText style={{ fontStyle: 'italic', color: COLORS.textMuted }}>{targetRequest.note}</AppText></View>}
            </View>
            <View>
              <AppText style={[s.strong, { marginBottom: 6 }]}>Nhân viên phục vụ (Đang trong ca trực) <AppText style={{ color: COLORS.error }}>*</AppText></AppText>
              {loadingStaff ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }}><ActivityIndicator size="small" color={COLORS.primary} /><AppText style={{ color: COLORS.textLight, fontSize: 14 }}>Đang kiểm tra lịch ca trực của nhân viên...</AppText></View>
              ) : serviceStaff.length === 0 ? (
                <View style={s.warnBox}>
                  <Ionicons name="warning" size={16} color={COLORS.warning} />
                  <AppText style={{ flex: 1, fontSize: 13, color: '#7d5700' }}><AppText style={s.strong}>Không có nhân viên trong ca trực:</AppText> Hiện tại không có nhân viên phục vụ dịch vụ nào có lịch trực hoạt động theo ca. Vui lòng xếp ca trực tại mục <AppText style={s.strong}>Quản lý Lịch làm việc</AppText> trước khi phân công.</AppText>
                </View>
              ) : (
                <SelectField ariaLabel="Chọn nhân viên phục vụ có ca trực" icon="person-outline" value={selectedStaffId} onChange={setSelectedStaffId} options={staffOptions} />
              )}
            </View>
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

const Cell = ({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) => (
  <View style={{ width: '47%', flexGrow: 1 }}>
    <AppText style={s.small}>{label}</AppText>
    <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: color || COLORS.text }}>{value}</AppText>
    {sub ? <AppText style={s.small}>{sub}</AppText> : null}
  </View>
);
const Info = ({ label, value, color }: { label: string; value: string; color?: string }) => (
  <View><AppText style={s.small}>{label}</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: color || COLORS.text }}>{value}</AppText></View>
);

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  note: { fontSize: 12, color: COLORS.textLight, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 },
  italic: { fontSize: 12, color: COLORS.textMuted, fontStyle: 'italic' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  small: { fontSize: 12, color: COLORS.textMuted },
  strong: { fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.text },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  infoBox: { gap: 12, padding: 14, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: RADIUS.sm },
  warnBox: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: COLORS.warningBackground, borderRadius: RADIUS.md, borderLeftWidth: 4, borderLeftColor: COLORS.warning },
});
