import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiCall } from "../../services/api";
import TableCardHeader from "../../components/common/TableCardHeader";
import { BOOKING_STATUS, Empty, Kpi, Loading, dayKey, hhmm, localISODate, settledData, settledList } from "./overviewParts";

function GuestTable({ rows, empty, emptyIcon, mode }) {
  if (rows.length === 0) return <Empty icon={emptyIcon}>{empty}</Empty>;
  return (
    <div className="hc-card-body flush u-scroll-x">
      <table className="hc-table">
        <thead>
          <tr>
            <th>Khách</th>
            <th>Phòng</th>
            <th>Trạng thái</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => {
            const meta = BOOKING_STATUS[b.status] || { label: b.status, badge: "hc-badge-muted" };
            const action = mode === "out" ? "Trả phòng" : b.status === "PENDING_DEPOSIT" ? "Xác nhận cọc" : "Nhận phòng";
            return (
              <tr key={b.bookingCode}>
                <td>
                  <strong>{b.customerName}</strong>
                  <br />
                  <small style={{ color: "var(--hc-text-muted)" }}>
                    {b.bookingCode} · {b.guestCount || 1} khách
                  </small>
                </td>
                <td>{b.roomNumber ? `Phòng ${b.roomNumber}` : b.roomType?.typeName || "Chưa gán phòng"}</td>
                <td>
                  <span className={`hc-badge ${meta.badge}`}>{meta.label}</span>
                </td>
                <td className="u-nowrap">
                  <Link className="hc-btn hc-btn-primary hc-btn-sm" to={`/staff/bookings?keyword=${encodeURIComponent(b.bookingCode)}`}>
                    {action}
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
  const [bookings, setBookings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [shift, setShift] = useState(null);
  const [loading, setLoading] = useState(true);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()));

  const load = useCallback(() => {
    setLoading(true);
    return Promise.allSettled([apiCall("/api/staff/bookings", { silentError: true }), apiCall("/api/admin/rooms", { silentError: true }), apiCall("/api/staff/cashier-shifts/me", { silentError: true })]).then((res) => {
      setBookings(settledList(res[0]));
      setRooms(settledList(res[1]));
      setShift(settledData(res[2], null));
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const arrivals = bookings.filter((b) => dayKey(b.checkInDate) === today && ["CONFIRMED", "PENDING_DEPOSIT"].includes(b.status));
  const departures = bookings.filter((b) => dayKey(b.checkOutDate) === today && b.status === "CHECKED_IN");
  const overdue = bookings.filter((b) => b.status === "CHECKED_IN" && dayKey(b.checkOutDate) && dayKey(b.checkOutDate) < today);
  const noShowRisk = bookings.filter((b) => ["CONFIRMED", "PENDING_DEPOSIT"].includes(b.status) && dayKey(b.checkInDate) && dayKey(b.checkInDate) < today);
  const pendingDeposit = bookings.filter((b) => b.status === "PENDING_DEPOSIT");
  const inHouse = bookings.filter((b) => b.status === "CHECKED_IN");
  const readyRooms = rooms.filter((r) => ["AVAILABLE", "VACANT"].includes(r.status)).length;
  const shiftOpen = shift?.status === "OPEN";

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
          <div>{shiftOpen ? <>Ca thu ngân đang hoạt động, bắt đầu lúc <strong>{hhmm(shift.startTime)}</strong>.</> : "Ca thu ngân chưa mở. Hãy mở ca trước khi nhận thanh toán."}</div>
          <Link className="ov-link" to="/staff/shifts">
            {shiftOpen ? "Chi tiết ca →" : "Mở ca →"}
          </Link>
        </div>
      )}

      {!loading && overdue.length > 0 && (
        <div className="hc-alert hc-alert-error ov-notice">
          <i className="bi bi-alarm-fill"></i>
          <div>
            <strong>{overdue.length} khách quá hạn trả phòng:</strong> {overdue.slice(0, 3).map((b) => `${b.customerName}${b.roomNumber ? ` (P.${b.roomNumber})` : ""}`).join(", ")}
            {overdue.length > 3 ? "…" : ""}
          </div>
          <Link className="ov-link" to="/staff/bookings">
            Xử lý →
          </Link>
        </div>
      )}

      <div className="ov-kpis">
        <Kpi label="Khách đến hôm nay" value={loading ? "…" : arrivals.length} sub="Cần làm thủ tục nhận phòng" icon="bi-box-arrow-in-right" tone="primary" to="/staff/bookings" />
        <Kpi label="Khách trả phòng" value={loading ? "…" : departures.length} sub="Cần thanh toán & trả phòng" icon="bi-box-arrow-right" tone="info" to="/staff/bookings" />
        <Kpi label="Đang lưu trú" value={loading ? "…" : inHouse.length} sub="Lượt đặt phòng" icon="bi-people" tone="success" to="/staff/bookings" />
        <Kpi label="Phòng sẵn sàng" value={loading ? "…" : readyRooms} sub={rooms.length ? `trên ${rooms.length} phòng` : ""} icon="bi-door-open" tone="warning" to="/staff/rooms" />
      </div>

      <div className="ov-two">
        <div className="hc-card">
          <TableCardHeader icon="bi-box-arrow-in-right" title="Khách đến hôm nay" onRefresh={load} loading={loading} />
          {loading ? <Loading /> : <GuestTable rows={arrivals} mode="in" emptyIcon="bi-calendar-x" empty="Hôm nay không có khách đến." />}
        </div>
        <div className="hc-card">
          <TableCardHeader icon="bi-box-arrow-right" title="Khách trả phòng hôm nay" onRefresh={load} loading={loading} />
          {loading ? <Loading /> : <GuestTable rows={departures} mode="out" emptyIcon="bi-calendar-x" empty="Hôm nay không có khách trả phòng." />}
        </div>
      </div>

      {!loading && (pendingDeposit.length > 0 || noShowRisk.length > 0) && (
        <div className="hc-card ov-full">
          <TableCardHeader icon="bi-flag" title="Cần theo dõi" onRefresh={load} loading={loading} />
          <div className="ov-tasks">
            {pendingDeposit.length > 0 && (
              <Link to="/staff/bookings" className="ov-task">
                <span className="ov-task-room is-warn">
                  <i className="bi bi-cash-coin"></i>
                </span>
                <span className="ov-task-copy">
                  <b>{pendingDeposit.length} đặt phòng đang chờ đặt cọc</b>
                  <small>Xác nhận khi đã nhận tiền cọc, hoặc liên hệ khách</small>
                </span>
                <i className="bi bi-chevron-right"></i>
              </Link>
            )}
            {noShowRisk.length > 0 && (
              <Link to="/staff/bookings" className="ov-task">
                <span className="ov-task-room is-warn">
                  <i className="bi bi-person-x"></i>
                </span>
                <span className="ov-task-copy">
                  <b>{noShowRisk.length} khách chưa đến dù đã quá ngày nhận phòng</b>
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
