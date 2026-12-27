import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiCall, formatDateTime } from "../../services/api";
import { CardTitle, Empty, Kpi, Loading, settledList } from "./overviewParts";

const normRole = (r) =>
  String(r || "")
    .replace("ROLE_", "")
    .toUpperCase();
const isActive = (a) => String(a.status || "ACTIVE").toUpperCase() === "ACTIVE";
const logTime = (log) => log.loggedAt || log.timestamp || log.createdAt;

/**
 * Overview for the ADMIN role: system management only.
 * Accounts and roles, audit log, system access. Hotel operations (bookings, rooms,
 * revenue, schedules, vouchers, loyalty) belong to the MANAGER and are not shown here.
 */
export default function AdminOverview() {
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [dateLabel] = useState(() => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()));

  useEffect(() => {
    let active = true;
    const get = (url) => apiCall(url, { silentError: true });
    Promise.allSettled([get("/api/admin/accounts"), get("/api/admin/audit-logs")]).then((r) => {
      if (!active) return;
      setAccounts(settledList(r[0]));
      setLogs(settledList(r[1]));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const d = useMemo(() => {
    const staff = accounts.filter((a) => normRole(a.role?.roleCode) !== "CUSTOMER");
    const locked = accounts.filter((a) => !isActive(a));
    const admins = accounts.filter((a) => normRole(a.role?.roleCode) === "ADMIN" && isActive(a));
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const recentLogs = [...logs].sort((a, b) => new Date(logTime(b) || 0) - new Date(logTime(a) || 0));
    const last24h = recentLogs.filter((l) => new Date(logTime(l) || 0).getTime() >= dayAgo);
    const logins24h = last24h.filter((l) => String(l.action || l.actionType || "").toUpperCase() === "LOGIN");
    return { staff, locked, admins, recentLogs, last24h, logins24h };
  }, [accounts, logs]);

  const reload = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Tổng quan hệ thống</h2>
          <p style={{ textTransform: "capitalize" }}>{dateLabel} · tài khoản, phân quyền và nhật ký hoạt động</p>
        </div>
        <div className="ov-actions">
          <Link className="hc-btn hc-btn-primary" to="/admin/accounts">
            <i className="bi bi-people"></i> Quản lý tài khoản
          </Link>
          <Link className="hc-btn hc-btn-outline" to="/admin/history">
            <i className="bi bi-clock-history"></i> Lịch sử hoạt động
          </Link>
          <button type="button" className="hc-btn hc-btn-outline" onClick={reload} disabled={loading}>
            <i className={`bi bi-arrow-clockwise ${loading ? "tc-spin" : ""}`}></i> Làm mới
          </button>
        </div>
      </div>

      {loading ? (
        <div className="hc-card">
          <Loading pad={60} />
        </div>
      ) : (
        <>
          <div className="ov-kpis">
            <Kpi
              label="Tổng tài khoản"
              value={accounts.length}
              sub={`${d.staff.length} nhân sự · ${accounts.length - d.staff.length} khách hàng`}
              icon="bi-people"
              tone="primary"
              to="/admin/accounts"
            />
            <Kpi
              label="Tài khoản bị khóa"
              value={d.locked.length}
              sub={d.locked.length ? "cần rà soát quyền truy cập" : "không có tài khoản bị khóa"}
              icon="bi-lock"
              tone={d.locked.length ? "warning" : "success"}
              to="/admin/accounts"
            />
            <Kpi
              label="Quản trị viên hoạt động"
              value={d.admins.length}
              sub={d.admins.length <= 1 ? "chỉ còn 1 quản trị viên" : "tài khoản ADMIN đang hoạt động"}
              icon="bi-shield-check"
              tone={d.admins.length <= 1 ? "warning" : "success"}
              to="/admin/accounts"
            />
            <Kpi label="Thao tác 24 giờ qua" value={d.last24h.length} sub={`${d.logins24h.length} lượt đăng nhập`} icon="bi-activity" tone="info" to="/admin/history" />
          </div>

          <div className="hc-card">
            <div className="hc-card-header">
              <CardTitle icon="bi-clock-history">Hoạt động gần đây</CardTitle>
              <Link className="ov-muted ov-more" to="/admin/history">
                Xem toàn bộ
              </Link>
            </div>
            {d.recentLogs.length === 0 ? (
              <Empty icon="bi-journal-text">Chưa có nhật ký hoạt động.</Empty>
            ) : (
              <div className="table-responsive">
                <table className="hc-table">
                  <thead>
                    <tr>
                      <th style={{ width: "170px" }}>Thời gian</th>
                      <th style={{ width: "180px" }}>Người thực hiện</th>
                      <th style={{ width: "160px" }}>Phân hệ</th>
                      <th style={{ width: "140px" }}>Hành động</th>
                      <th>Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recentLogs.slice(0, 8).map((log, i) => (
                      <tr key={log.logId || i}>
                        <td style={{ whiteSpace: "nowrap" }}>{logTime(log) ? formatDateTime(logTime(log)) : "—"}</td>
                        <td>{log.account?.fullName || log.performerName || log.account?.username || log.username || "Hệ thống"}</td>
                        <td>{log.moduleName || log.targetTable || "—"}</td>
                        <td>{log.action || log.actionType || "—"}</td>
                        <td>{log.newValue || log.oldValue || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
