// Port of web PortalOverviewPage.jsx (staff "Hoạt động hôm nay" + admin "Tổng quan"), mobile view.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import { Badge } from '../../components/ui/Badge';
import { AlertBox, CardBody, EmptyState, LoadingCard, OvLink, PageTitle, PortalPage, Pager, TableCard, ToolbarTitle, usePaged, TitleAction } from '../../components/ui/PortalUI';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDate } from '../../services/portalApi';
import { hasRole as roleIn } from '../../utils/roles';
import { COLORS, FONTS } from '../../utils/constants';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const ROOM_STATUS: Record<string, { label: string; color: string }> = {
  AVAILABLE: { label: 'Sẵn sàng', color: COLORS.success }, VACANT: { label: 'Sẵn sàng', color: COLORS.success },
  OCCUPIED: { label: 'Có khách', color: COLORS.error }, CLEANING: { label: 'Đang dọn', color: COLORS.warning },
  MAINTENANCE: { label: 'Bảo trì', color: COLORS.textMuted }, RESERVED: { label: 'Đã đặt', color: COLORS.info },
  OUT_OF_SERVICE: { label: 'Ngừng sử dụng', color: COLORS.textLight },
};
const BOOKING_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning' }, CONFIRMED: { label: 'Đã xác nhận', tone: 'success' }, CHECKED_IN: { label: 'Đang lưu trú', tone: 'info' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted' }, CANCELED: { label: 'Đã hủy', tone: 'error' }, EXPIRED: { label: 'Hết hạn', tone: 'muted' },
};
const TASK_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Chờ xử lý', tone: 'warning' }, OPEN: { label: 'Chờ xử lý', tone: 'warning' }, IN_PROGRESS: { label: 'Đang xử lý', tone: 'info' },
  DELIVERING: { label: 'Đang giao', tone: 'info' }, DONE: { label: 'Đã sửa xong', tone: 'primary' }, COMPLETED: { label: 'Hoàn tất', tone: 'success' },
  CONFIRMED: { label: 'Đã nghiệm thu', tone: 'success' }, CANCELED: { label: 'Đã hủy', tone: 'muted' }, CANCELLED: { label: 'Đã hủy', tone: 'muted' },
};
const PRIORITY_META: Record<string, { label: string; tone: Tone }> = {
  URGENT: { label: 'Khẩn cấp', tone: 'error' }, HIGH: { label: 'Cao', tone: 'error' }, MEDIUM: { label: 'Trung bình', tone: 'warning' },
  NORMAL: { label: 'Bình thường', tone: 'info' }, LOW: { label: 'Thấp', tone: 'muted' },
};
const TASK_TYPE_META: Record<string, { label: string; tone: Tone; icon: any; route: string }> = {
  cleaning: { label: 'Dọn phòng', tone: 'info', icon: 'sparkles-outline', route: 'StaffRooms' },
  maintenance: { label: 'Bảo trì', tone: 'warning', icon: 'construct-outline', route: 'StaffMaintenance' },
  service: { label: 'Dịch vụ', tone: 'primary', icon: 'notifications-outline', route: 'StaffRequests' },
};
const PRIORITY_ORDER: Record<string, number> = { URGENT: 1, HIGH: 2, MEDIUM: 3, NORMAL: 3, LOW: 4 };
const localISODate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function PortalOverviewScreen({ type }: { type: 'staff' | 'admin' }) {
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  const has = (roles: string[]) => roleIn(user?.role, roles);
  const [rooms, setRooms] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [taskFilter, setTaskFilter] = useState<'MY_TASKS' | 'ALL'>('MY_TASKS');
  const [shift, setShift] = useState<any>(null);
  const [shiftChecked, setShiftChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const today = localISODate();
  const dateLabel = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

  const load = async () => {
    const res = await Promise.all([
      apiCall('/api/admin/rooms', { silentError: true }),
      has(['RECEPTIONIST', 'MANAGER', 'ADMIN']) ? apiCall('/api/staff/bookings', { silentError: true }) : Promise.resolve(null),
      has(['SERVICE_STAFF', 'RECEPTIONIST', 'MANAGER', 'ADMIN']) ? apiCall('/api/staff/service-requests', { silentError: true }) : Promise.resolve(null),
      has(['MAINTENANCE', 'HOUSEKEEPING', 'RECEPTIONIST', 'MANAGER', 'ADMIN']) ? apiCall('/api/staff/maintenance/requests', { silentError: true }) : Promise.resolve(null),
      has(['HOUSEKEEPING', 'RECEPTIONIST', 'MANAGER', 'ADMIN']) ? apiCall('/api/staff/room-cleaning', { silentError: true }) : Promise.resolve(null),
      type === 'staff' && has(['RECEPTIONIST', 'MANAGER', 'ADMIN']) ? apiCall('/api/staff/cashier-shifts/me', { silentError: true }) : Promise.resolve(null),
    ]);
    const value = (i: number) => (res[i]?.success ? res[i]!.data : []);
    const list = (i: number): any[] => { const d = value(i); return Array.isArray(d) ? d : []; };
    setRooms(list(0));
    setBookings(list(1));
    const serviceTasks = list(2).map((t) => ({ ...t, taskType: 'service', uniqueKey: `service-${t.serviceRequestId}`, title: t.serviceName || t.note || 'Yêu cầu dịch vụ phòng', assignedStaff: t.assignedToStaff, assignedStaffId: t.assignedToId, priority: 'NORMAL' }));
    const maintenanceTasks = list(3).map((t) => ({ ...t, taskType: 'maintenance', uniqueKey: `maint-${t.requestId}`, title: t.title || (t.equipmentName ? `Bảo trì thiết bị: ${t.equipmentName}` : `Bảo trì phòng ${t.roomNumber}`), assignedStaff: t.assignedToStaff, assignedStaffId: null, priority: t.priority || 'MEDIUM' }));
    const cleaningTasks = list(4).map((t) => ({ ...t, taskType: 'cleaning', uniqueKey: `clean-${t.cleaningId}`, title: t.note ? `Dọn phòng: ${t.note}` : `Dọn phòng ${t.roomNumber}`, assignedStaff: t.assignedToName, assignedStaffId: t.assignedToId, priority: t.priority || 'MEDIUM' }));
    setTasks([...cleaningTasks, ...maintenanceTasks, ...serviceTasks]);
    setShift(res[5]?.success ? res[5]!.data : null);
    setShiftChecked(type === 'staff' && has(['RECEPTIONIST', 'MANAGER', 'ADMIN']));
    setLoading(false);
  };
  useEffect(() => { load(); }, [type]);

  const isAssignedToMe = (task: any) => {
    if (!user) return false;
    const myName = (user.fullName || '').trim().toLowerCase();
    const myUsername = (user.username || '').trim().toLowerCase();
    const myId = user.accountId || user.id;
    if (task.assignedStaffId && myId && task.assignedStaffId === myId) return true;
    if (task.assignedStaff) { const s = String(task.assignedStaff).trim().toLowerCase(); if (s === myName || s === myUsername) return true; }
    return false;
  };

  const arrivals = bookings.filter((b) => String(b.checkInDate).slice(0, 10) === today && b.status !== 'CANCELED');
  const activeTasks = tasks.filter((t) => !['COMPLETED', 'CONFIRMED', 'CANCELED', 'CANCELLED', 'DONE'].includes((t.status || '').toUpperCase()));
  const myActiveTasks = activeTasks.filter(isAssignedToMe);
  const isFieldStaff = has(['HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF']) && !has(['ADMIN', 'MANAGER']);
  const displayedTasks = taskFilter === 'MY_TASKS' && (myActiveTasks.length > 0 || isFieldStaff) ? [...myActiveTasks] : [...activeTasks];
  displayedTasks.sort((a, b) => {
    const aMe = isAssignedToMe(a) ? 0 : 1, bMe = isAssignedToMe(b) ? 0 : 1;
    if (aMe !== bMe) return aMe - bMe;
    const aPri = PRIORITY_ORDER[a.priority?.toUpperCase()] || 3, bPri = PRIORITY_ORDER[b.priority?.toUpperCase()] || 3;
    if (aPri !== bPri) return aPri - bPri;
    return (b.id || 0) - (a.id || 0);
  });
  const statusCounts = rooms.reduce((acc: Record<string, number>, r) => { const s = r.status || 'UNKNOWN'; acc[s] = (acc[s] || 0) + 1; return acc; }, {});
  const isAdmin = type === 'admin';
  const tableRows = isAdmin ? bookings.slice(0, 6) : arrivals.slice(0, 6);
  const shiftOpen = shift?.status === 'OPEN';
  const bookingPager = usePaged(tableRows, 5);
  const taskPager = usePaged(displayedTasks, 6);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle title={isAdmin ? 'Tổng quan' : 'Hoạt động hôm nay'} subtitle={isAdmin ? 'Số liệu được tổng hợp từ tình trạng phòng và đặt phòng hiện tại.' : dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)} divider={false}>
        {type === 'staff' && <TitleAction icon="calendar-outline" title="Xem đặt phòng" onPress={() => nav.navigate('StaffBookings')} />}
      </PageTitle>

      {type === 'staff' && shiftChecked && (
        <AlertBox tone={shiftOpen ? 'success' : 'warning'} icon={shiftOpen ? 'checkmark-circle' : 'warning'} linkLabel={shiftOpen ? 'Chi tiết ca →' : 'Mở ca →'} onLink={() => nav.navigate('StaffShifts')}>
          {shiftOpen ? `Ca thu ngân đang hoạt động, bắt đầu lúc ${String(shift.startTime).slice(11, 16)}.` : 'Ca thu ngân chưa mở. Hãy mở ca trước khi nhận thanh toán.'}
        </AlertBox>
      )}

      <View style={{ gap: 24 }}>
        <WCard>
          <ToolbarTitle icon="document-text-outline" title={isAdmin ? 'Đặt phòng gần đây' : 'Khách đến hôm nay'} right={<OvLink onPress={() => nav.navigate('StaffBookings')}>Xem tất cả →</OvLink>} />
          {loading ? <LoadingCard /> : tableRows.length === 0 ? (
            <EmptyState icon="calendar-outline">{bookings.length === 0 ? 'Chưa có dữ liệu đặt phòng cho vai trò hiện tại.' : 'Hôm nay chưa có khách đến.'}</EmptyState>
          ) : (
            <>
              {bookingPager.rows.map((b, i) => {
                const meta = BOOKING_STATUS[b.status] || { label: b.status, tone: 'muted' as Tone };
                return (
                  <TableCard key={b.bookingCode} last={i === bookingPager.rows.length - 1}>
                    <View style={s.rowBetween}>
                      <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{b.bookingCode}</AppText>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </View>
                    <AppText style={s.line}>{b.customerName}</AppText>
                    <AppText style={s.sub}>{b.roomType?.typeName || b.roomNumber || '—'}</AppText>
                    <AppText style={s.sub}>{formatDate(b.checkInDate)} – {formatDate(b.checkOutDate)}</AppText>
                  </TableCard>
                );
              })}
              <Pager {...bookingPager} />
            </>
          )}
        </WCard>

        <WCard>
          <ToolbarTitle icon="grid-outline" title="Tình trạng phòng" />
          {loading ? <LoadingCard /> : rooms.length === 0 ? <EmptyState icon="lock-closed-outline">Chưa có dữ liệu phòng.</EmptyState> : (
            <View>
              {Object.entries(statusCounts).map(([status, count], i, arr) => (
                <View key={status} style={[s.roomRow, i < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
                  <View style={[s.dot, { backgroundColor: ROOM_STATUS[status]?.color || COLORS.border }]} />
                  <AppText style={{ flex: 1, color: COLORS.textLight, fontSize: 14 }}>{ROOM_STATUS[status]?.label || status}</AppText>
                  <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14 }}>{count as number}</AppText>
                </View>
              ))}
            </View>
          )}
        </WCard>

        {type === 'staff' && (
          <WCard>
            <ToolbarTitle icon="flag" title="Công việc ưu tiên" right={myActiveTasks.length > 0 ? <Badge tone="primary">{`${myActiveTasks.length} việc được gán cho bạn`}</Badge> : undefined} />
            {activeTasks.length > 0 && (
              <View style={{ flexDirection: 'row', gap: 6, padding: 16, paddingBottom: 0 }}>
                <WButton fullWidth={false} style={{ flex: 1 }} size="sm" variant={taskFilter === 'MY_TASKS' ? 'primary' : 'outline'} icon="person-outline" title={`Việc của tôi (${myActiveTasks.length})`} onPress={() => setTaskFilter('MY_TASKS')} />
                <WButton fullWidth={false} style={{ flex: 1 }} size="sm" variant={taskFilter === 'ALL' ? 'primary' : 'outline'} icon="list-outline" title={`Tất cả (${activeTasks.length})`} onPress={() => setTaskFilter('ALL')} />
              </View>
            )}
            {loading ? <LoadingCard /> : displayedTasks.length === 0 ? (
              <EmptyState icon="checkmark-circle-outline">{taskFilter === 'MY_TASKS' ? 'Bạn hiện không có công việc dọn phòng hoặc bảo trì nào đang chờ xử lý.' : 'Không có công việc ưu tiên nào cần xử lý lúc này.'}</EmptyState>
            ) : (
              <>
                {taskPager.rows.map((task, i) => {
                  const meta = TASK_STATUS[task.status] || { label: task.status, tone: 'muted' as Tone };
                  const tm = TASK_TYPE_META[task.taskType] || { label: task.taskType, tone: 'info' as Tone, icon: 'pricetag-outline', route: 'StaffOverview' };
                  const pm = PRIORITY_META[task.priority?.toUpperCase()] || { label: task.priority || 'Bình thường', tone: 'muted' as Tone };
                  const mine = isAssignedToMe(task);
                  return (
                    <View key={task.uniqueKey} style={mine ? { backgroundColor: 'rgba(2,132,199,0.04)' } : undefined}>
                      <TableCard last={i === taskPager.rows.length - 1}>
                        <AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>{task.title}</AppText>
                        {!!task.description && task.description !== task.title && <AppText style={s.sub}>{task.description}</AppText>}
                        <AppText style={[s.line, { fontFamily: FONTS.family.bodyBold }]}>Phòng {task.roomNumber || '—'}</AppText>
                        <View style={s.badges}>
                          <Badge tone={tm.tone}>{tm.label}</Badge>
                          <Badge tone={pm.tone}>{pm.label}</Badge>
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </View>
                        <View style={[s.rowBetween, { marginTop: 10 }]}>
                          {mine ? <Badge tone="primary">Bạn phụ trách</Badge> : <AppText style={s.sub}>{task.assignedStaff || 'Chưa phân công'}</AppText>}
                          <WButton size="sm" variant="outline" fullWidth={false} iconRight="arrow-forward" title="Xem" onPress={() => nav.navigate(tm.route)} />
                        </View>
                      </TableCard>
                    </View>
                  );
                })}
                <Pager {...taskPager} />
              </>
            )}
          </WCard>
        )}
      </View>
    </PortalPage>
  );
}

const s = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  line: { marginTop: 6, fontSize: FONTS.sizes.sm, color: COLORS.text },
  sub: { marginTop: 2, fontSize: 12, color: COLORS.textMuted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  roomRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 20 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
