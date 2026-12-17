import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import TableCardHeader from "../../components/common/TableCardHeader";
import { apiCall, formatDate, formatVND } from "../../services/api";
import {
  BOOKING_STATUS,
  BarList,
  CardTitle,
  ColumnChart,
  Donut,
  EQUIPMENT_STATUS,
  Empty,
  Kpi,
  Legend,
  Loading,
  ROLE_SHORT,
  ROOM_STATUS,
  StackBar,
  TASK_TYPE_META,
  addDays,
  compactVND,
  dayKey,
  formatHours,
  hhmm,
  hoursSince,
  localISODate,
  priorityRank,
  settledList,
  shortDay,
  toTime,
} from "./overviewParts";

const TABS = [
  { id: "summary", label: "Tổng quan", icon: "bi-speedometer2" },
  { id: "bookings", label: "Đặt phòng", icon: "bi-calendar-check" },
  { id: "ops", label: "Phòng & vận hành", icon: "bi-door-open" },
  { id: "staff", label: "Nhân sự & ca", icon: "bi-people" },
  { id: "money", label: "Doanh thu & hội viên", icon: "bi-cash-stack" },
];

const SLA_HOURS = { service: 1, cleaning: 3, maintenance: 24 };
const ALIVE_BOOKING = ["PENDING_DEPOSIT", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"];
const STAYING_BOOKING = ["PENDING_DEPOSIT", "CONFIRMED", "CHECKED_IN"];
const STAFF_ROLES = ["RECEPTIONIST", "HOUSEKEEPING", "MAINTENANCE", "SERVICE_STAFF"];
const normRole = (r) => String(r || "").replace("ROLE_", "");
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const sum = (arr, fn) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
const sumBy = sum;

const normalizeTasks = ({ maintenance, cleaning, service }) => [
  ...maintenance.map((t) => ({
    type: "maintenance",
    key: `m${t.requestId}`,
    status: String(t.status || "").toUpperCase(),
    priority: t.priority || "MEDIUM",
    room: t.roomNumber,
    title: t.title || t.equipmentName || "Sự cố",
    assignee: t.assignedToStaff,
    since: t.reportedAt,
    started: t.startedAt,
    done: t.completedAt,
    awaiting: String(t.status).toUpperCase() === "DONE",
  })),
  ...cleaning.map((t) => ({
    type: "cleaning",
    key: `c${t.cleaningId}`,
    status: String(t.status || "").toUpperCase(),
    priority: t.priority || "MEDIUM",
    room: t.roomNumber,
    title: `Dọn phòng ${t.roomNumber || ""}`.trim(),
    assignee: t.assignedToName,
    since: t.requestedAt,
    started: t.startedAt,
    done: t.completedAt,
    awaiting: String(t.status).toUpperCase() === "AWAITING_INSPECTION",
  })),
  ...service.map((t) => ({
    type: "service",
    key: `s${t.serviceRequestId}`,
    status: String(t.status || "").toUpperCase(),
    priority: "NORMAL",
    room: t.roomNumber,
    title: `${t.serviceName || "Dịch vụ"}${t.quantity > 1 ? ` × ${t.quantity}` : ""}`,
    assignee: t.assignedToStaff,
    since: t.requestedAt,
    started: null,
    done: t.completedAt,
    awaiting: false,
  })),
];

const isFinished = (t) => ["COMPLETED", "CONFIRMED", "CANCELED", "CANCELLED", "DONE", "AWAITING_INSPECTION", "REJECTED"].includes(t.status);
const isOpen = (t) => !isFinished(t);

export default function ManagerOverview() {
  const [tab, setTab] = useState("summary");
  const [loading, setLoading] = useState(true);
  const [raw, setRaw] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()));

  useEffect(() => {
    let active = true;
    const get = (url) => apiCall(url, { silentError: true });
    Promise.allSettled([
      get("/api/admin/rooms"),
      get("/api/staff/bookings"),
      get("/api/staff/service-requests"),
      get("/api/staff/maintenance/requests"),
      get("/api/staff/room-cleaning"),
      get("/api/staff/cashier-shifts"),
      get("/api/admin/equipment"),
      get(`/api/admin/schedules?workDate=${today}`),
      get("/api/admin/loyalty/customers"),
      get("/api/admin/vouchers"),
      get("/api/admin/schedules/staff"),
    ]).then((r) => {
      if (!active) return;
      setRaw({
        rooms: settledList(r[0]),
        bookings: settledList(r[1]),
        service: settledList(r[2]),
        maintenance: settledList(r[3]),
        cleaning: settledList(r[4]),
        cashier: settledList(r[5]),
        equipment: settledList(r[6]),
        schedules: settledList(r[7]),
        customers: settledList(r[8]),
        vouchers: settledList(r[9]),
        accounts: settledList(r[10]),
      });
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [today, reloadKey]);

  const reload = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const d = useMemo(() => derive(raw, today), [raw, today]);

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Tổng quan quản trị</h2>
          <p style={{ textTransform: "capitalize" }}>{dateLabel} · số liệu tổng hợp trực tiếp từ hệ thống</p>
        </div>
        <div className="ov-actions">
          <Link className="hc-btn hc-btn-primary" to="/admin/reports">
            <i className="bi bi-bar-chart-line"></i> Báo cáo chi tiết
          </Link>
          <Link className="hc-btn hc-btn-outline" to="/admin/schedules">
            <i className="bi bi-calendar-week"></i> Lịch làm việc
          </Link>
        </div>
      </div>

      <div className="hc-card tc-tabcard">
        <div className="tc-tabs" role="tablist" aria-label="Chọn nhóm số liệu">
          {TABS.map((tb) => (
            <button key={tb.id} type="button" role="tab" aria-selected={tab === tb.id} className={`hc-btn hc-btn-sm ${tab === tb.id ? "hc-btn-primary" : "hc-btn-outline"}`} onClick={() => setTab(tb.id)}>
              <i className={`bi ${tb.icon}`}></i>
              <span>{tb.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={reload} disabled={loading}>
          <i className={`bi bi-arrow-clockwise ${loading ? "tc-spin" : ""}`}></i> Làm mới
        </button>
      </div>

      {loading ? (
        <div className="hc-card">
          <Loading pad={60} />
        </div>
      ) : (
        <>
          {tab === "summary" && <SummaryTab d={d} />}
          {tab === "bookings" && <BookingsTab d={d} />}
          {tab === "ops" && <OpsTab d={d} />}
          {tab === "staff" && <StaffTab d={d} />}
          {tab === "money" && <MoneyTab d={d} />}
        </>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Data derivation                                                         */
/* ====================================================================== */
function derive(raw, today) {
  const { rooms = [], bookings = [], equipment = [], schedules = [], customers = [], vouchers = [], accounts = [], cashier = [] } = raw;
  const tasks = normalizeTasks({ maintenance: raw.maintenance || [], cleaning: raw.cleaning || [], service: raw.service || [] });

  /* rooms */
  const roomCounts = rooms.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
  const occupied = roomCounts.OCCUPIED || 0;
  const sellable = rooms.filter((r) => !["OUT_OF_SERVICE", "MAINTENANCE"].includes(r.status)).length;
  const occupancy = pct(occupied, sellable || rooms.length);
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => (a ?? 0) - (b ?? 0)).map((f) => ({ floor: f, rooms: rooms.filter((r) => r.floor === f).sort((a, b) => String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true })) }));

  /* bookings */
  const alive = bookings.filter((b) => ALIVE_BOOKING.includes(b.status));
  const inHouse = bookings.filter((b) => b.status === "CHECKED_IN");
  const arrivals = bookings.filter((b) => dayKey(b.checkInDate) === today && ["CONFIRMED", "PENDING_DEPOSIT"].includes(b.status));
  const departures = bookings.filter((b) => dayKey(b.checkOutDate) === today && b.status === "CHECKED_IN");
  // Everything scheduled for today, finished or not (same definition as the reception overview)
  const arrivalsToday = bookings.filter((b) => dayKey(b.checkInDate) === today && ["CONFIRMED", "PENDING_DEPOSIT", "CHECKED_IN", "CHECKED_OUT"].includes(b.status));
  const departuresToday = bookings.filter((b) => dayKey(b.checkOutDate) === today && ["CHECKED_IN", "CHECKED_OUT"].includes(b.status));
  const overdueOut = bookings.filter((b) => b.status === "CHECKED_IN" && dayKey(b.checkOutDate) < today);
  const noShow = bookings.filter((b) => ["CONFIRMED", "PENDING_DEPOSIT"].includes(b.status) && dayKey(b.checkInDate) < today);
  const pendingDeposit = bookings.filter((b) => b.status === "PENDING_DEPOSIT");
  const statusCounts = bookings.reduce((m, b) => ((m[b.status] = (m[b.status] || 0) + 1), m), {});
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const movement = days7.map((day) => ({
    day,
    in: bookings.filter((b) => dayKey(b.checkInDate) === day && STAYING_BOOKING.concat("CHECKED_OUT").includes(b.status)).length,
    out: bookings.filter((b) => dayKey(b.checkOutDate) === day && STAYING_BOOKING.concat("CHECKED_OUT").includes(b.status)).length,
  }));
  const forecast = days7.map((day) => {
    const nights = bookings.filter((b) => STAYING_BOOKING.includes(b.status) && dayKey(b.checkInDate) <= day && day < dayKey(b.checkOutDate)).length;
    return { day, nights, pct: Math.min(100, pct(nights, rooms.length || 1)) };
  });
  const byType = Object.values(
    alive.reduce((m, b) => {
      const name = b.roomType?.typeName || "Chưa rõ";
      m[name] = m[name] || { name, count: 0, revenue: 0, nights: 0 };
      m[name].count += 1;
      m[name].revenue += Number(b.totalRoomCharge) || 0;
      m[name].nights += Number(b.nights) || 0;
      return m;
    }, {}),
  ).sort((a, b) => b.revenue - a.revenue);
  const adr = alive.length ? sumBy(alive, (b) => b.priceAppliedPerNight) / alive.length : 0;
  const avgNights = alive.length ? sumBy(alive, (b) => b.nights) / alive.length : 0;
  const avgGuests = alive.length ? sumBy(alive, (b) => b.guestCount || 1) / alive.length : 0;
  const lostCount = (statusCounts.CANCELED || 0) + (statusCounts.EXPIRED || 0) + (statusCounts.NO_SHOW || 0);
  const cancelRate = pct(lostCount, bookings.length);
  const recent = [...bookings].sort((a, b) => (b.bookingId || 0) - (a.bookingId || 0)).slice(0, 6);

  /* tasks */
  const taskStats = ["cleaning", "maintenance", "service"].map((type) => {
    const list = tasks.filter((t) => t.type === type);
    const open = list.filter(isOpen);
    const finished = list.filter((t) => ["COMPLETED", "CONFIRMED", "DONE"].includes(t.status) && toTime(t.since) && toTime(t.done));
    const avg = finished.length ? sumBy(finished, (t) => (toTime(t.done) - toTime(t.since)) / 3600000) / finished.length : null;
    return {
      type,
      open: open.length,
      waiting: open.filter((t) => t.status !== "IN_PROGRESS" && t.status !== "DELIVERING").length,
      progress: open.filter((t) => t.status === "IN_PROGRESS" || t.status === "DELIVERING").length,
      awaiting: list.filter((t) => t.awaiting).length,
      unassigned: open.filter((t) => !t.assignee).length,
      urgent: open.filter((t) => priorityRank(t.priority) <= 2).length,
      avg,
      done: finished.length,
    };
  });
  const openTasks = tasks.filter(isOpen);
  const lateTasks = openTasks
    .map((t) => ({ ...t, late: hoursSince(t.since) - SLA_HOURS[t.type] }))
    .filter((t) => t.late > 0)
    .sort((a, b) => b.late - a.late);
  const unassignedTotal = sumBy(taskStats, (s) => s.unassigned);
  const topUnassigned = [...taskStats].sort((a, b) => b.unassigned - a.unassigned)[0];
  const urgentMaint = openTasks.filter((t) => t.type === "maintenance" && priorityRank(t.priority) <= 2);

  /* equipment */
  const eqCounts = equipment.reduce((m, e) => ((m[String(e.status || "WORKING").toUpperCase()] = (m[String(e.status || "WORKING").toUpperCase()] || 0) + 1), m), {});
  const eqIssues = equipment
    .filter((e) => ["BROKEN", "UNDER_REPAIR"].includes(String(e.status).toUpperCase()))
    .sort((a, b) => (toTime(b.updatedAt) || 0) - (toTime(a.updatedAt) || 0) || (b.equipmentId || 0) - (a.equipmentId || 0));

  /* staff */
  const scheduled = schedules.filter((s) => !["OFF"].includes(String(s.status || "").toUpperCase()));
  const shiftGroups = Object.values(
    scheduled.reduce((m, s) => {
      const key = s.shiftId || s.shiftName || s.shift?.shiftName || "?";
      m[key] = m[key] || { key, name: s.shiftName || s.shift?.shiftName || "Ca làm việc", start: s.startTime || s.shift?.startTime, end: s.endTime || s.shift?.endTime, people: [] };
      m[key].people.push(s);
      return m;
    }, {}),
  ).sort((a, b) => String(hhmm(a.start)).localeCompare(String(hhmm(b.start))));
  const activeAccounts = accounts.filter((a) => String(a.status || "ACTIVE").toUpperCase() === "ACTIVE");
  const coverage = STAFF_ROLES.map((role) => {
    const total = activeAccounts.filter((a) => normRole(a.role?.roleCode ?? a.roleCode) === role).length;
    const names = new Set(scheduled.filter((s) => normRole(s.roleCode || s.role) === role).map((s) => s.accountId));
    return { role, total, today: names.size };
  });
  const uncovered = coverage.filter((c) => c.today === 0);
  const absent = schedules.filter((s) => String(s.status || "").toUpperCase() === "ABSENT");
  const openCashier = cashier.filter((s) => String(s.status).toUpperCase() === "OPEN");

  /* money */
  const days14 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const rev = (from, to = today) => cashier.filter((s) => dayKey(s.startTime) >= from && dayKey(s.startTime) <= to);
  const split = (list) => {
    const cash = sumBy(list, (s) => s.totalCashRevenue);
    const bank = sumBy(list, (s) => s.totalBankRevenue);
    const card = sumBy(list, (s) => s.totalCardRevenue);
    const total = sumBy(list, (s) => s.totalRevenue);
    return { cash, bank, card, other: Math.max(0, total - cash - bank - card), total, refund: sumBy(list, (s) => s.totalRefund), tx: sumBy(list, (s) => s.transactionCount) };
  };
  const revToday = split(rev(today, today));
  const rev7 = split(rev(addDays(today, -6)));
  const rev30 = split(rev(addDays(today, -29)));
  const revDays = days14.map((day) => ({ day, ...split(rev(day, day)) }));

  /* loyalty */
  const tiers = Object.values(
    customers.reduce((m, c) => {
      const key = c.tierCode || "NONE";
      m[key] = m[key] || { key, label: String(c.tierName || key).replace(/\s*\(.*\)/, "").replace("Hạng ", ""), value: 0, spent: 0 };
      m[key].value += 1;
      m[key].spent += Number(c.totalSpent) || 0;
      return m;
    }, {}),
  );
  const topCustomers = [...customers].sort((a, b) => (Number(b.totalSpent) || 0) - (Number(a.totalSpent) || 0)).slice(0, 5);

  /* vouchers */
  const activeVouchers = vouchers.filter((v) => v.isActive && (!v.endDate || dayKey(v.endDate) >= today));
  const expiring = activeVouchers.filter((v) => v.endDate && dayKey(v.endDate) <= addDays(today, 7));
  const nearLimit = activeVouchers.filter((v) => v.usageLimit && (v.usedCount || 0) / v.usageLimit >= 0.8);

  /* alerts */
  const alerts = [];
  if (overdueOut.length) alerts.push({ tone: "danger", icon: "bi-alarm-fill", text: `${overdueOut.length} khách quá hạn trả phòng`, to: "/staff/bookings" });
  if (noShow.length) alerts.push({ tone: "warning", icon: "bi-person-x", text: `${noShow.length} khách chưa đến dù đã quá ngày nhận phòng`, to: "/staff/bookings" });
  if (pendingDeposit.length) alerts.push({ tone: "warning", icon: "bi-cash-coin", text: `${pendingDeposit.length} đặt phòng đang chờ đặt cọc`, to: "/staff/bookings" });
  if (urgentMaint.length) alerts.push({ tone: "danger", icon: "bi-tools", text: `${urgentMaint.length} sự cố bảo trì cao / khẩn cấp chưa xong`, to: "/staff/maintenance" });
  if (unassignedTotal) alerts.push({ tone: "warning", icon: "bi-person-dash", text: `${unassignedTotal} việc chưa có người phụ trách`, to: TASK_TYPE_META[topUnassigned.type].link });
  if (lateTasks.length) alerts.push({ tone: "danger", icon: "bi-hourglass-bottom", text: `${lateTasks.length} việc chờ lâu hơn mức dự kiến`, to: TASK_TYPE_META[lateTasks[0].type].link });
  const awaitingTotal = sumBy(taskStats, (s) => s.awaiting);
  if (awaitingTotal) alerts.push({ tone: "info", icon: "bi-patch-check", text: `${awaitingTotal} việc đã làm xong, chờ kiểm tra / nghiệm thu`, to: taskStats.find((s) => s.type === "cleaning").awaiting ? "/staff/rooms" : "/staff/maintenance" });
  if (eqIssues.length) alerts.push({ tone: "warning", icon: "bi-cpu", text: `${eqIssues.length} thiết bị đang hỏng hoặc đang sửa`, to: "/admin/equipment" });
  if (uncovered.length) alerts.push({ tone: "danger", icon: "bi-calendar-x", text: `Hôm nay chưa xếp ai trực: ${uncovered.map((c) => ROLE_SHORT[c.role]).join(", ")}`, to: "/admin/schedules" });
  if (!openCashier.length && cashier.length) alerts.push({ tone: "warning", icon: "bi-cash-coin", text: "Chưa có ca thu ngân nào đang mở", to: "/staff/shifts" });
  if (expiring.length) alerts.push({ tone: "info", icon: "bi-ticket-perforated", text: `${expiring.length} ưu đãi sắp hết hạn trong 7 ngày`, to: "/admin/vouchers" });

  return {
    today, rooms, roomCounts, occupied, sellable, occupancy, floors,
    bookings, arrivalsToday, departuresToday, alive, inHouse, guests: sumBy(inHouse, (b) => b.guestCount || 1), arrivals, departures, overdueOut, noShow, pendingDeposit, statusCounts, movement, forecast, byType, adr, avgNights, avgGuests, cancelRate, recent,
    tasks, taskStats, openTasks, lateTasks, unassignedTotal, urgentMaint,
    equipment, eqCounts, eqIssues,
    schedules, shiftGroups, coverage, uncovered, absent, openCashier, cashier,
    revToday, rev7, rev30, revDays,
    customers, tiers, topCustomers,
    vouchers, activeVouchers, expiring, nearLimit,
    alerts,
  };
}

/* ====================================================================== */
/* Tab: Summary                                                            */
/* ====================================================================== */
function SummaryTab({ d }) {
  const roomSegments = Object.entries(d.roomCounts).map(([status, value]) => ({ label: ROOM_STATUS[status]?.label || status, value, color: ROOM_STATUS[status]?.color || "var(--hc-border)" }));
  return (
    <>
      <div className="ov-kpis">
        <Kpi label="Công suất phòng" value={`${d.occupancy}%`} sub={`${d.occupied}/${d.sellable || d.rooms.length} phòng có khách`} icon="bi-door-closed" tone="primary" to="/admin/rooms" />
        <Kpi label="Khách đang lưu trú" value={d.guests} sub={`${d.inHouse.length} lượt đặt phòng`} icon="bi-people" tone="success" to="/staff/bookings" />
        <Kpi label="Đến / đi hôm nay" value={`${d.arrivalsToday.length} / ${d.departuresToday.length}`} sub={`còn ${d.arrivals.length} chờ nhận · ${d.departures.length} chờ trả`} icon="bi-arrow-left-right" tone="info" to="/staff/bookings" />
        <Kpi label="Thu hôm nay" value={compactVND(d.revToday.total)} sub={`${compactVND(d.rev7.total)} trong 7 ngày`} icon="bi-cash-stack" tone="success" to="/admin/reports" />
        <Kpi label="Việc đang tồn" value={d.openTasks.length} sub={`${d.lateTasks.length} việc quá hạn`} icon="bi-list-task" tone={d.lateTasks.length ? "danger" : "primary"} />
        <Kpi label="Chờ đặt cọc" value={d.pendingDeposit.length} sub="cần theo dõi" icon="bi-hourglass-split" tone="warning" to="/staff/bookings" />
        <Kpi label="Thiết bị cần xử lý" value={d.eqIssues.length} sub={`${d.equipment.length} thiết bị tổng`} icon="bi-cpu" tone={d.eqIssues.length ? "warning" : "success"} to="/admin/equipment" />
        <Kpi label="Nhân sự trực hôm nay" value={new Set(d.schedules.filter((s) => String(s.status).toUpperCase() !== "OFF").map((s) => s.accountId)).size} sub={d.absent.length ? `${d.absent.length} vắng mặt` : "không ai vắng"} icon="bi-person-badge" tone="primary" to="/admin/schedules" />
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-exclamation-diamond">Cần chú ý ngay</CardTitle>
            {d.alerts.length > 3 && <span className="ov-muted ov-more">+{d.alerts.length - 3} mục khác</span>}
          </div>
          {d.alerts.length === 0 ? (
            <Empty icon="bi-check2-circle">Không có vấn đề nào cần xử lý. Mọi thứ đang ổn.</Empty>
          ) : (
            <div className="ov-tasks">
              {d.alerts.slice(0, 3).map((a) => (
                <Link key={a.text} to={a.to} className="ov-task">
                  <span className={`ov-task-room is-${a.tone}`}>
                    <i className={`bi ${a.icon}`}></i>
                  </span>
                  <span className="ov-task-copy">
                    <b>{a.text}</b>
                  </span>
                  <i className="bi bi-chevron-right"></i>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-grid-3x3-gap">Tình trạng phòng</CardTitle>
            <Link className="ov-link" to="/admin/rooms">
              Quản lý phòng →
            </Link>
          </div>
          <div className="hc-card-body">{d.rooms.length === 0 ? <Empty icon="bi-door-closed">Chưa có dữ liệu phòng.</Empty> : <StackBar horizontal centerLabel="Phòng" segments={roomSegments} />}</div>
        </div>
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-graph-up">Dự báo công suất 7 ngày tới</CardTitle>
          </div>
          <div className="hc-card-body ov-chart-body">
            <ColumnChart
              columns={d.forecast.map((f) => ({ key: f.day, top: shortDay(f.day).dow, bottom: shortDay(f.day).dm, parts: [{ name: "Công suất", value: f.pct, color: "var(--hc-primary)" }] }))}
              format={(v) => `${v}%`}
              defaultIndex={0}
              defaultLabel="Hôm nay"
            />
            <p className="ov-card-note">Tính theo các đặt phòng đã xác nhận và đang lưu trú, trên tổng số phòng.</p>
          </div>
        </div>
        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-arrow-left-right">Lượt đến / đi 7 ngày tới</CardTitle>
          </div>
          <div className="hc-card-body ov-chart-body">
            <ColumnChart
              columns={d.movement.map((m) => ({
                key: m.day,
                top: shortDay(m.day).dow,
                bottom: shortDay(m.day).dm,
                parts: [
                  { name: "Đến", value: m.in, color: "var(--hc-primary)" },
                  { name: "Đi", value: m.out, color: "var(--hc-info)" },
                ],
              }))}
              defaultIndex={0}
              defaultLabel="Hôm nay"
            />
            <Legend items={[{ label: "Khách đến", color: "var(--hc-primary)" }, { label: "Khách đi", color: "var(--hc-info)" }]} />
          </div>
        </div>
      </div>
    </>
  );
}

/* ====================================================================== */
/* Tab: Bookings                                                           */
/* ====================================================================== */
function BookingsTab({ d }) {
  const statusItems = Object.entries(BOOKING_STATUS).map(([k, v]) => ({ key: k, label: v.label, value: d.statusCounts[k] || 0, color: v.color }));
  return (
    <>
      <div className="ov-kpis">
        <Kpi label="Tổng đặt phòng" value={d.bookings.length} sub={`${d.alive.length} còn hiệu lực`} icon="bi-journal-text" tone="primary" />
        <Kpi label="Giá phòng TB / đêm" value={compactVND(d.adr)} sub="trung bình theo đặt phòng" icon="bi-tag" tone="success" />
        <Kpi label="Số đêm TB" value={d.avgNights.toFixed(1)} sub={`${d.avgGuests.toFixed(1)} khách / đặt phòng`} icon="bi-moon-stars" tone="info" />
        <Kpi label="Tỷ lệ hủy / hết hạn" value={`${d.cancelRate}%`} sub={`${(d.statusCounts.CANCELED || 0) + (d.statusCounts.EXPIRED || 0) + (d.statusCounts.NO_SHOW || 0)} đặt phòng (gồm không đến)`} icon="bi-x-octagon" tone={d.cancelRate > 25 ? "danger" : "warning"} />
      </div>

      <div className="hc-card ov-full">
        <div className="hc-card-header">
          <CardTitle icon="bi-pie-chart">Đặt phòng theo trạng thái</CardTitle>
        </div>
        <div className="hc-card-body">
          {d.bookings.length ? (
            <>
              <div className="ov-status-grid">
                <BarList items={statusItems.filter((s) => ["PENDING_DEPOSIT", "CONFIRMED", "CHECKED_IN"].includes(s.key))} total={Math.max(1, d.bookings.length)} />
                <BarList items={statusItems.filter((s) => ["CANCELED", "EXPIRED", "NO_SHOW"].includes(s.key))} total={Math.max(1, d.bookings.length)} />
              </div>
              <div className="ov-status-bottom">
                <BarList items={statusItems.filter((s) => s.key === "CHECKED_OUT")} total={Math.max(1, d.bookings.length)} />
              </div>
            </>
          ) : (
            <Empty icon="bi-calendar-x">Chưa có đặt phòng.</Empty>
          )}
        </div>
      </div>

      <div className="ov-two is-equal">
<div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-building">Hạng phòng bán chạy</CardTitle>
          </div>
          <div className="hc-card-body flush u-scroll-x">
            {d.byType.length === 0 ? (
              <Empty icon="bi-building">Chưa có dữ liệu.</Empty>
            ) : (
              <table className="hc-table ov-table">
                <thead>
                  <tr>
                    <th>Hạng phòng</th>
                    <th>Lượt đặt</th>
                    <th>Số đêm</th>
                    <th>Giá trị phòng</th>
                  </tr>
                </thead>
                <tbody>
                  {d.byType.slice(0, 3).map((t) => (
                    <tr key={t.name}>
                      <td>
                        <strong>{t.name}</strong>
                      </td>
                      <td>{t.count}</td>
                      <td>{t.nights}</td>
                      <td className="u-nowrap">{formatVND(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-clock-history">Đặt phòng gần đây</CardTitle>
            <Link className="ov-link" to="/staff/bookings">
              Xem tất cả →
            </Link>
          </div>
          {d.recent.length === 0 ? (
            <Empty icon="bi-calendar-x">Chưa có đặt phòng.</Empty>
          ) : (
            <div className="hc-card-body flush u-scroll-x">
              <table className="hc-table ov-table">
                <thead>
                  <tr>
                    <th>Khách</th>
                    <th>Phòng</th>
                    <th>Lưu trú</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recent.slice(0, 3).map((b) => {
                    const meta = BOOKING_STATUS[b.status] || { label: b.status, badge: "hc-badge-muted" };
                    return (
                      <tr key={b.bookingCode}>
                        <td>
                          <strong>{b.customerName}</strong>
                        </td>
                        <td>
                          {b.roomNumber ? `${b.roomNumber} · ` : ""}
                          {b.roomType?.typeName || "—"}
                        </td>
                        <td className="u-nowrap">
                          {formatDate(b.checkInDate)} – {formatDate(b.checkOutDate)}
                        </td>
                        <td>
                          <span className={`hc-badge ${meta.badge}`}>{meta.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {d.pendingDeposit.length > 0 && (
        <div className="hc-card ov-full">
          <div className="hc-card-header">
            <CardTitle icon="bi-hourglass-split">Đang chờ đặt cọc ({d.pendingDeposit.length})</CardTitle>
            <Link className="ov-link" to="/staff/bookings">
              Xử lý →
            </Link>
          </div>
          <div className="hc-card-body flush u-scroll-x">
            <table className="hc-table ov-table">
              <thead>
                <tr>
                  <th>Mã đặt phòng</th>
                  <th>Khách</th>
                  <th>Nhận phòng</th>
                  <th>Cần cọc</th>
                  <th>Liên hệ</th>
                </tr>
              </thead>
              <tbody>
                {d.pendingDeposit.slice(0, 8).map((b) => (
                  <tr key={b.bookingCode}>
                    <td>
                      <strong>{b.bookingCode}</strong>
                    </td>
                    <td>{b.customerName}</td>
                    <td className="u-nowrap">{formatDate(b.checkInDate)}</td>
                    <td className="u-nowrap">{formatVND(b.depositRequired)}</td>
                    <td>{b.customerPhone || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

/* ====================================================================== */
/* Tab: Rooms & operations                                                 */
/* ====================================================================== */
function OpsTab({ d }) {
  return (
    <>
      <div className="hc-card ov-full">
        <TableCardHeader icon="bi-list-task" title="Hàng đợi công việc" subtitle="Số việc đang tồn, ai chưa nhận và thời gian xử lý trung bình theo từng bộ phận" />
        <div className="rp-card-body">
          <div className="rp-ops-grid ov-ops-3">
            {d.taskStats.map((s) => {
              const meta = TASK_TYPE_META[s.type];
              return (
                <div className="rp-ops-tile ov-ops-tile" key={s.type}>
                  <div className="ov-ops-tile-head">
                    <div className="rp-ops-title">
                      <i className={`bi ${meta.icon}`}></i> {s.type === "service" ? "Yêu cầu dịch vụ" : meta.label}
                    </div>
                    <Link className="ov-link" to={meta.link}>
                      Mở →
                    </Link>
                  </div>
                  <div className="rp-ops-main">{s.open}</div>
                  <div className="ov-tile-sub">việc đang tồn</div>
                  <dl className="ov-dl">
                    <div>
                      <dt>Chờ xử lý</dt>
                      <dd>{s.waiting}</dd>
                    </div>
                    <div>
                      <dt>Đang làm</dt>
                      <dd>{s.progress}</dd>
                    </div>
                    {s.type !== "service" && (
                      <div>
                        <dt>{s.type === "cleaning" ? "Chờ kiểm tra" : "Chờ nghiệm thu"}</dt>
                        <dd>{s.awaiting}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Chưa có người nhận</dt>
                      <dd className={s.unassigned ? "is-bad" : ""}>{s.unassigned}</dd>
                    </div>
                    {s.type !== "service" && (
                      <div>
                        <dt>Ưu tiên cao / khẩn</dt>
                        <dd className={s.urgent ? "is-bad" : ""}>{s.urgent}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Thời gian xử lý TB</dt>
                      <dd>{formatHours(s.avg)}</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="hc-card ov-full">
        <div className="hc-card-header">
          <CardTitle icon="bi-buildings">Sơ đồ phòng</CardTitle>
          <Link className="ov-link" to="/admin/rooms">
            Quản lý phòng →
          </Link>
        </div>
        <div className="hc-card-body">
          {d.floors.length === 0 ? (
            <Empty icon="bi-door-closed">Chưa có dữ liệu phòng.</Empty>
          ) : (
            <div className="ov-eq-grid">
              <Donut
                horizontal
                centerLabel="Phòng"
                segments={Object.entries(ROOM_STATUS)
                  .filter(([k]) => k !== "VACANT")
                  .map(([k, v]) => ({ label: v.label, value: (d.roomCounts[k] || 0) + (k === "AVAILABLE" ? d.roomCounts.VACANT || 0 : 0), color: v.color }))}
              />
              <div>
                <div className="ov-sub-title">Tình trạng sử dụng phòng</div>
                {d.floors.map((f) => (
                  <div className="ov-floor" key={String(f.floor)}>
                    <span className="ov-floor-name">Tầng {f.floor ?? "—"}</span>
                    <div className="ov-floor-rooms">
                      {f.rooms.map((r) => (
                        <span key={r.roomId || r.roomNumber} className="ov-roomcell" style={{ "--c": ROOM_STATUS[r.status]?.color || "var(--hc-border)" }} title={`${r.roomNumber} · ${ROOM_STATUS[r.status]?.label || r.status}`}>
                          {r.roomNumber}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="hc-card ov-full">
          <div className="hc-card-header">
            <CardTitle icon="bi-cpu">Tình trạng thiết bị</CardTitle>
            <Link className="ov-link" to="/admin/equipment">
              Quản lý →
            </Link>
          </div>
          <div className="hc-card-body">
            {d.equipment.length === 0 ? (
              <Empty icon="bi-cpu">Chưa có thiết bị.</Empty>
            ) : (
              <div className="ov-eq-grid">
                <Donut horizontal centerLabel="Thiết bị" segments={Object.entries(EQUIPMENT_STATUS).map(([k, v]) => ({ label: v.label, value: d.eqCounts[k] || 0, color: v.color }))} />
                <div>
                  <div className="ov-sub-title">Thiết bị hỏng / đang sửa (5 mới nhất)</div>
                  {d.eqIssues.length === 0 ? (
                    <p className="ov-muted">Không có thiết bị nào đang hỏng hoặc đang sửa.</p>
                  ) : (
                    <ul className="ov-list">
                      {d.eqIssues.slice(0, 5).map((e) => (
                        <li key={e.equipmentId}>
                          <b>{e.equipmentName}</b>
                          <span>{e.roomNumber}</span>
                          <span className={`hc-badge ${String(e.status).toUpperCase() === "BROKEN" ? "hc-badge-error" : "hc-badge-warning"}`}>{EQUIPMENT_STATUS[String(e.status).toUpperCase()]?.label}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
    </>
  );
}

/* ====================================================================== */
/* Tab: Staff & shifts                                                     */
/* ====================================================================== */
function StaffTab({ d }) {
  const scheduledPeople = new Set(d.schedules.filter((s) => String(s.status).toUpperCase() !== "OFF").map((s) => s.accountId)).size;
  return (
    <>
      <div className="ov-kpis is-three">
        <Kpi label="Nhân sự trực hôm nay" value={scheduledPeople} sub={`${d.schedules.length} lượt xếp ca`} icon="bi-person-badge" tone="primary" to="/admin/schedules" />
        <Kpi label="Vắng mặt" value={d.absent.length} sub={d.absent.length ? d.absent.map((s) => s.accountFullName || s.fullName).slice(0, 2).join(", ") : "Không ai vắng"} icon="bi-person-x" tone={d.absent.length ? "danger" : "success"} />
        <Kpi label="Ca thu ngân đang mở" value={d.openCashier.length} sub={d.openCashier[0] ? `${d.openCashier[0].accountFullName || d.openCashier[0].cashierName} từ ${hhmm(d.openCashier[0].startTime)}` : "Chưa có ca nào mở"} icon="bi-cash-coin" tone={d.openCashier.length ? "success" : "warning"} to="/staff/shifts" />
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-diagram-3">Độ phủ nhân sự theo bộ phận</CardTitle>
            <Link className="ov-link" to="/admin/schedules">
              Xếp lịch →
            </Link>
          </div>
          <div className="hc-card-body flush u-scroll-x">
            <table className="hc-table ov-table">
              <thead>
                <tr>
                  <th>Bộ phận</th>
                  <th>Trực hôm nay</th>
                  <th>Tổng nhân sự</th>
                  <th>Tình trạng</th>
                </tr>
              </thead>
              <tbody>
                {d.coverage.map((c) => (
                  <tr key={c.role}>
                    <td>
                      <strong>{ROLE_SHORT[c.role]}</strong>
                    </td>
                    <td>{c.today}</td>
                    <td>{c.total || "—"}</td>
                    <td>
                      <span className={`hc-badge ${c.today === 0 ? "hc-badge-error" : c.total && c.today / c.total < 0.4 ? "hc-badge-warning" : "hc-badge-success"}`}>{c.today === 0 ? "Chưa có ai trực" : c.total && c.today / c.total < 0.4 ? "Mỏng người" : "Đủ người"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-cash-coin">Ca thu ngân gần đây</CardTitle>
            <Link className="ov-link" to="/staff/shifts">
              Chi tiết →
            </Link>
          </div>
          {d.cashier.length === 0 ? (
            <Empty icon="bi-cash-coin">Chưa có ca thu ngân nào.</Empty>
          ) : (
            <div className="hc-card-body flush u-scroll-x">
              <table className="hc-table ov-table">
                <thead>
                  <tr>
                    <th>Thu ngân</th>
                    <th>Bắt đầu</th>
                    <th>Thu</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.cashier]
                    .sort((a, b) => (toTime(b.startTime) || 0) - (toTime(a.startTime) || 0))
                    .slice(0, 4)
                    .map((s) => (
                      <tr key={s.cashierShiftId}>
                        <td>{s.accountFullName || s.cashierName}</td>
                        <td className="u-nowrap">
                          {formatDate(dayKey(s.startTime))} {hhmm(s.startTime)}
                        </td>
                        <td className="u-nowrap">{formatVND(s.totalRevenue)}</td>
                        <td>
                          <span className={`hc-badge ${String(s.status).toUpperCase() === "OPEN" ? "hc-badge-success" : "hc-badge-muted"}`}>{String(s.status).toUpperCase() === "OPEN" ? "Đang mở" : "Đã đóng"}</span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="hc-card ov-full">
        <div className="hc-card-header">
          <CardTitle icon="bi-calendar-week">Lịch trực hôm nay</CardTitle>
          <Link className="ov-link" to="/admin/schedules">
            Xếp lịch →
          </Link>
        </div>
        {d.shiftGroups.length === 0 ? (
          <Empty icon="bi-calendar-x">Hôm nay chưa có ai được xếp ca.</Empty>
        ) : (
          <div className="ov-shifts">
            {d.shiftGroups.map((g) => (
              <div className="ov-shift" key={g.key}>
                <div className="ov-shift-head">
                  <b>{g.name}</b>
                  <span>
                    {hhmm(g.start)} – {hhmm(g.end)} · {g.people.length} người
                  </span>
                </div>
                <ul>
                  {g.people.map((p) => {
                    const st = String(p.status || "SCHEDULED").toUpperCase();
                    return (
                      <li key={p.scheduleId} className={st === "ABSENT" ? "is-absent" : ""}>
                        <span>{p.accountFullName || p.fullName}</span>
                        <small>{ROLE_SHORT[normRole(p.roleCode || p.role)] || p.roleName || ""}</small>
                        {st === "ABSENT" && <span className="hc-badge hc-badge-error">Vắng</span>}
                        {st === "COMPLETED" && <span className="hc-badge hc-badge-muted">Xong ca</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/* ====================================================================== */
/* Tab: Revenue & members                                                  */
/* ====================================================================== */
function MoneyTab({ d }) {
  const methodItems = [
    { label: "Tiền mặt", value: d.rev30.cash, color: "var(--hc-success)" },
    { label: "Chuyển khoản", value: d.rev30.bank, color: "var(--hc-primary)" },
    { label: "Thẻ", value: d.rev30.card, color: "var(--hc-info)" },
    ...(d.rev30.other > 0 ? [{ label: "Khác", value: d.rev30.other, color: "var(--hc-text-muted)" }] : []),
  ];
  const holding = sum(d.alive.filter((b) => STAYING_BOOKING.includes(b.status)), (b) => b.depositPaid);
  return (
    <>
      <div className="ov-kpis">
        <Kpi label="Thu hôm nay" value={compactVND(d.revToday.total)} sub={`${d.revToday.tx} giao dịch`} icon="bi-cash-stack" tone="success" />
        <Kpi label="Thu 7 ngày" value={compactVND(d.rev7.total)} sub={`TB ${compactVND(d.rev7.total / 7)} / ngày`} icon="bi-graph-up-arrow" tone="primary" />
        <Kpi label="Thu 30 ngày" value={compactVND(d.rev30.total)} sub={`Hoàn tiền ${compactVND(d.rev30.refund)}`} icon="bi-calendar-range" tone="info" />
        <Kpi label="Tiền cọc đang giữ" value={compactVND(holding)} sub="của các đặt phòng chưa trả" icon="bi-safe" tone="warning" />
      </div>

      <div className="ov-two is-equal">
<div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-bar-chart">Doanh thu tuần gần nhất</CardTitle>
            <Link className="ov-link" to="/admin/reports">
              Báo cáo chi tiết →
            </Link>
          </div>
          <div className="hc-card-body">
            <ColumnChart
              format={compactVND}
              defaultIndex={d.revDays.length - 1}
              defaultLabel="Hôm nay"
              columns={d.revDays.map((r) => ({
                key: r.day,
                top: shortDay(r.day).dow,
                bottom: shortDay(r.day).dm,
                parts: [
                  { name: "Tiền mặt", value: r.cash, color: "var(--hc-success)" },
                  { name: "Chuyển khoản", value: r.bank, color: "var(--hc-primary)" },
                  { name: "Thẻ", value: r.card, color: "var(--hc-info)" },
                  { name: "Khác", value: r.other, color: "var(--hc-text-muted)" },
                ],
              }))}
            />
            <Legend items={methodItems} />
          </div>
        </div>
<div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-gem">Hội viên theo hạng</CardTitle>
            <Link className="ov-link" to="/admin/loyalty">
              Quản lý →
            </Link>
          </div>
          <div className="hc-card-body">
            {d.customers.length === 0 ? (
              <Empty icon="bi-gem">Chưa có hội viên.</Empty>
            ) : (
              <>
                <div className="rp-ops-main">{d.customers.length}</div>
                  <div className="ov-tile-sub" style={{ marginBottom: 14 }}>khách hàng · tổng chi tiêu {compactVND(sum(d.customers, (c) => c.totalSpent))}</div>
                <BarList items={d.tiers.map((t) => ({ label: t.label, value: t.value, color: "var(--hc-primary)", hint: ` · ${compactVND(t.spent)}` }))} total={Math.max(1, d.customers.length)} />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="ov-two is-equal">
<div className="hc-card">
          <div className="hc-card-header">
            <CardTitle icon="bi-trophy">Khách chi tiêu nhiều nhất</CardTitle>
          </div>
          {d.topCustomers.length === 0 ? (
            <Empty icon="bi-trophy">Chưa có dữ liệu.</Empty>
          ) : (
            <div className="hc-card-body flush u-scroll-x">
              <table className="hc-table ov-table">
                <thead>
                  <tr>
                    <th>Khách</th>
                    <th>Hạng</th>
                    <th>Số đêm</th>
                    <th>Chi tiêu</th>
                  </tr>
                </thead>
                <tbody>
                  {d.topCustomers.map((c) => (
                    <tr key={c.customerId}>
                      <td>
                        <strong>{c.customerName}</strong>
                      </td>
                      <td>{String(c.tierName || "").replace(/\s*\(.*\)/, "").replace("Hạng ", "")}</td>
                      <td>{c.totalStayDays || 0}</td>
                      <td className="u-nowrap">{formatVND(c.totalSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
<div className="hc-card">
        <div className="hc-card-header">
          <CardTitle icon="bi-ticket-perforated">Ưu đãi đang chạy</CardTitle>
          <Link className="ov-link" to="/admin/vouchers">
            Quản lý →
          </Link>
        </div>
        {d.activeVouchers.length === 0 ? (
          <Empty icon="bi-ticket-perforated">Không có ưu đãi nào đang hoạt động.</Empty>
        ) : (
          <div className="hc-card-body flush u-scroll-x">
            <table className="hc-table ov-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên ưu đãi</th>
                  <th>Hết hạn</th>
                  <th>Đã dùng</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {d.activeVouchers.slice(0, 5).map((v) => {
                  const soon = v.endDate && dayKey(v.endDate) <= addDays(d.today, 7);
                  const near = v.usageLimit && (v.usedCount || 0) / v.usageLimit >= 0.8;
                  return (
                    <tr key={v.voucherId}>
                      <td>
                        <strong>{v.code}</strong>
                      </td>
                      <td>{v.voucherName}</td>
                      <td className="u-nowrap">{v.endDate ? formatDate(v.endDate) : "Không giới hạn"}</td>
                      <td>
                        {v.usedCount || 0}
                        {v.usageLimit ? ` / ${v.usageLimit}` : ""}
                      </td>
                      <td>
                        {soon && <span className="hc-badge hc-badge-warning">Sắp hết hạn</span>} {near && <span className="hc-badge hc-badge-error">Gần hết lượt</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
