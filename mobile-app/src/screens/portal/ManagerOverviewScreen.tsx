// Port of web pages/portal/ManagerOverview.jsx (mobile view): tabbed admin analytics.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WCard } from '../../components/ui/WebUI';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, OvLink, PageTitle, PortalPage, RowCard, RowList, TabCard, TableCardHeader, TaskRow, TitleAction } from '../../components/ui/PortalUI';
import { BOOKING_STATUS, BarList, CardNote, ColumnChart, Donut, EQUIPMENT_STATUS, Kpi, KpiStrip, Legend, ROLE_SHORT, ROOM_STATUS, TASK_TYPE_META, addDays, compactVND, dayKey, formatHours, hhmm, hoursSince, localISODate, priorityRank, settledList, shortDay, toTime } from '../../components/ui/OverviewParts';
import { apiCall, formatDate, formatVND } from '../../services/portalApi';
import { COLORS, FONTS } from '../../utils/constants';

const TABS = [
  { value: 'summary', label: 'Tổng quan', icon: 'speedometer-outline' as const },
  { value: 'bookings', label: 'Đặt phòng', icon: 'calendar-outline' as const },
  { value: 'ops', label: 'Phòng & vận hành', icon: 'enter-outline' as const },
  { value: 'staff', label: 'Nhân sự & ca', icon: 'people-outline' as const },
  { value: 'money', label: 'Doanh thu & hội viên', icon: 'cash-outline' as const },
];
const SLA_HOURS: Record<string, number> = { service: 1, cleaning: 3, maintenance: 24 };
const ALIVE_BOOKING = ['PENDING_DEPOSIT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'];
const STAYING_BOOKING = ['PENDING_DEPOSIT', 'CONFIRMED', 'CHECKED_IN'];
const STAFF_ROLES = ['RECEPTIONIST', 'HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF'];
const normRole = (r: any) => String(r || '').replace('ROLE_', '');
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const sum = (arr: any[], fn: (x: any) => any) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
const ROUTE: Record<string, string> = { '/admin/rooms': 'AdminRooms', '/staff/bookings': 'StaffBookings', '/admin/reports': 'AdminReports', '/admin/equipment': 'AdminEquipment', '/admin/schedules': 'AdminSchedules', '/staff/shifts': 'StaffShifts', '/staff/maintenance': 'StaffMaintenance', '/staff/rooms': 'StaffRooms', '/staff/requests': 'StaffRequests', '/admin/vouchers': 'AdminVouchers', '/admin/loyalty': 'AdminLoyalty' };
const WEB_TO_RN = (to: string) => ROUTE[to] || 'AdminOverview';
const TASK_LINK: Record<string, string> = { cleaning: '/staff/rooms', maintenance: '/staff/maintenance', service: '/staff/requests' };

const normalizeTasks = ({ maintenance, cleaning, service }: any) => [
  ...maintenance.map((t: any) => ({ type: 'maintenance', key: `m${t.requestId}`, status: String(t.status || '').toUpperCase(), priority: t.priority || 'MEDIUM', room: t.roomNumber, title: t.title || t.equipmentName || 'Sự cố', assignee: t.assignedToStaff, since: t.reportedAt, started: t.startedAt, done: t.completedAt, awaiting: String(t.status).toUpperCase() === 'DONE' })),
  ...cleaning.map((t: any) => ({ type: 'cleaning', key: `c${t.cleaningId}`, status: String(t.status || '').toUpperCase(), priority: t.priority || 'MEDIUM', room: t.roomNumber, title: `Dọn phòng ${t.roomNumber || ''}`.trim(), assignee: t.assignedToName, since: t.requestedAt, started: t.startedAt, done: t.completedAt, awaiting: String(t.status).toUpperCase() === 'AWAITING_INSPECTION' })),
  ...service.map((t: any) => ({ type: 'service', key: `s${t.serviceRequestId}`, status: String(t.status || '').toUpperCase(), priority: 'NORMAL', room: t.roomNumber, title: `${t.serviceName || 'Dịch vụ'}${t.quantity > 1 ? ` × ${t.quantity}` : ''}`, assignee: t.assignedToStaff, since: t.requestedAt, started: null, done: t.completedAt, awaiting: false })),
];
const isFinished = (t: any) => ['COMPLETED', 'CONFIRMED', 'CANCELED', 'CANCELLED', 'DONE', 'AWAITING_INSPECTION', 'REJECTED'].includes(t.status);
const isOpen = (t: any) => !isFinished(t);

function derive(raw: any, today: string) {
  const { rooms = [], bookings = [], equipment = [], schedules = [], customers = [], vouchers = [], accounts = [], cashier = [] } = raw;
  const tasks = normalizeTasks({ maintenance: raw.maintenance || [], cleaning: raw.cleaning || [], service: raw.service || [] });
  const roomCounts = rooms.reduce((m: any, r: any) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
  const occupied = roomCounts.OCCUPIED || 0;
  const sellable = rooms.filter((r: any) => !['OUT_OF_SERVICE', 'MAINTENANCE'].includes(r.status)).length;
  const occupancy = pct(occupied, sellable || rooms.length);
  const floors = [...new Set(rooms.map((r: any) => r.floor))].sort((a: any, b: any) => (a ?? 0) - (b ?? 0)).map((f: any) => ({ floor: f, rooms: rooms.filter((r: any) => r.floor === f).sort((a: any, b: any) => String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true })) }));
  const alive = bookings.filter((b: any) => ALIVE_BOOKING.includes(b.status));
  const inHouse = bookings.filter((b: any) => b.status === 'CHECKED_IN');
  const arrivals = bookings.filter((b: any) => dayKey(b.checkInDate) === today && ['CONFIRMED', 'PENDING_DEPOSIT'].includes(b.status));
  const departures = bookings.filter((b: any) => dayKey(b.checkOutDate) === today && b.status === 'CHECKED_IN');
  const arrivalsToday = bookings.filter((b: any) => dayKey(b.checkInDate) === today && ['CONFIRMED', 'PENDING_DEPOSIT', 'CHECKED_IN', 'CHECKED_OUT'].includes(b.status));
  const departuresToday = bookings.filter((b: any) => dayKey(b.checkOutDate) === today && ['CHECKED_IN', 'CHECKED_OUT'].includes(b.status));
  const overdueOut = bookings.filter((b: any) => b.status === 'CHECKED_IN' && dayKey(b.checkOutDate) < today);
  const noShow = bookings.filter((b: any) => ['CONFIRMED', 'PENDING_DEPOSIT'].includes(b.status) && dayKey(b.checkInDate) < today);
  const pendingDeposit = bookings.filter((b: any) => b.status === 'PENDING_DEPOSIT');
  const statusCounts = bookings.reduce((m: any, b: any) => ((m[b.status] = (m[b.status] || 0) + 1), m), {});
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const movement = days7.map((day) => ({ day, in: bookings.filter((b: any) => dayKey(b.checkInDate) === day && STAYING_BOOKING.concat('CHECKED_OUT').includes(b.status)).length, out: bookings.filter((b: any) => dayKey(b.checkOutDate) === day && STAYING_BOOKING.concat('CHECKED_OUT').includes(b.status)).length }));
  const forecast = days7.map((day) => { const nights = bookings.filter((b: any) => STAYING_BOOKING.includes(b.status) && dayKey(b.checkInDate) <= day && day < dayKey(b.checkOutDate)).length; return { day, nights, pct: Math.min(100, pct(nights, rooms.length || 1)) }; });
  const byType: any[] = Object.values(alive.reduce((m: any, b: any) => { const name = b.roomType?.typeName || 'Chưa rõ'; m[name] = m[name] || { name, count: 0, revenue: 0, nights: 0 }; m[name].count += 1; m[name].revenue += Number(b.totalRoomCharge) || 0; m[name].nights += Number(b.nights) || 0; return m; }, {})).sort((a: any, b: any) => b.revenue - a.revenue);
  const adr = alive.length ? sum(alive, (b) => b.priceAppliedPerNight) / alive.length : 0;
  const avgNights = alive.length ? sum(alive, (b) => b.nights) / alive.length : 0;
  const avgGuests = alive.length ? sum(alive, (b) => b.guestCount || 1) / alive.length : 0;
  const lostCount = (statusCounts.CANCELED || 0) + (statusCounts.EXPIRED || 0) + (statusCounts.NO_SHOW || 0);
  const cancelRate = pct(lostCount, bookings.length);
  const recent = [...bookings].sort((a: any, b: any) => (b.bookingId || 0) - (a.bookingId || 0)).slice(0, 6);
  const taskStats = ['cleaning', 'maintenance', 'service'].map((type) => {
    const list = tasks.filter((t) => t.type === type);
    const open = list.filter(isOpen);
    const finished = list.filter((t) => ['COMPLETED', 'CONFIRMED', 'DONE'].includes(t.status) && toTime(t.since) && toTime(t.done));
    const avg = finished.length ? sum(finished, (t) => ((toTime(t.done) as number) - (toTime(t.since) as number)) / 3600000) / finished.length : null;
    return { type, open: open.length, waiting: open.filter((t) => t.status !== 'IN_PROGRESS' && t.status !== 'DELIVERING').length, progress: open.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'DELIVERING').length, awaiting: list.filter((t) => t.awaiting).length, unassigned: open.filter((t) => !t.assignee).length, urgent: open.filter((t) => priorityRank(t.priority) <= 2).length, avg, done: finished.length };
  });
  const openTasks = tasks.filter(isOpen);
  const lateTasks = openTasks.map((t) => ({ ...t, late: hoursSince(t.since) - SLA_HOURS[t.type] })).filter((t) => t.late > 0).sort((a, b) => b.late - a.late);
  const unassignedTotal = sum(taskStats, (s) => s.unassigned);
  const topUnassigned = [...taskStats].sort((a, b) => b.unassigned - a.unassigned)[0];
  const urgentMaint = openTasks.filter((t) => t.type === 'maintenance' && priorityRank(t.priority) <= 2);
  const eqCounts = equipment.reduce((m: any, e: any) => { const k = String(e.status || 'WORKING').toUpperCase(); m[k] = (m[k] || 0) + 1; return m; }, {});
  const eqIssues = equipment.filter((e: any) => ['BROKEN', 'UNDER_REPAIR'].includes(String(e.status).toUpperCase())).sort((a: any, b: any) => (toTime(b.updatedAt) || 0) - (toTime(a.updatedAt) || 0) || (b.equipmentId || 0) - (a.equipmentId || 0));
  const scheduled = schedules.filter((s: any) => !['OFF'].includes(String(s.status || '').toUpperCase()));
  const shiftGroups: any[] = Object.values(scheduled.reduce((m: any, s: any) => { const key = s.shiftId || s.shiftName || s.shift?.shiftName || '?'; m[key] = m[key] || { key, name: s.shiftName || s.shift?.shiftName || 'Ca làm việc', start: s.startTime || s.shift?.startTime, end: s.endTime || s.shift?.endTime, people: [] }; m[key].people.push(s); return m; }, {})).sort((a: any, b: any) => String(hhmm(a.start)).localeCompare(String(hhmm(b.start))));
  const activeAccounts = accounts.filter((a: any) => String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  const coverage = STAFF_ROLES.map((role) => { const total = activeAccounts.filter((a: any) => normRole(a.role?.roleCode) === role).length; const names = new Set(scheduled.filter((s: any) => normRole(s.roleCode || s.role) === role).map((s: any) => s.accountId)); return { role, total, today: names.size }; });
  const uncovered = coverage.filter((c) => c.today === 0);
  const absent = schedules.filter((s: any) => String(s.status || '').toUpperCase() === 'ABSENT');
  const openCashier = cashier.filter((s: any) => String(s.status).toUpperCase() === 'OPEN');
  const days14 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const rev = (from: string, to = today) => cashier.filter((s: any) => dayKey(s.startTime) >= from && dayKey(s.startTime) <= to);
  const split = (list: any[]) => { const cash = sum(list, (s) => s.totalCashRevenue), bank = sum(list, (s) => s.totalBankRevenue), card = sum(list, (s) => s.totalCardRevenue), total = sum(list, (s) => s.totalRevenue); return { cash, bank, card, other: Math.max(0, total - cash - bank - card), total, refund: sum(list, (s) => s.totalRefund), tx: sum(list, (s) => s.transactionCount) }; };
  const revToday = split(rev(today, today)), rev7 = split(rev(addDays(today, -6))), rev30 = split(rev(addDays(today, -29)));
  const revDays = days14.map((day) => ({ day, ...split(rev(day, day)) }));
  const tiers: any[] = Object.values(customers.reduce((m: any, c: any) => { const key = c.tierCode || 'NONE'; m[key] = m[key] || { key, label: String(c.tierName || key).replace(/\s*\(.*\)/, '').replace('Hạng ', ''), value: 0, spent: 0 }; m[key].value += 1; m[key].spent += Number(c.totalSpent) || 0; return m; }, {}));
  const topCustomers = [...customers].sort((a: any, b: any) => (Number(b.totalSpent) || 0) - (Number(a.totalSpent) || 0)).slice(0, 5);
  const activeVouchers = vouchers.filter((v: any) => v.isActive && (!v.endDate || dayKey(v.endDate) >= today));
  const expiring = activeVouchers.filter((v: any) => v.endDate && dayKey(v.endDate) <= addDays(today, 7));
  const alerts: any[] = [];
  if (overdueOut.length) alerts.push({ tone: 'danger', icon: 'alarm-outline', text: `${overdueOut.length} khách quá hạn trả phòng`, to: '/staff/bookings' });
  if (noShow.length) alerts.push({ tone: 'warning', icon: 'person-remove-outline', text: `${noShow.length} khách chưa đến dù đã quá ngày nhận phòng`, to: '/staff/bookings' });
  if (pendingDeposit.length) alerts.push({ tone: 'warning', icon: 'cash-outline', text: `${pendingDeposit.length} đặt phòng đang chờ đặt cọc`, to: '/staff/bookings' });
  if (urgentMaint.length) alerts.push({ tone: 'danger', icon: 'construct-outline', text: `${urgentMaint.length} sự cố bảo trì cao / khẩn cấp chưa xong`, to: '/staff/maintenance' });
  if (unassignedTotal) alerts.push({ tone: 'warning', icon: 'person-outline', text: `${unassignedTotal} việc chưa có người phụ trách`, to: TASK_LINK[topUnassigned.type] });
  if (lateTasks.length) alerts.push({ tone: 'danger', icon: 'hourglass-outline', text: `${lateTasks.length} việc chờ lâu hơn mức dự kiến`, to: TASK_LINK[lateTasks[0].type] });
  const awaitingTotal = sum(taskStats, (s) => s.awaiting);
  if (awaitingTotal) alerts.push({ tone: 'info', icon: 'checkmark-done-outline', text: `${awaitingTotal} việc đã làm xong, chờ kiểm tra / nghiệm thu`, to: (taskStats.find((s) => s.type === 'cleaning') as any).awaiting ? '/staff/rooms' : '/staff/maintenance' });
  if (eqIssues.length) alerts.push({ tone: 'warning', icon: 'hardware-chip-outline', text: `${eqIssues.length} thiết bị đang hỏng hoặc đang sửa`, to: '/admin/equipment' });
  if (uncovered.length) alerts.push({ tone: 'danger', icon: 'calendar-outline', text: `Hôm nay chưa xếp ai trực: ${uncovered.map((c) => ROLE_SHORT[c.role]).join(', ')}`, to: '/admin/schedules' });
  if (!openCashier.length && cashier.length) alerts.push({ tone: 'warning', icon: 'cash-outline', text: 'Chưa có ca thu ngân nào đang mở', to: '/staff/shifts' });
  if (expiring.length) alerts.push({ tone: 'info', icon: 'ticket-outline', text: `${expiring.length} ưu đãi sắp hết hạn trong 7 ngày`, to: '/admin/vouchers' });
  return { today, rooms, roomCounts, occupied, sellable, occupancy, floors, bookings, arrivalsToday, departuresToday, alive, inHouse, guests: sum(inHouse, (b) => b.guestCount || 1), arrivals, departures, overdueOut, noShow, pendingDeposit, statusCounts, movement, forecast, byType, adr, avgNights, avgGuests, cancelRate, recent, tasks, taskStats, openTasks, lateTasks, unassignedTotal, urgentMaint, equipment, eqCounts, eqIssues, schedules, shiftGroups, coverage, uncovered, absent, openCashier, cashier, revToday, rev7, rev30, revDays, customers, tiers, topCustomers, vouchers, activeVouchers, expiring, alerts };
}

const Strong = ({ children }: { children: React.ReactNode }) => <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.text }}>{children as any}</AppText>;
const Card = ({ children }: { children: React.ReactNode }) => <WCard style={{ marginBottom: 24 }}>{children}</WCard>;
type D = ReturnType<typeof derive>;
type Nav = (to: string) => void;

export default function ManagerOverviewScreen() {
  const nav = useNavigation<any>();
  const go: Nav = (to) => nav.navigate(WEB_TO_RN(to));
  const [tab, setTab] = useState('summary');
  const [loading, setLoading] = useState(true);
  const [raw, setRaw] = useState<any>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => { const t = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); return t.charAt(0).toUpperCase() + t.slice(1); });

  useEffect(() => {
    let active = true;
    const get = (url: string) => apiCall(url, { silentError: true });
    Promise.allSettled([get('/api/admin/rooms'), get('/api/staff/bookings'), get('/api/staff/service-requests'), get('/api/staff/maintenance/requests'), get('/api/staff/room-cleaning'), get('/api/staff/cashier-shifts'), get('/api/admin/equipment'), get(`/api/admin/schedules?workDate=${today}`), get('/api/admin/loyalty/customers'), get('/api/admin/vouchers'), get('/api/admin/staff-members')]).then((r) => {
      if (!active) return;
      setRaw({ rooms: settledList(r[0]), bookings: settledList(r[1]), service: settledList(r[2]), maintenance: settledList(r[3]), cleaning: settledList(r[4]), cashier: settledList(r[5]), equipment: settledList(r[6]), schedules: settledList(r[7]), customers: settledList(r[8]), vouchers: settledList(r[9]), accounts: settledList(r[10]) });
      setLoading(false);
    });
    return () => { active = false; };
  }, [today, reloadKey]);
  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };
  const d = useMemo(() => derive(raw, today), [raw, today]);

  return (
    <PortalPage onRefresh={reload}>
      <PageTitle title="Tổng quan quản trị" subtitle={`${dateLabel} · số liệu tổng hợp trực tiếp từ hệ thống`} divider={false}>
        <TitleAction icon="stats-chart-outline" title="Báo cáo chi tiết" onPress={() => nav.navigate('AdminReports')} />
        <TitleAction variant="outline" icon="calendar-number-outline" title="Lịch làm việc" onPress={() => nav.navigate('AdminSchedules')} />
      </PageTitle>
      <TabCard tabs={TABS} value={tab} onChange={setTab} onRefresh={reload} loading={loading} />
      {loading ? <WCard><LoadingCard /></WCard> : (
        <>
          {tab === 'summary' && <SummaryTab d={d} go={go} />}
          {tab === 'bookings' && <BookingsTab d={d} go={go} />}
          {tab === 'ops' && <OpsTab d={d} go={go} />}
          {tab === 'staff' && <StaffTab d={d} go={go} />}
          {tab === 'money' && <MoneyTab d={d} go={go} />}
        </>
      )}
    </PortalPage>
  );
}

function SummaryTab({ d, go }: { d: D; go: Nav }) {
  const roomSegments = Object.entries(d.roomCounts as Record<string, number>).map(([status, value]) => ({ label: ROOM_STATUS[status]?.label || status, value, color: ROOM_STATUS[status]?.color || COLORS.border }));
  const staffOn = new Set(d.schedules.filter((s: any) => String(s.status).toUpperCase() !== 'OFF').map((s: any) => s.accountId)).size;
  return (
    <>
      <KpiStrip>
        <Kpi label="Công suất phòng" value={`${d.occupancy}%`} sub={`${d.occupied}/${d.sellable || d.rooms.length} phòng có khách`} icon="bi-door-closed" tone="primary" onPress={() => go('/admin/rooms')} />
        <Kpi label="Khách đang lưu trú" value={d.guests} sub={`${d.inHouse.length} lượt đặt phòng`} icon="bi-people" tone="success" onPress={() => go('/staff/bookings')} />
        <Kpi label="Đến / đi hôm nay" value={`${d.arrivalsToday.length} / ${d.departuresToday.length}`} sub={`còn ${d.arrivals.length} chờ nhận · ${d.departures.length} chờ trả`} icon="bi-arrow-left-right" tone="info" onPress={() => go('/staff/bookings')} />
        <Kpi label="Thu hôm nay" value={compactVND(d.revToday.total)} sub={`${compactVND(d.rev7.total)} trong 7 ngày`} icon="bi-cash-stack" tone="success" onPress={() => go('/admin/reports')} />
        <Kpi label="Việc đang tồn" value={d.openTasks.length} sub={`${d.lateTasks.length} việc quá hạn`} icon="bi-list-task" tone={d.lateTasks.length ? 'danger' : 'primary'} />
        <Kpi label="Chờ đặt cọc" value={d.pendingDeposit.length} sub="cần theo dõi" icon="bi-hourglass-split" tone="warning" onPress={() => go('/staff/bookings')} />
        <Kpi label="Thiết bị cần xử lý" value={d.eqIssues.length} sub={`${d.equipment.length} thiết bị tổng`} icon="bi-cpu" tone={d.eqIssues.length ? 'warning' : 'success'} onPress={() => go('/admin/equipment')} />
        <Kpi label="Nhân sự trực hôm nay" value={staffOn} sub={d.absent.length ? `${d.absent.length} vắng mặt` : 'không ai vắng'} icon="bi-person-badge" tone="primary" onPress={() => go('/admin/schedules')} />
      </KpiStrip>

      <Card>
        <TableCardHeader icon="alert-circle-outline" title="Cần chú ý ngay" actions={d.alerts.length > 3 ? <AppText style={{ fontSize: 12, color: COLORS.textMuted }}>{`+${d.alerts.length - 3} mục khác`}</AppText> : undefined} />
        {d.alerts.length === 0 ? <EmptyState icon="checkmark-circle-outline">Không có vấn đề nào cần xử lý. Mọi thứ đang ổn.</EmptyState> : d.alerts.slice(0, 3).map((a, i) => <TaskRow key={a.text} first={i === 0} icon={a.icon} tone={a.tone} title={a.text} onPress={() => go(a.to)} />)}
      </Card>
      <Card>
        <TableCardHeader icon="grid-outline" title="Tình trạng phòng" actions={<OvLink onPress={() => go('/admin/rooms')}>Quản lý phòng →</OvLink>} />
        <CardBody>{d.rooms.length === 0 ? <EmptyState icon="bed-outline">Chưa có dữ liệu phòng.</EmptyState> : <Donut centerLabel="Phòng" segments={roomSegments} />}</CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="trending-up-outline" title="Dự báo công suất 7 ngày tới" />
        <CardBody>
          <ColumnChart format={(v) => `${v}%`} defaultIndex={0} defaultLabel="Hôm nay" columns={d.forecast.map((f) => ({ key: f.day, top: shortDay(f.day).dow, bottom: shortDay(f.day).dm, parts: [{ name: 'Công suất', value: f.pct, color: COLORS.primary }] }))} />
          <CardNote>Tính theo các đặt phòng đã xác nhận và đang lưu trú, trên tổng số phòng.</CardNote>
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="swap-horizontal" title="Lượt đến / đi 7 ngày tới" />
        <CardBody>
          <ColumnChart defaultIndex={0} defaultLabel="Hôm nay" columns={d.movement.map((m) => ({ key: m.day, top: shortDay(m.day).dow, bottom: shortDay(m.day).dm, parts: [{ name: 'Đến', value: m.in, color: COLORS.primary }, { name: 'Đi', value: m.out, color: COLORS.info }] }))} />
          <Legend items={[{ label: 'Khách đến', color: COLORS.primary }, { label: 'Khách đi', color: COLORS.info }]} />
        </CardBody>
      </Card>
    </>
  );
}

function BookingsTab({ d, go }: { d: D; go: Nav }) {
  const statusItems = Object.entries(BOOKING_STATUS).map(([k, v]) => ({ key: k, label: v.label, value: (d.statusCounts as any)[k] || 0, color: v.color }));
  const total = Math.max(1, d.bookings.length);
  const lost = ((d.statusCounts as any).CANCELED || 0) + ((d.statusCounts as any).EXPIRED || 0) + ((d.statusCounts as any).NO_SHOW || 0);
  return (
    <>
      <KpiStrip>
        <Kpi label="Tổng đặt phòng" value={d.bookings.length} sub={`${d.alive.length} còn hiệu lực`} icon="bi-journal-text" tone="primary" />
        <Kpi label="Giá phòng TB / đêm" value={compactVND(d.adr)} sub="trung bình theo đặt phòng" icon="bi-tag" tone="success" />
        <Kpi label="Số đêm TB" value={d.avgNights.toFixed(1)} sub={`${d.avgGuests.toFixed(1)} khách / đặt phòng`} icon="bi-moon-stars" tone="info" />
        <Kpi label="Tỷ lệ hủy / hết hạn" value={`${d.cancelRate}%`} sub={`${lost} đặt phòng (gồm không đến)`} icon="bi-x-octagon" tone={d.cancelRate > 25 ? 'danger' : 'warning'} />
      </KpiStrip>
      <Card>
        <TableCardHeader icon="pie-chart-outline" title="Đặt phòng theo trạng thái" />
        <CardBody style={{ gap: 16 }}>
          {d.bookings.length ? (
            <>
              <BarList items={statusItems.filter((s) => ['PENDING_DEPOSIT', 'CONFIRMED', 'CHECKED_IN'].includes(s.key))} total={total} />
              <BarList items={statusItems.filter((s) => ['CANCELED', 'EXPIRED', 'NO_SHOW'].includes(s.key))} total={total} />
              <View style={{ paddingTop: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}><BarList items={statusItems.filter((s) => s.key === 'CHECKED_OUT')} total={total} /></View>
            </>
          ) : <EmptyState icon="calendar-outline">Chưa có đặt phòng.</EmptyState>}
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="business-outline" title="Hạng phòng bán chạy" />
        {d.byType.length === 0 ? <EmptyState icon="business-outline">Chưa có dữ liệu.</EmptyState> : (
          <RowList>{d.byType.slice(0, 3).map((t: any) => <RowCard key={t.name} header={t.name} lines={[{ label: 'Lượt đặt', value: String(t.count) }, { label: 'Số đêm', value: String(t.nights) }, { label: 'Giá trị phòng', value: formatVND(t.revenue) }]} />)}</RowList>
        )}
      </Card>
      <Card>
        <TableCardHeader icon="time-outline" title="Đặt phòng gần đây" actions={<OvLink onPress={() => go('/staff/bookings')}>Xem tất cả →</OvLink>} />
        {d.recent.length === 0 ? <EmptyState icon="calendar-outline">Chưa có đặt phòng.</EmptyState> : (
          <RowList>{d.recent.slice(0, 3).map((b: any) => { const meta = BOOKING_STATUS[b.status] || { label: b.status, tone: 'muted' as const }; return (
            <RowCard key={b.bookingCode} header={b.customerName} lines={[{ label: 'Phòng', value: `${b.roomNumber ? `${b.roomNumber} · ` : ''}${b.roomType?.typeName || '—'}` }, { label: 'Lưu trú', value: `${formatDate(b.checkInDate)} – ${formatDate(b.checkOutDate)}` }, { label: 'Trạng thái', value: <Badge tone={meta.tone}>{meta.label}</Badge> }]} />
          ); })}</RowList>
        )}
      </Card>
      {d.pendingDeposit.length > 0 && (
        <Card>
          <TableCardHeader icon="hourglass-outline" title={`Đang chờ đặt cọc (${d.pendingDeposit.length})`} actions={<OvLink onPress={() => go('/staff/bookings')}>Xử lý →</OvLink>} />
          <RowList>{d.pendingDeposit.slice(0, 8).map((b: any) => <RowCard key={b.bookingCode} header={b.bookingCode} lines={[{ label: 'Khách', value: b.customerName }, { label: 'Nhận phòng', value: formatDate(b.checkInDate) }, { label: 'Cần cọc', value: formatVND(b.depositRequired) }, { label: 'Liên hệ', value: b.customerPhone || '—' }]} />)}</RowList>
        </Card>
      )}
    </>
  );
}

function OpsTab({ d, go }: { d: D; go: Nav }) {
  const dl = (rows: { label: string; value: any; bad?: boolean }[]) => (
    <View style={{ marginTop: 4 }}>
      {rows.map((r, i) => <View key={r.label} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}><AppText style={{ fontSize: 13, color: COLORS.textLight }}>{r.label}</AppText><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: r.bad ? COLORS.error : COLORS.text }}>{r.value}</AppText></View>)}
    </View>
  );
  return (
    <>
      <Card>
        <TableCardHeader icon="list-outline" title="Hàng đợi công việc" subtitle="Số việc đang tồn, ai chưa nhận và thời gian xử lý trung bình theo từng bộ phận" />
        <CardBody style={{ gap: 16 }}>
          {d.taskStats.map((s) => {
            const meta = TASK_TYPE_META[s.type];
            return (
              <View key={s.type} style={{ padding: 16, gap: 6, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 2, backgroundColor: COLORS.background }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.text }}>{s.type === 'service' ? 'Yêu cầu dịch vụ' : meta.label}</AppText>
                  <OvLink onPress={() => go(TASK_LINK[s.type])}>Mở →</OvLink>
                </View>
                <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 32, lineHeight: 36, color: COLORS.primaryDark }}>{s.open}</AppText>
                <AppText style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 8 }}>việc đang tồn</AppText>
                {dl([
                  { label: 'Chờ xử lý', value: s.waiting }, { label: 'Đang làm', value: s.progress },
                  ...(s.type !== 'service' ? [{ label: s.type === 'cleaning' ? 'Chờ kiểm tra' : 'Chờ nghiệm thu', value: s.awaiting }] : []),
                  { label: 'Chưa có người nhận', value: s.unassigned, bad: !!s.unassigned },
                  ...(s.type !== 'service' ? [{ label: 'Ưu tiên cao / khẩn', value: s.urgent, bad: !!s.urgent }] : []),
                  { label: 'Thời gian xử lý TB', value: formatHours(s.avg) },
                ])}
              </View>
            );
          })}
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="business-outline" title="Sơ đồ phòng" actions={<OvLink onPress={() => go('/admin/rooms')}>Quản lý phòng →</OvLink>} />
        <CardBody style={{ gap: 20 }}>
          {d.floors.length === 0 ? <EmptyState icon="bed-outline">Chưa có dữ liệu phòng.</EmptyState> : (
            <>
              <Donut centerLabel="Phòng" segments={Object.entries(ROOM_STATUS).filter(([k]) => k !== 'VACANT').map(([k, v]) => ({ label: v.label, value: ((d.roomCounts as any)[k] || 0) + (k === 'AVAILABLE' ? (d.roomCounts as any).VACANT || 0 : 0), color: v.color }))} />
              <View style={{ paddingTop: 20, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}>
                <AppText style={{ marginBottom: 8, fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight }}>Tình trạng sử dụng phòng</AppText>
                {d.floors.map((f: any, i: number) => (
                  <View key={String(f.floor)} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.borderLight }}>
                    <AppText style={{ width: 64, paddingTop: 6, fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight }}>{`Tầng ${f.floor ?? '—'}`}</AppText>
                    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {f.rooms.map((r: any) => <View key={r.roomId || r.roomNumber} style={{ minWidth: 46, height: 34, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: ROOM_STATUS[r.status]?.color || COLORS.border, borderRadius: 2 }}><AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodyBold, color: '#fff' }}>{r.roomNumber}</AppText></View>)}
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="hardware-chip-outline" title="Tình trạng thiết bị" actions={<OvLink onPress={() => go('/admin/equipment')}>Quản lý →</OvLink>} />
        <CardBody style={{ gap: 20 }}>
          {d.equipment.length === 0 ? <EmptyState icon="hardware-chip-outline">Chưa có thiết bị.</EmptyState> : (
            <>
              <Donut centerLabel="Thiết bị" segments={Object.entries(EQUIPMENT_STATUS).map(([k, v]) => ({ label: v.label, value: (d.eqCounts as any)[k] || 0, color: v.color }))} />
              <View style={{ paddingTop: 20, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}>
                <AppText style={{ marginBottom: 8, fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight }}>Thiết bị hỏng / đang sửa (5 mới nhất)</AppText>
                {d.eqIssues.length === 0 ? <AppText style={{ color: COLORS.textMuted }}>Không có thiết bị nào đang hỏng hoặc đang sửa.</AppText> : d.eqIssues.slice(0, 5).map((e: any, i: number) => (
                  <View key={e.equipmentId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.borderLight }}>
                    <AppText style={{ flex: 1, fontSize: 13, fontFamily: FONTS.family.bodyBold }}>{e.equipmentName}</AppText>
                    <AppText style={{ fontSize: 13, color: COLORS.textMuted }}>{e.roomNumber}</AppText>
                    <Badge tone={String(e.status).toUpperCase() === 'BROKEN' ? 'error' : 'warning'}>{EQUIPMENT_STATUS[String(e.status).toUpperCase()]?.label || ''}</Badge>
                  </View>
                ))}
              </View>
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}

function StaffTab({ d, go }: { d: D; go: Nav }) {
  const people = new Set(d.schedules.filter((s: any) => String(s.status).toUpperCase() !== 'OFF').map((s: any) => s.accountId)).size;
  const oc = d.openCashier[0];
  return (
    <>
      <KpiStrip>
        <Kpi label="Nhân sự trực hôm nay" value={people} sub={`${d.schedules.length} lượt xếp ca`} icon="bi-person-badge" tone="primary" onPress={() => go('/admin/schedules')} />
        <Kpi label="Vắng mặt" value={d.absent.length} sub={d.absent.length ? d.absent.map((s: any) => s.accountFullName || s.fullName).slice(0, 2).join(', ') : 'Không ai vắng'} icon="bi-person-x" tone={d.absent.length ? 'danger' : 'success'} />
        <Kpi label="Ca thu ngân đang mở" value={d.openCashier.length} sub={oc ? `${oc.accountFullName || oc.cashierName} từ ${hhmm(oc.startTime)}` : 'Chưa có ca nào mở'} icon="bi-cash-coin" tone={d.openCashier.length ? 'success' : 'warning'} onPress={() => go('/staff/shifts')} />
      </KpiStrip>
      <Card>
        <TableCardHeader icon="git-network-outline" title="Độ phủ nhân sự theo bộ phận" actions={<OvLink onPress={() => go('/admin/schedules')}>Xếp lịch →</OvLink>} />
        <RowList>{d.coverage.map((c) => { const tone = c.today === 0 ? 'error' : c.total && c.today / c.total < 0.4 ? 'warning' : 'success'; return (
          <RowCard key={c.role} header={ROLE_SHORT[c.role]} lines={[{ label: 'Trực hôm nay', value: String(c.today) }, { label: 'Tổng nhân sự', value: String(c.total || '—') }, { label: 'Tình trạng', value: <Badge tone={tone as any}>{c.today === 0 ? 'Chưa có ai trực' : tone === 'warning' ? 'Mỏng người' : 'Đủ người'}</Badge> }]} />
        ); })}</RowList>
      </Card>
      <Card>
        <TableCardHeader icon="cash-outline" title="Ca thu ngân gần đây" actions={<OvLink onPress={() => go('/staff/shifts')}>Chi tiết →</OvLink>} />
        {d.cashier.length === 0 ? <EmptyState icon="cash-outline">Chưa có ca thu ngân nào.</EmptyState> : (
          <RowList>{[...d.cashier].sort((a: any, b: any) => (toTime(b.startTime) || 0) - (toTime(a.startTime) || 0)).slice(0, 4).map((s: any) => { const open = String(s.status).toUpperCase() === 'OPEN'; return (
            <RowCard key={s.cashierShiftId} header={s.accountFullName || s.cashierName} lines={[{ label: 'Bắt đầu', value: `${formatDate(dayKey(s.startTime))} ${hhmm(s.startTime)}` }, { label: 'Thu', value: formatVND(s.totalRevenue) }, { label: 'Trạng thái', value: <Badge tone={open ? 'success' : 'muted'}>{open ? 'Đang mở' : 'Đã đóng'}</Badge> }]} />
          ); })}</RowList>
        )}
      </Card>
      <Card>
        <TableCardHeader icon="calendar-number-outline" title="Lịch trực hôm nay" actions={<OvLink onPress={() => go('/admin/schedules')}>Xếp lịch →</OvLink>} />
        {d.shiftGroups.length === 0 ? <EmptyState icon="calendar-outline">Hôm nay chưa có ai được xếp ca.</EmptyState> : (
          <View style={{ padding: 16, gap: 16 }}>
            {d.shiftGroups.map((g: any) => (
              <View key={g.key} style={{ borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS_LG, overflow: 'hidden' }}>
                <View style={{ gap: 2, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: COLORS.primarySubtle }}>
                  <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14 }}>{g.name}</AppText>
                  <AppText style={{ fontSize: 12, color: COLORS.textLight }}>{`${hhmm(g.start)} – ${hhmm(g.end)} · ${g.people.length} người`}</AppText>
                </View>
                {g.people.map((p: any) => {
                  const st = String(p.status || 'SCHEDULED').toUpperCase();
                  return (
                    <View key={p.scheduleId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}>
                      <AppText style={{ flex: 1, fontSize: 13, color: st === 'ABSENT' ? COLORS.textMuted : COLORS.text, textDecorationLine: st === 'ABSENT' ? 'line-through' : 'none' }}>{p.accountFullName || p.fullName}</AppText>
                      <AppText style={{ fontSize: 13, color: COLORS.textMuted }}>{ROLE_SHORT[normRole(p.roleCode || p.role)] || p.roleName || ''}</AppText>
                      {st === 'ABSENT' && <Badge tone="error">Vắng</Badge>}
                      {st === 'COMPLETED' && <Badge tone="muted">Xong ca</Badge>}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </Card>
    </>
  );
}
const RADIUS_LG = 2;

function MoneyTab({ d, go }: { d: D; go: Nav }) {
  const methodItems = [
    { label: 'Tiền mặt', value: d.rev30.cash, color: COLORS.success }, { label: 'Chuyển khoản', value: d.rev30.bank, color: COLORS.primary }, { label: 'Thẻ', value: d.rev30.card, color: COLORS.info },
    ...(d.rev30.other > 0 ? [{ label: 'Khác', value: d.rev30.other, color: COLORS.textMuted }] : []),
  ];
  const holding = sum(d.alive.filter((b: any) => STAYING_BOOKING.includes(b.status)), (b) => b.depositPaid);
  return (
    <>
      <KpiStrip>
        <Kpi label="Thu hôm nay" value={compactVND(d.revToday.total)} sub={`${d.revToday.tx} giao dịch`} icon="bi-cash-stack" tone="success" />
        <Kpi label="Thu 7 ngày" value={compactVND(d.rev7.total)} sub={`TB ${compactVND(d.rev7.total / 7)} / ngày`} icon="bi-graph-up-arrow" tone="primary" />
        <Kpi label="Thu 30 ngày" value={compactVND(d.rev30.total)} sub={`Hoàn tiền ${compactVND(d.rev30.refund)}`} icon="bi-calendar-range" tone="info" />
        <Kpi label="Tiền cọc đang giữ" value={compactVND(holding)} sub="của các đặt phòng chưa trả" icon="bi-safe" tone="warning" />
      </KpiStrip>
      <Card>
        <TableCardHeader icon="bar-chart-outline" title="Doanh thu tuần gần nhất" actions={<OvLink onPress={() => go('/admin/reports')}>Báo cáo chi tiết →</OvLink>} />
        <CardBody>
          <ColumnChart format={compactVND} defaultIndex={d.revDays.length - 1} defaultLabel="Hôm nay" columns={d.revDays.map((r) => ({ key: r.day, top: shortDay(r.day).dow, bottom: shortDay(r.day).dm, parts: [{ name: 'Tiền mặt', value: r.cash, color: COLORS.success }, { name: 'Chuyển khoản', value: r.bank, color: COLORS.primary }, { name: 'Thẻ', value: r.card, color: COLORS.info }, { name: 'Khác', value: r.other, color: COLORS.textMuted }] }))} />
          <Legend items={methodItems} />
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="diamond-outline" title="Hội viên theo hạng" actions={<OvLink onPress={() => go('/admin/loyalty')}>Quản lý →</OvLink>} />
        <CardBody>
          {d.customers.length === 0 ? <EmptyState icon="diamond-outline">Chưa có hội viên.</EmptyState> : (
            <>
              <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 21.6, color: COLORS.primaryDark }}>{d.customers.length}</AppText>
              <AppText style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 14 }}>{`khách hàng · tổng chi tiêu ${compactVND(sum(d.customers, (c) => c.totalSpent))}`}</AppText>
              <BarList items={d.tiers.map((t: any) => ({ label: t.label, value: t.value, color: COLORS.primary, hint: ` · ${compactVND(t.spent)}` }))} total={Math.max(1, d.customers.length)} />
            </>
          )}
        </CardBody>
      </Card>
      <Card>
        <TableCardHeader icon="trophy-outline" title="Khách chi tiêu nhiều nhất" />
        {d.topCustomers.length === 0 ? <EmptyState icon="trophy-outline">Chưa có dữ liệu.</EmptyState> : (
          <RowList>{d.topCustomers.map((c: any) => <RowCard key={c.customerId} header={c.customerName} lines={[{ label: 'Hạng', value: String(c.tierName || '').replace(/\s*\(.*\)/, '').replace('Hạng ', '') }, { label: 'Số đêm', value: String(c.totalStayDays || 0) }, { label: 'Chi tiêu', value: formatVND(c.totalSpent) }]} />)}</RowList>
        )}
      </Card>
      <Card>
        <TableCardHeader icon="ticket-outline" title="Ưu đãi đang chạy" actions={<OvLink onPress={() => go('/admin/vouchers')}>Quản lý →</OvLink>} />
        {d.activeVouchers.length === 0 ? <EmptyState icon="ticket-outline">Không có ưu đãi nào đang hoạt động.</EmptyState> : (
          <RowList>{d.activeVouchers.slice(0, 5).map((v: any) => {
            const soon = v.endDate && dayKey(v.endDate) <= addDays(d.today, 7);
            const near = v.usageLimit && (v.usedCount || 0) / v.usageLimit >= 0.8;
            return (
              <RowCard key={v.voucherId} header={v.code} lines={[
                { label: 'Tên ưu đãi', value: v.voucherName }, { label: 'Hết hạn', value: v.endDate ? formatDate(v.endDate) : 'Không giới hạn' },
                { label: 'Đã dùng', value: `${v.usedCount || 0}${v.usageLimit ? ` / ${v.usageLimit}` : ''}` },
                { label: '', value: <View style={{ flexDirection: 'row', gap: 6 }}>{soon ? <Badge tone="warning">Sắp hết hạn</Badge> : null}{near ? <Badge tone="error">Gần hết lượt</Badge> : null}</View>, hide: !soon && !near },
              ]} />
            );
          })}</RowList>
        )}
      </Card>
    </>
  );
}
