import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiCall, formatDate, formatVND } from "../../services/api";
import TableCardHeader from "../../components/common/TableCardHeader";
import { StackBar, ColumnChart, Empty, Kpi, Legend, Loading, ROOM_STATUS, TASK_TYPE_META, addDays, compactVND, dayKey, hhmm, isOpenTask, localISODate, settledData, settledList, shortDay } from "./overviewParts";

const ROWS = 5; // rows per table, so paired tables always have the same height
const num = (v) => Number(v) || 0;
const sum = (list, fn) => list.reduce((s, x) => s + num(fn(x)), 0);
// BookingDetailResponse only carries the room charge; the exact total and balance come from the live folio.
const totalOf = (b, folios) => num(folios?.[b.bookingCode]?.totalAmount ?? b.totalRoomCharge);
const balanceOf = (b, folios) => {
  const folio = folios?.[b.bookingCode];
  if (folio && folio.remainingBalance != null) return Math.max(0, num(folio.remainingBalance));
  return Math.max(0, num(b.totalRoomCharge) - num(b.depositPaid)); // folio not loaded yet
};
const guestsOf = (b) => num(b.guestCount) || 1;
// Same shape rules as the staff pages: a bare array, or { success, data: [] }
const listOf = (result) => {
  if (result?.status !== "fulfilled") return [];
  const v = result.value;
  if (Array.isArray(v)) return v;
  return Array.isArray(v?.data) ? v.data : [];
};
const nightsOf = (b) => {
  if (num(b.nights)) return num(b.nights);
  const a = new Date(dayKey(b.checkInDate));
  const z = new Date(dayKey(b.checkOutDate));
  const n = Math.round((z - a) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const shiftRevenue = (s) => (s?.totalRevenue != null ? num(s.totalRevenue) : num(s?.totalCashRevenue) + num(s?.totalBankRevenue) + num(s?.totalCardRevenue));
const roomLabel = (b) => (b.roomNumber ? `Phòng ${b.roomNumber}` : "Chưa gán phòng");

function GuestCell({ b }) {
  return (
    <td>
      <strong>{b.customerName}</strong>
      <div className="ov-cell-sub">
        {b.bookingCode} · {guestsOf(b)} khách{b.customerPhone ? ` · ${b.customerPhone}` : ""}
      </div>
    </td>
  );
}

function RoomCell({ b }) {
  return (
    <td>
      <strong>{roomLabel(b)}</strong>
      <div className="ov-cell-sub">{b.roomType?.typeName || "—"}</div>
    </td>
  );
}

/** Today's check-ins: who, which room, how long, deposit state and the next action. */
function ArrivalsTable({ rows }) {
  return (
    <div className="hc-card-body flush u-scroll-x">
      <table className="hc-table ov-table">
        <thead>
          <tr>
            <th>Khách</th>
            <th>Phòng</th>
            <th>Lưu trú</th>
            <th>Tiền cọc</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, ROWS).map((b) => {
            const deposit = num(b.depositRequired);
            const paid = num(b.depositPaid);
            const depositOk = deposit <= 0 || paid >= deposit;
            return (
              <tr key={b.bookingCode}>
                <GuestCell b={b} />
                <RoomCell b={b} />
                <td className="u-nowrap">
                  <strong>{nightsOf(b) || "—"} đêm</strong>
                  <div className="ov-cell-sub">đến {formatDate(b.checkOutDate)}</div>
                </td>
                <td className="u-nowrap">
                  {deposit > 0 ? (
                    <>
                      <span className={`hc-badge ${depositOk ? "hc-badge-success" : "hc-badge-warning"}`}>{depositOk ? "Đã cọc" : "Chờ cọc"}</span>
                      <div className="ov-cell-sub">
                        {compactVND(paid)} / {compactVND(deposit)}
                      </div>
                    </>
                  ) : (
                    <span className="ov-muted">Không yêu cầu</span>
                  )}
                </td>
                <td className="u-nowrap">
                  <Link className="hc-btn hc-btn-primary hc-btn-sm" to={`/staff/bookings?keyword=${encodeURIComponent(b.bookingCode)}`}>
                    {b.status === "PENDING_DEPOSIT" ? "Xác nhận cọc" : "Nhận phòng"}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Today's check-outs: who, which room, how long they stayed and what is left to collect. */
function DeparturesTable({ rows, folios }) {
  return (
    <div className="hc-card-body flush u-scroll-x">
      <table className="hc-table ov-table">
        <thead>
          <tr>
            <th>Khách</th>
            <th>Phòng</th>
            <th>Đã ở</th>
            <th>Còn phải thu</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, ROWS).map((b) => {
            const left = balanceOf(b, folios);
            return (
              <tr key={b.bookingCode}>
                <GuestCell b={b} />
                <RoomCell b={b} />
                <td className="u-nowrap">
                  <strong>{nightsOf(b) || "—"} đêm</strong>
                  <div className="ov-cell-sub">từ {formatDate(b.checkInDate)}</div>
                </td>
                <td className="u-nowrap">
                  <strong className={left > 0 ? "is-bad" : ""}>{left > 0 ? formatVND(left) : "Đã thanh toán"}</strong>
                  <div className="ov-cell-sub">tổng {formatVND(totalOf(b, folios))}</div>
                </td>
                <td className="u-nowrap">
                  <Link className="hc-btn hc-btn-primary hc-btn-sm" to={`/staff/bookings?keyword=${encodeURIComponent(b.bookingCode)}`}>
                    Trả phòng
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function ReceptionOverview() {
  const [raw, setRaw] = useState({});
  const [folios, setFolios] = useState({}); // bookingCode -> live folio, for the check-outs due today
  const [loading, setLoading] = useState(true);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()));

  const load = useCallback(() => {
    setLoading(true);
    const get = (url) => apiCall(url, { silentError: true });
    return Promise.allSettled([get("/api/staff/bookings"), get("/api/admin/rooms"), get("/api/staff/cashier-shifts/current"), get("/api/staff/service-requests"), get("/api/staff/room-cleaning"), get("/api/staff/maintenance/requests")]).then((res) => {
      setRaw({
        bookings: settledList(res[0]),
        rooms: settledList(res[1]),
        shift: settledData(res[2], null),
        service: listOf(res[3]),
        cleaning: listOf(res[4]),
        maintenance: listOf(res[5]),
      });
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Exact balances: one live-folio lookup per guest checking out today (they are few)
  useEffect(() => {
    const due = (raw.bookings || []).filter((b) => b.status === "CHECKED_IN" && dayKey(b.checkOutDate) === today).slice(0, 20);
    if (due.length === 0) return undefined;
    let cancelled = false;
    Promise.allSettled(due.map((b) => apiCall(`/api/public/bookings/${encodeURIComponent(b.bookingCode)}/folio`, { silentError: true }))).then((res) => {
      if (cancelled) return;
      const next = {};
      res.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value?.success && r.value.data) next[due[i].bookingCode] = r.value.data;
      });
      setFolios(next);
    });
    return () => {
      cancelled = true;
    };
  }, [raw.bookings, today]);

  const d = useMemo(() => {
    const { bookings = [], rooms = [], shift = null, service = [], cleaning = [], maintenance = [] } = raw;
    const pending = ["CONFIRMED", "PENDING_DEPOSIT"];
    const arrivalsAll = bookings.filter((b) => dayKey(b.checkInDate) === today && [...pending, "CHECKED_IN", "CHECKED_OUT"].includes(b.status));
    const arrivals = arrivalsAll.filter((b) => pending.includes(b.status));
    const departuresAll = bookings.filter((b) => dayKey(b.checkOutDate) === today && ["CHECKED_IN", "CHECKED_OUT"].includes(b.status));
    const departures = departuresAll.filter((b) => b.status === "CHECKED_IN");
    const inHouse = bookings.filter((b) => b.status === "CHECKED_IN");
    const overdue = bookings.filter((b) => b.status === "CHECKED_IN" && dayKey(b.checkOutDate) && dayKey(b.checkOutDate) < today);
    const noShowRisk = bookings.filter((b) => pending.includes(b.status) && dayKey(b.checkInDate) && dayKey(b.checkInDate) < today);
    const pendingDeposit = bookings.filter((b) => b.status === "PENDING_DEPOSIT");
    const tomorrow = addDays(today, 1);
    const arrivalsTomorrow = bookings.filter((b) => dayKey(b.checkInDate) === tomorrow && pending.includes(b.status));

    const roomCounts = rooms.reduce((m, r) => {
      const key = r.status === "VACANT" ? "AVAILABLE" : r.status;
      m[key] = (m[key] || 0) + 1;
      return m;
    }, {});
    const sellable = rooms.filter((r) => !["OUT_OF_SERVICE", "MAINTENANCE"].includes(r.status)).length;
    const occupied = roomCounts.OCCUPIED || 0;

    const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    const alive = ["PENDING_DEPOSIT", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"];
    const movement = days7.map((day) => ({
      day,
      in: bookings.filter((b) => dayKey(b.checkInDate) === day && alive.includes(b.status)).length,
      out: bookings.filter((b) => dayKey(b.checkOutDate) === day && alive.includes(b.status)).length,
    }));

    const openService = service.filter((t) => isOpenTask({ status: t.status }));
    const cleaningOpen = cleaning.filter((c) => ["PENDING", "IN_PROGRESS"].includes(String(c.status).toUpperCase()));
    const cleaningAwaiting = cleaning.filter((c) => String(c.status).toUpperCase() === "AWAITING_INSPECTION");
    const maintOpen = maintenance.filter((t) => ["OPEN", "IN_PROGRESS"].includes(String(t.status).toUpperCase()));
    const maintAwaiting = maintenance.filter((t) => String(t.status).toUpperCase() === "DONE");

    return {
      bookings, rooms, shift, arrivals, arrivalsAll, departures, departuresAll, inHouse, overdue, noShowRisk, pendingDeposit, arrivalsTomorrow,
      shiftRevenue: shiftRevenue(shift), roomCounts, sellable, occupied, occupancy: sellable ? Math.round((occupied / sellable) * 100) : 0, movement,
      guests: sum(inHouse, guestsOf),
      depositDue: sum(pendingDeposit, (b) => Math.max(0, num(b.depositRequired) - num(b.depositPaid))),
      collectToday: sum(departures, (b) => balanceOf(b, folios)),
      openService, cleaningOpen, cleaningAwaiting, maintOpen, maintAwaiting,
      awaitingTotal: cleaningAwaiting.length + maintAwaiting.length,
      queueTotal: openService.length + cleaningOpen.length + maintOpen.length,
    };
  }, [raw, today, folios]);

  const shiftOpen = d.shift?.status === "OPEN";
  const v = (value) => (loading ? "…" : value);

  const queueRows = [
    { icon: TASK_TYPE_META.service.icon, label: "Yêu cầu dịch vụ", sub: "chờ xử lý / đang làm", value: d.openService.length, to: TASK_TYPE_META.service.link },
    { icon: TASK_TYPE_META.cleaning.icon, label: "Dọn phòng", sub: "chờ dọn / đang dọn", value: d.cleaningOpen.length, to: TASK_TYPE_META.cleaning.link },
    { icon: "bi-patch-check", label: "Phòng chờ kiểm tra", sub: "buồng phòng đã dọn xong, cần duyệt", value: d.cleaningAwaiting.length, to: "/staff/rooms", tone: d.cleaningAwaiting.length ? "info" : "" },
    { icon: TASK_TYPE_META.maintenance.icon, label: "Sự cố bảo trì", sub: "chưa sửa xong", value: d.maintOpen.length, to: TASK_TYPE_META.maintenance.link, tone: d.maintOpen.length ? "warning" : "" },
    { icon: "bi-clipboard-check", label: "Chờ nghiệm thu", sub: "kỹ thuật đã sửa xong", value: d.maintAwaiting.length, to: "/staff/maintenance", tone: d.maintAwaiting.length ? "info" : "" },
  ];

  const roomSegments = Object.entries(d.roomCounts)
    .filter(([, value]) => value > 0)
    .map(([status, value]) => ({ label: ROOM_STATUS[status]?.label || status, value, color: ROOM_STATUS[status]?.color || "var(--hc-border)" }));

  const inHouseRows = [...d.inHouse].sort((a, b) => String(dayKey(a.checkOutDate)).localeCompare(String(dayKey(b.checkOutDate))));

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Hôm nay tại quầy</h2>
          <p style={{ textTransform: "capitalize" }}>{dateLabel}</p>
        </div>
        <div className="ov-actions">
          <Link className="hc-btn hc-btn-outline" to="/staff/walkin">
            <i className="bi bi-person-plus"></i> Khách vãng lai
          </Link>
          <Link className="hc-btn hc-btn-outline" to="/staff/shifts">
            <i className="bi bi-cash-coin"></i> Ca thu ngân
          </Link>
          <Link className="hc-btn hc-btn-primary" to="/staff/bookings">
            <i className="bi bi-calendar-check"></i> Đặt phòng
          </Link>
        </div>
      </div>

      {!loading && (
        <div className={`hc-alert ov-notice ${shiftOpen ? "hc-alert-success" : "hc-alert-warning"}`}>
          <i className={`bi ${shiftOpen ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill"}`}></i>
          <div>{shiftOpen ? <>Ca thu ngân đang hoạt động, bắt đầu lúc <strong>{hhmm(d.shift.startTime)}</strong>. Đã thu <strong>{formatVND(d.shiftRevenue)}</strong> qua {num(d.shift.transactionCount)} giao dịch.</> : "Ca thu ngân chưa mở. Hãy mở ca trước khi nhận thanh toán."}</div>
          <Link className="ov-link" to="/staff/shifts">
            {shiftOpen ? "Chi tiết ca →" : "Mở ca →"}
          </Link>
        </div>
      )}

      {!loading && d.overdue.length > 0 && (
        <div className="hc-alert hc-alert-error ov-notice">
          <i className="bi bi-alarm-fill"></i>
          <div>
            <strong>{d.overdue.length} khách quá hạn trả phòng:</strong> {d.overdue.slice(0, 3).map((b) => `${b.customerName}${b.roomNumber ? ` (P.${b.roomNumber})` : ""}`).join(", ")}
            {d.overdue.length > 3 ? "…" : ""}
          </div>
          <Link className="ov-link" to="/staff/bookings">
            Xử lý →
          </Link>
        </div>
      )}

      <div className="ov-kpis">
        <Kpi label="Nhận phòng hôm nay" value={v(`${d.arrivalsAll.length - d.arrivals.length} / ${d.arrivalsAll.length}`)} sub={`đã nhận · còn ${d.arrivals.length} khách chưa đến`} icon="bi-box-arrow-in-right" tone="primary" to="/staff/bookings" />
        <Kpi label="Trả phòng hôm nay" value={v(`${d.departuresAll.length - d.departures.length} / ${d.departuresAll.length}`)} sub={d.collectToday > 0 ? `đã trả · còn thu ${compactVND(d.collectToday)}` : `đã trả · còn ${d.departures.length} phòng`} icon="bi-box-arrow-right" tone="info" to="/staff/bookings" />
        <Kpi label="Đang lưu trú" value={v(d.guests)} sub={`khách · ${d.inHouse.length} lượt đặt phòng`} icon="bi-people" tone="success" to="/staff/bookings" />
        <Kpi label="Công suất phòng" value={v(`${d.occupancy}%`)} sub={`${d.occupied}/${d.sellable || d.rooms.length} phòng có khách`} icon="bi-door-closed" tone="primary" to="/staff/rooms" />
        <Kpi label="Phòng sẵn sàng" value={v(d.roomCounts.AVAILABLE || 0)} sub={`${d.roomCounts.CLEANING || 0} đang dọn · ${d.roomCounts.MAINTENANCE || 0} bảo trì`} icon="bi-door-open" tone="success" to="/staff/rooms" />
        <Kpi label="Chờ đặt cọc" value={v(d.pendingDeposit.length)} sub={d.depositDue > 0 ? `cần thu ${compactVND(d.depositDue)}` : "không có khoản chờ"} icon="bi-hourglass-split" tone="warning" to="/staff/bookings" />
        <Kpi label="Ngày mai đến" value={v(d.arrivalsTomorrow.length)} sub={`${sum(d.arrivalsTomorrow, guestsOf)} khách dự kiến`} icon="bi-calendar-plus" tone="info" to="/staff/bookings" />
        <Kpi label="Doanh thu ca" value={v(shiftOpen ? compactVND(d.shiftRevenue) : "—")} sub={shiftOpen ? `${num(d.shift.transactionCount)} giao dịch từ ${hhmm(d.shift.startTime)}` : "chưa mở ca"} icon="bi-cash-stack" tone={shiftOpen ? "success" : "warning"} to="/staff/shifts" />
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <TableCardHeader icon="bi-box-arrow-in-right" title="Khách chờ nhận phòng" count={loading ? undefined : d.arrivals.length} onRefresh={load} loading={loading} actions={<Link className="ov-link" to="/staff/bookings">Tất cả →</Link>} />
          {loading ? <Loading /> : d.arrivals.length === 0 ? <Empty icon="bi-calendar-check">Không còn khách nào chờ nhận phòng hôm nay.</Empty> : <ArrivalsTable rows={d.arrivals} />}
        </div>
        <div className="hc-card">
          <TableCardHeader icon="bi-box-arrow-right" title="Khách chờ trả phòng" count={loading ? undefined : d.departures.length} onRefresh={load} loading={loading} actions={<Link className="ov-link" to="/staff/bookings">Tất cả →</Link>} />
          {loading ? <Loading /> : d.departures.length === 0 ? <Empty icon="bi-calendar-check">Không còn khách nào chờ trả phòng hôm nay.</Empty> : <DeparturesTable rows={d.departures} folios={folios} />}
        </div>
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <div className="hc-card-header">
            <div className="hc-card-title"><i className="bi bi-list-task"></i> Việc đang chờ ({loading ? "…" : d.queueTotal})</div>
          </div>
          {loading ? (
            <Loading />
          ) : (
            <div className="ov-tasks">
              {queueRows.map((q) => (
                <Link key={q.label} to={q.to} className="ov-task">
                  <span className={`ov-task-room ${q.tone ? `is-${q.tone}` : ""}`}>
                    <i className={`bi ${q.icon}`}></i>
                  </span>
                  <span className="ov-task-copy">
                    <b>{q.label}</b>
                    <small>{q.sub}</small>
                  </span>
                  <strong className="ov-task-count">{q.value}</strong>
                  <i className="bi bi-chevron-right"></i>
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="hc-card">
          <div className="hc-card-header">
            <div className="hc-card-title"><i className="bi bi-grid-3x3-gap"></i> Tình trạng phòng</div>
            <Link className="ov-link" to="/staff/rooms">Quản lý phòng →</Link>
          </div>
          <div className="hc-card-body">{loading ? <Loading /> : roomSegments.length === 0 ? <Empty icon="bi-door-closed">Chưa có dữ liệu phòng.</Empty> : <StackBar horizontal centerLabel="Phòng" segments={roomSegments} />}</div>
        </div>
      </div>

      <div className="ov-two is-equal">
        <div className="hc-card">
          <TableCardHeader icon="bi-people" title="Khách đang lưu trú" count={loading ? undefined : d.inHouse.length} actions={<Link className="ov-link" to="/staff/bookings">Tất cả →</Link>} />
          {loading ? (
            <Loading />
          ) : inHouseRows.length === 0 ? (
            <Empty icon="bi-people">Hiện không có khách lưu trú.</Empty>
          ) : (
            <div className="hc-card-body flush u-scroll-x">
              <table className="hc-table ov-table">
                <thead>
                  <tr>
                    <th>Khách</th>
                    <th>Phòng</th>
                    <th>Trả phòng</th>
                    <th>Còn lại</th>
                  </tr>
                </thead>
                <tbody>
                  {inHouseRows.slice(0, ROWS).map((b) => {
                    const left = Math.round((new Date(dayKey(b.checkOutDate)) - new Date(today)) / 86400000);
                    return (
                      <tr key={b.bookingCode}>
                        <GuestCell b={b} />
                        <RoomCell b={b} />
                        <td className="u-nowrap">{formatDate(b.checkOutDate)}</td>
                        <td className="u-nowrap">
                          <span className={`hc-badge ${left < 0 ? "hc-badge-error" : left === 0 ? "hc-badge-warning" : "hc-badge-muted"}`}>{left < 0 ? `Quá ${-left} ngày` : left === 0 ? "Hôm nay" : `${left} đêm`}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="hc-card">
          <div className="hc-card-header">
            <div className="hc-card-title"><i className="bi bi-arrow-left-right"></i> Lượt đến / đi 7 ngày tới</div>
          </div>
          <div className="hc-card-body">
            {loading ? (
              <Loading />
            ) : (
              <>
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
                />
                <Legend items={[{ label: "Khách đến", color: "var(--hc-primary)" }, { label: "Khách đi", color: "var(--hc-info)" }]} />
              </>
            )}
          </div>
        </div>
      </div>

      {!loading && (d.pendingDeposit.length > 0 || d.noShowRisk.length > 0) && (
        <div className="hc-card ov-full">
          <TableCardHeader icon="bi-flag" title="Cần theo dõi" onRefresh={load} loading={loading} />
          <div className="ov-tasks">
            {d.pendingDeposit.length > 0 && (
              <Link to="/staff/bookings" className="ov-task">
                <span className="ov-task-room is-warn">
                  <i className="bi bi-cash-coin"></i>
                </span>
                <span className="ov-task-copy">
                  <b>{d.pendingDeposit.length} đặt phòng đang chờ đặt cọc</b>
                  <small>{d.depositDue > 0 ? `Cần thu ${formatVND(d.depositDue)}. ` : ""}Xác nhận khi đã nhận tiền cọc, hoặc liên hệ khách</small>
                </span>
                <i className="bi bi-chevron-right"></i>
              </Link>
            )}
            {d.noShowRisk.length > 0 && (
              <Link to="/staff/bookings" className="ov-task">
                <span className="ov-task-room is-warn">
                  <i className="bi bi-person-x"></i>
                </span>
                <span className="ov-task-copy">
                  <b>{d.noShowRisk.length} khách chưa đến dù đã quá ngày nhận phòng</b>
                  <small>Liên hệ khách hoặc hủy đặt phòng</small>
                </span>
                <i className="bi bi-chevron-right"></i>
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
