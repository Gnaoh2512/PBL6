import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiCall } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import AdminEquipmentPage from "../admin/AdminEquipmentPage";
import StaffMaintenancePage from "../staff/StaffMaintenancePage";
import StaffRequestsPage from "../staff/StaffRequestsPage";
import StaffRoomsPage from "../staff/StaffRoomsPage";
import { hhmm, localISODate, settledData } from "./overviewParts";

/**
 * Housekeeping, maintenance and service staff: no statistics, just their action tables.
 * The tables are the real pages (embedded), so every action works exactly as on its own page:
 *   HOUSEKEEPING  -> cleaning requests       (/staff/rooms)
 *   MAINTENANCE   -> maintenance requests    (/staff/maintenance) + equipment (/staff/equipment)
 *   SERVICE_STAFF -> service requests        (/staff/requests)
 */
const pickRole = (hasRole) => ["HOUSEKEEPING", "MAINTENANCE", "SERVICE_STAFF"].find((r) => hasRole([r])) || "SERVICE_STAFF";

const shiftLabel = (s) => {
  const raw = String(s.shiftName || s.shift?.shiftName || "").toUpperCase();
  if (raw.includes("MORNING") || raw.includes("SÁNG")) return "Ca sáng";
  if (raw.includes("AFTERNOON") || raw.includes("CHIỀU")) return "Ca chiều";
  if (raw.includes("NIGHT") || raw.includes("ĐÊM")) return "Ca đêm";
  return s.shiftName || s.shift?.shiftName || "Ca làm việc";
};

export default function FieldStaffOverview() {
  const { user, hasRole } = useAuth();
  const role = pickRole(hasRole);
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long" }).format(new Date()));

  useEffect(() => {
    let active = true;
    apiCall(`/api/staff/schedules/me?from=${today}&to=${today}`, { silentError: true })
      .then((res) => {
        if (!active) return;
        const sched = settledData({ status: "fulfilled", value: res }, []);
        setShifts((Array.isArray(sched) ? sched : []).filter((s) => !["OFF", "ABSENT"].includes(String(s.status || "").toUpperCase())));
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [today]);

  const firstName = (user?.fullName || user?.username || "").trim().split(/\s+/).slice(-1)[0];

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>{firstName ? `Xin chào, ${firstName}` : "Việc của tôi"}</h2>
          <p style={{ textTransform: "capitalize" }}>{dateLabel}</p>
        </div>
        <div className="ov-actions">
          {role === "HOUSEKEEPING" && (
            <Link className="hc-btn hc-btn-outline" to="/staff/maintenance">
              <i className="bi bi-exclamation-triangle"></i> Báo sự cố phòng
            </Link>
          )}
          <Link className="hc-btn hc-btn-primary" to="/staff/schedules">
            <i className="bi bi-calendar-week"></i> Lịch làm việc
          </Link>
        </div>
      </div>

      <div className={`hc-alert ov-notice ${shifts.length ? "hc-alert-success" : "hc-alert-warning"}`}>
        <i className={`bi ${shifts.length ? "bi-clock-fill" : "bi-moon-stars-fill"}`}></i>
        <div>
          {loading ? (
            "Đang kiểm tra ca làm việc…"
          ) : shifts.length ? (
            shifts.map((s, i) => (
              <span key={s.scheduleId || i}>
                {i > 0 && " · "}
                Hôm nay bạn làm <strong>{shiftLabel(s)}</strong>, {hhmm(s.startTime || s.shift?.startTime)} – {hhmm(s.endTime || s.shift?.endTime)}
              </span>
            ))
          ) : (
            "Hôm nay bạn không có ca làm việc được xếp."
          )}
        </div>
      </div>

      {role === "HOUSEKEEPING" && <StaffRoomsPage embedded />}
      {role === "MAINTENANCE" && (
        <>
          <StaffMaintenancePage embedded />
          <AdminEquipmentPage embedded />
        </>
      )}
      {role === "SERVICE_STAFF" && <StaffRequestsPage embedded />}
    </div>
  );
}
