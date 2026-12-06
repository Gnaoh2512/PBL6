// Port of web pages/portal/ReceptionOverview.jsx (mobile view): "Hôm nay tại quầy".
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WCard } from '../../components/ui/WebUI';
import { Badge } from '../../components/ui/Badge';
import { AlertBox, CardBody, EmptyState, LoadingCard, OvLink, PageTitle, PortalPage, RowAction, RowCard, RowList, TableCardHeader, TaskRow, TitleAction } from '../../components/ui/PortalUI';
import { Donut, Kpi, KpiStrip, ColumnChart, Legend, ROOM_STATUS, TASK_TYPE_META, addDays, compactVND, dayKey, hhmm, isOpenTask, localISODate, settledData, settledList, shortDay } from '../../components/ui/OverviewParts';
import { apiCall, formatDate, formatVND } from '../../services/portalApi';
import { COLORS, FONTS } from '../../utils/constants';

const ROWS = 5;
const num = (v: any) => Number(v) || 0;
const sum = (list: any[], fn: (x: any) => any) => list.reduce((s, x) => s + num(fn(x)), 0);
const totalOf = (b: any, folios: any) => num(folios?.[b.bookingCode]?.totalAmount ?? b.totalRoomCharge);
const balanceOf = (b: any, folios: any) => {
  const folio = folios?.[b.bookingCode];
  if (folio && folio.remainingBalance != null) return Math.max(0, num(folio.remainingBalance));
  return Math.max(0, num(b.totalRoomCharge) - num(b.depositPaid));
};
const guestsOf = (b: any) => num(b.guestCount) || 1;
const listOf = (result: any): any[] => {
  if (result?.status !== 'fulfilled') return [];
  const v = result.value;
  if (Array.isArray(v)) return v;
  return Array.isArray(v?.data) ? v.data : [];
};
const nightsOf = (b: any) => {
  if (num(b.nights)) return num(b.nights);
  const n = Math.round((new Date(dayKey(b.checkOutDate)).getTime() - new Date(dayKey(b.checkInDate)).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const shiftRevenue = (s: any) => (s?.totalRevenue != null ? num(s.totalRevenue) : num(s?.totalCashRevenue) + num(s?.totalBankRevenue) + num(s?.totalCardRevenue));
const roomLabel = (b: any) => (b.roomNumber ? `Phòng ${b.roomNumber}` : 'Chưa gán phòng');

const Strong = ({ children, color }: { children: React.ReactNode; color?: string }) => <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13, color: color || COLORS.text, textAlign: 'right' }}>{children as any}</AppText>;
const Sub = ({ children, align = 'right' }: { children: React.ReactNode; align?: 'left' | 'right' }) => <AppText style={{ marginTop: 2, fontSize: 12, color: COLORS.textMuted, textAlign: align }}>{children as any}</AppText>;
const GuestHeader = ({ b }: { b: any }) => (
  <View>
    <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13, color: COLORS.text }}>{b.customerName}</AppText>
    <Sub align="left">{`${b.bookingCode} · ${guestsOf(b)} khách${b.customerPhone ? ` · ${b.customerPhone}` : ''}`}</Sub>
  </View>
);
const RoomValue = ({ b }: { b: any }) => <View style={{ alignItems: 'flex-end' }}><Strong>{roomLabel(b)}</Strong><Sub>{b.roomType?.typeName || '—'}</Sub></View>;

export default function ReceptionOverviewScreen() {
  const nav = useNavigation<any>();
  const [raw, setRaw] = useState<any>({});
  const [folios, setFolios] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => { const t = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); return t.charAt(0).toUpperCase() + t.slice(1); });

  const load = useCallback(() => {
    setLoading(true);
    const get = (url: string) => apiCall(url, { silentError: true });
    return Promise.allSettled([get('/api/staff/bookings'), get('/api/admin/rooms'), get('/api/staff/cashier-shifts/current'), get('/api/staff/service-requests'), get('/api/staff/room-cleaning'), get('/api/staff/maintenance/requests')]).then((res) => {
      setRaw({ bookings: settledList(res[0]), rooms: settledList(res[1]), shift: settledData(res[2], null), service: listOf(res[3]), cleaning: listOf(res[4]), maintenance: listOf(res[5]) });
      setLoading(false);
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const due = (raw.bookings || []).filter((b: any) => b.status === 'CHECKED_IN' && dayKey(b.checkOutDate) === today).slice(0, 20);
    if (due.length === 0) return undefined;
    let cancelled = false;
    Promise.allSettled(due.map((b: any) => apiCall(`/api/public/bookings/${encodeURIComponent(b.bookingCode)}/folio`, { silentError: true }))).then((res) => {
      if (cancelled) return;
      const next: Record<string, any> = {};
      res.forEach((r: any, i) => { if (r.status === 'fulfilled' && r.value?.success && r.value.data) next[due[i].bookingCode] = r.value.data; });
      setFolios(next);
    });
    return () => { cancelled = true; };
  }, [raw.bookings, today]);

  const d = useMemo(() => {
    const { bookings = [], rooms = [], shift = null, service = [], cleaning = [], maintenance = [] } = raw;
    const pending = ['CONFIRMED', 'PENDING_DEPOSIT'];
    const arrivalsAll = bookings.filter((b: any) => dayKey(b.checkInDate) === today && [...pending, 'CHECKED_IN', 'CHECKED_OUT'].includes(b.status));
    const arrivals = arrivalsAll.filter((b: any) => pending.includes(b.status));
    const departuresAll = bookings.filter((b: any) => dayKey(b.checkOutDate) === today && ['CHECKED_IN', 'CHECKED_OUT'].includes(b.status));
    const departures = departuresAll.filter((b: any) => b.status === 'CHECKED_IN');
    const inHouse = bookings.filter((b: any) => b.status === 'CHECKED_IN');
    const overdue = bookings.filter((b: any) => b.status === 'CHECKED_IN' && dayKey(b.checkOutDate) && dayKey(b.checkOutDate) < today);
    const noShowRisk = bookings.filter((b: any) => pending.includes(b.status) && dayKey(b.checkInDate) && dayKey(b.checkInDate) < today);
    const pendingDeposit = bookings.filter((b: any) => b.status === 'PENDING_DEPOSIT');
    const tomorrow = addDays(today, 1);
    const arrivalsTomorrow = bookings.filter((b: any) => dayKey(b.checkInDate) === tomorrow && pending.includes(b.status));
    const roomCounts = rooms.reduce((m: Record<string, number>, r: any) => { const key = r.status === 'VACANT' ? 'AVAILABLE' : r.status; m[key] = (m[key] || 0) + 1; return m; }, {});
    const sellable = rooms.filter((r: any) => !['OUT_OF_SERVICE', 'MAINTENANCE'].includes(r.status)).length;
    const occupied = roomCounts.OCCUPIED || 0;
    const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    const alive = ['PENDING_DEPOSIT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'];
    const movement = days7.map((day) => ({ day, in: bookings.filter((b: any) => dayKey(b.checkInDate) === day && alive.includes(b.status)).length, out: bookings.filter((b: any) => dayKey(b.checkOutDate) === day && alive.includes(b.status)).length }));
    const openService = service.filter((t: any) => isOpenTask({ status: t.status }));
    const cleaningOpen = cleaning.filter((c: any) => ['PENDING', 'IN_PROGRESS'].includes(String(c.status).toUpperCase()));
    const cleaningAwaiting = cleaning.filter((c: any) => String(c.status).toUpperCase() === 'AWAITING_INSPECTION');
    const maintOpen = maintenance.filter((t: any) => ['OPEN', 'IN_PROGRESS'].includes(String(t.status).toUpperCase()));
    const maintAwaiting = maintenance.filter((t: any) => String(t.status).toUpperCase() === 'DONE');
    return {
      bookings, rooms, shift, arrivals, arrivalsAll, departures, departuresAll, inHouse, overdue, noShowRisk, pendingDeposit, arrivalsTomorrow,
      shiftRevenue: shiftRevenue(shift), roomCounts, sellable, occupied, occupancy: sellable ? Math.round((occupied / sellable) * 100) : 0, movement,
      guests: sum(inHouse, guestsOf), depositDue: sum(pendingDeposit, (b) => Math.max(0, num(b.depositRequired) - num(b.depositPaid))),
      collectToday: sum(departures, (b) => balanceOf(b, folios)),
      openService, cleaningOpen, cleaningAwaiting, maintOpen, maintAwaiting, queueTotal: openService.length + cleaningOpen.length + maintOpen.length,
    };
  }, [raw, today, folios]);

  const shiftOpen = d.shift?.status === 'OPEN';
  const v = (value: any) => (loading ? '…' : value);
  const goBookings = (keyword?: string) => nav.navigate('StaffBookings', keyword ? { keyword } : undefined);

  const queueRows = [
    { icon: TASK_TYPE_META.service.icon, label: 'Yêu cầu dịch vụ', sub: 'chờ xử lý / đang làm', value: d.openService.length, to: TASK_TYPE_META.service.route, tone: '' },
    { icon: TASK_TYPE_META.cleaning.icon, label: 'Dọn phòng', sub: 'chờ dọn / đang dọn', value: d.cleaningOpen.length, to: TASK_TYPE_META.cleaning.route, tone: '' },
    { icon: 'checkmark-done-outline' as any, label: 'Phòng chờ kiểm tra', sub: 'buồng phòng đã dọn xong, cần duyệt', value: d.cleaningAwaiting.length, to: 'StaffRooms', tone: d.cleaningAwaiting.length ? 'info' : '' },
    { icon: TASK_TYPE_META.maintenance.icon, label: 'Sự cố bảo trì', sub: 'chưa sửa xong', value: d.maintOpen.length, to: TASK_TYPE_META.maintenance.route, tone: d.maintOpen.length ? 'warning' : '' },
    { icon: 'clipboard-outline' as any, label: 'Chờ nghiệm thu', sub: 'kỹ thuật đã sửa xong', value: d.maintAwaiting.length, to: 'StaffMaintenance', tone: d.maintAwaiting.length ? 'info' : '' },
  ];
  const roomSegments = Object.entries(d.roomCounts as Record<string, number>).filter(([, value]) => value > 0).map(([status, value]) => ({ label: ROOM_STATUS[status]?.label || status, value, color: ROOM_STATUS[status]?.color || COLORS.border }));
  const inHouseRows = [...d.inHouse].sort((a: any, b: any) => String(dayKey(a.checkOutDate)).localeCompare(String(dayKey(b.checkOutDate))));
  const SeeAll = <OvLink onPress={() => goBookings()}>Tất cả →</OvLink>;

  return (
    <PortalPage onRefresh={load}>
      <PageTitle title="Hôm nay tại quầy" subtitle={dateLabel} divider={false}>
        <TitleAction variant="outline" icon="person-add-outline" title="Khách vãng lai" onPress={() => nav.navigate('StaffWalkin')} />
        <TitleAction variant="outline" icon="cash-outline" title="Ca thu ngân" onPress={() => nav.navigate('StaffShifts')} />
        <TitleAction icon="calendar-outline" title="Đặt phòng" onPress={() => goBookings()} style={{ flexBasis: '100%' }} />
      </PageTitle>

      {!loading && (
        <AlertBox tone={shiftOpen ? 'success' : 'warning'} icon={shiftOpen ? 'checkmark-circle' : 'warning'} linkLabel={shiftOpen ? 'Chi tiết ca →' : 'Mở ca →'} onLink={() => nav.navigate('StaffShifts')}>
          {shiftOpen ? `Ca thu ngân đang hoạt động, bắt đầu lúc ${hhmm(d.shift.startTime)}. Đã thu ${formatVND(d.shiftRevenue)} qua ${num(d.shift.transactionCount)} giao dịch.` : 'Ca thu ngân chưa mở. Hãy mở ca trước khi nhận thanh toán.'}
        </AlertBox>
      )}
      {!loading && d.overdue.length > 0 && (
        <AlertBox tone="error" icon="alarm" linkLabel="Xử lý →" onLink={() => goBookings()}>
          {`${d.overdue.length} khách quá hạn trả phòng: ${d.overdue.slice(0, 3).map((b: any) => `${b.customerName}${b.roomNumber ? ` (P.${b.roomNumber})` : ''}`).join(', ')}${d.overdue.length > 3 ? '…' : ''}`}
        </AlertBox>
      )}

      <KpiStrip>
        <Kpi label="Nhận phòng hôm nay" value={v(`${d.arrivalsAll.length - d.arrivals.length} / ${d.arrivalsAll.length}`)} sub={`đã nhận · còn ${d.arrivals.length} khách chưa đến`} icon="bi-box-arrow-in-right" tone="primary" onPress={() => goBookings()} />
        <Kpi label="Trả phòng hôm nay" value={v(`${d.departuresAll.length - d.departures.length} / ${d.departuresAll.length}`)} sub={d.collectToday > 0 ? `đã trả · còn thu ${compactVND(d.collectToday)}` : `đã trả · còn ${d.departures.length} phòng`} icon="bi-box-arrow-right" tone="info" onPress={() => goBookings()} />
        <Kpi label="Đang lưu trú" value={v(d.guests)} sub={`khách · ${d.inHouse.length} lượt đặt phòng`} icon="bi-people" tone="success" onPress={() => goBookings()} />
        <Kpi label="Công suất phòng" value={v(`${d.occupancy}%`)} sub={`${d.occupied}/${d.sellable || d.rooms.length} phòng có khách`} icon="bi-door-closed" tone="primary" onPress={() => nav.navigate('StaffRooms')} />
        <Kpi label="Phòng sẵn sàng" value={v(d.roomCounts.AVAILABLE || 0)} sub={`${d.roomCounts.CLEANING || 0} đang dọn · ${d.roomCounts.MAINTENANCE || 0} bảo trì`} icon="bi-door-open" tone="success" onPress={() => nav.navigate('StaffRooms')} />
        <Kpi label="Chờ đặt cọc" value={v(d.pendingDeposit.length)} sub={d.depositDue > 0 ? `cần thu ${compactVND(d.depositDue)}` : 'không có khoản chờ'} icon="bi-hourglass-split" tone="warning" onPress={() => goBookings()} />
        <Kpi label="Ngày mai đến" value={v(d.arrivalsTomorrow.length)} sub={`${sum(d.arrivalsTomorrow, guestsOf)} khách dự kiến`} icon="bi-calendar-plus" tone="info" onPress={() => goBookings()} />
        <Kpi label="Doanh thu ca" value={v(shiftOpen ? compactVND(d.shiftRevenue) : '—')} sub={shiftOpen ? `${num(d.shift.transactionCount)} giao dịch từ ${hhmm(d.shift.startTime)}` : 'chưa mở ca'} icon="bi-cash-stack" tone={shiftOpen ? 'success' : 'warning'} onPress={() => nav.navigate('StaffShifts')} />
      </KpiStrip>

      <View style={{ gap: 24 }}>
        <WCard>
          <TableCardHeader icon="enter-outline" title="Khách chờ nhận phòng" onRefresh={load} loading={loading} actions={SeeAll} />
          {loading ? <LoadingCard /> : d.arrivals.length === 0 ? <EmptyState icon="calendar-outline">Không còn khách nào chờ nhận phòng hôm nay.</EmptyState> : (
            <RowList>
              {d.arrivals.slice(0, ROWS).map((b: any) => {
                const deposit = num(b.depositRequired), paid = num(b.depositPaid), ok = deposit <= 0 || paid >= deposit;
                return (
                  <RowCard key={b.bookingCode} header={<GuestHeader b={b} />}
                    lines={[
                      { label: 'Phòng', value: <RoomValue b={b} /> },
                      { label: 'Lưu trú', value: <View style={{ alignItems: 'flex-end' }}><Strong>{`${nightsOf(b) || '—'} đêm`}</Strong><Sub>{`đến ${formatDate(b.checkOutDate)}`}</Sub></View> },
                      { label: 'Tiền cọc', value: deposit > 0 ? <View style={{ alignItems: 'flex-end', gap: 2 }}><Badge tone={ok ? 'success' : 'warning'}>{ok ? 'Đã cọc' : 'Chờ cọc'}</Badge><Sub>{`${compactVND(paid)} / ${compactVND(deposit)}`}</Sub></View> : <AppText style={{ fontSize: 13, color: COLORS.textMuted }}>Không yêu cầu</AppText> },
                    ]}
                    actions={<RowAction title={b.status === 'PENDING_DEPOSIT' ? 'Xác nhận cọc' : 'Nhận phòng'} onPress={() => goBookings(b.bookingCode)} />} />
                );
              })}
            </RowList>
          )}
        </WCard>

        <WCard>
          <TableCardHeader icon="exit-outline" title="Khách chờ trả phòng" onRefresh={load} loading={loading} actions={SeeAll} />
          {loading ? <LoadingCard /> : d.departures.length === 0 ? <EmptyState icon="calendar-outline">Không còn khách nào chờ trả phòng hôm nay.</EmptyState> : (
            <RowList>
              {d.departures.slice(0, ROWS).map((b: any) => {
                const left = balanceOf(b, folios);
                return (
                  <RowCard key={b.bookingCode} header={<GuestHeader b={b} />}
                    lines={[
                      { label: 'Phòng', value: <RoomValue b={b} /> },
                      { label: 'Đã ở', value: <View style={{ alignItems: 'flex-end' }}><Strong>{`${nightsOf(b) || '—'} đêm`}</Strong><Sub>{`từ ${formatDate(b.checkInDate)}`}</Sub></View> },
                      { label: 'Còn phải thu', value: <View style={{ alignItems: 'flex-end' }}><Strong color={left > 0 ? COLORS.error : undefined}>{left > 0 ? formatVND(left) : 'Đã thanh toán'}</Strong><Sub>{`tổng ${formatVND(totalOf(b, folios))}`}</Sub></View> },
                    ]}
                    actions={<RowAction title="Trả phòng" onPress={() => goBookings(b.bookingCode)} />} />
                );
              })}
            </RowList>
          )}
        </WCard>

        <WCard>
          <TableCardHeader icon="list-outline" title={`Việc đang chờ (${loading ? '…' : d.queueTotal})`} />
          {loading ? <LoadingCard /> : queueRows.map((q, i) => <TaskRow key={q.label} first={i === 0} icon={q.icon} tone={q.tone as any} title={q.label} sub={q.sub} count={q.value} onPress={() => nav.navigate(q.to)} />)}
        </WCard>

        <WCard>
          <TableCardHeader icon="grid-outline" title="Tình trạng phòng" actions={<OvLink onPress={() => nav.navigate('StaffRooms')}>Quản lý phòng →</OvLink>} />
          <CardBody>{loading ? <LoadingCard /> : roomSegments.length === 0 ? <EmptyState icon="bed-outline">Chưa có dữ liệu phòng.</EmptyState> : <Donut centerLabel="Phòng" segments={roomSegments} />}</CardBody>
        </WCard>

        <WCard>
          <TableCardHeader icon="people-outline" title="Khách đang lưu trú" actions={SeeAll} />
          {loading ? <LoadingCard /> : inHouseRows.length === 0 ? <EmptyState icon="people-outline">Hiện không có khách lưu trú.</EmptyState> : (
            <RowList>
              {inHouseRows.slice(0, ROWS).map((b: any) => {
                const left = Math.round((new Date(dayKey(b.checkOutDate)).getTime() - new Date(today).getTime()) / 86400000);
                return (
                  <RowCard key={b.bookingCode} header={<GuestHeader b={b} />}
                    lines={[
                      { label: 'Phòng', value: <RoomValue b={b} /> },
                      { label: 'Trả phòng', value: formatDate(b.checkOutDate) },
                      { label: 'Còn lại', value: <Badge tone={left < 0 ? 'error' : left === 0 ? 'warning' : 'muted'}>{left < 0 ? `Quá ${-left} ngày` : left === 0 ? 'Hôm nay' : `${left} đêm`}</Badge> },
                    ]} />
                );
              })}
            </RowList>
          )}
        </WCard>

        <WCard>
          <TableCardHeader icon="swap-horizontal" title="Lượt đến / đi 7 ngày tới" />
          <CardBody>
            {loading ? <LoadingCard /> : (
              <>
                <ColumnChart columns={d.movement.map((m) => ({ key: m.day, top: shortDay(m.day).dow, bottom: shortDay(m.day).dm, parts: [{ name: 'Đến', value: m.in, color: COLORS.primary }, { name: 'Đi', value: m.out, color: COLORS.info }] }))} />
                <Legend items={[{ label: 'Khách đến', color: COLORS.primary }, { label: 'Khách đi', color: COLORS.info }]} />
              </>
            )}
          </CardBody>
        </WCard>

        {!loading && (d.pendingDeposit.length > 0 || d.noShowRisk.length > 0) && (
          <WCard>
            <TableCardHeader icon="flag-outline" title="Cần theo dõi" onRefresh={load} loading={loading} />
            {d.pendingDeposit.length > 0 && <TaskRow first icon="cash-outline" tone="warn" title={`${d.pendingDeposit.length} đặt phòng đang chờ đặt cọc`} sub={`${d.depositDue > 0 ? `Cần thu ${formatVND(d.depositDue)}. ` : ''}Xác nhận khi đã nhận tiền cọc, hoặc liên hệ khách`} onPress={() => goBookings()} />}
            {d.noShowRisk.length > 0 && <TaskRow first={d.pendingDeposit.length === 0} icon="person-remove-outline" tone="warn" title={`${d.noShowRisk.length} khách chưa đến dù đã quá ngày nhận phòng`} sub="Liên hệ khách hoặc hủy đặt phòng" onPress={() => goBookings()} />}
          </WCard>
        )}
      </View>
    </PortalPage>
  );
}
