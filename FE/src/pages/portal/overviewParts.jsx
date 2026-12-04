import { useState } from "react";
import { Link } from "react-router-dom";
import "../admin/AdminReportsPage.css";

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */
const pad2 = (n) => String(n).padStart(2, "0");

export const localISODate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const addDays = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  return localISODate(new Date(y, m - 1, d + days));
};

/** "YYYY-MM-DD" from an ISO string / LocalDate / Jackson array. */
export const dayKey = (value) => {
  if (!value) return "";
  if (Array.isArray(value)) return `${value[0]}-${pad2(value[1])}-${pad2(value[2])}`;
  return String(value).slice(0, 10);
};

export const toTime = (value) => {
  if (!value) return null;
  if (Array.isArray(value)) return new Date(value[0], value[1] - 1, value[2], value[3] || 0, value[4] || 0).getTime();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
};

export const hhmm = (value) => {
  if (!value) return "";
  if (Array.isArray(value)) return `${pad2(value[0])}:${pad2(value[1] || 0)}`;
  const s = String(value);
  return s.includes("T") ? s.slice(11, 16) : s.slice(0, 5);
};

export const shortDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  const names = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return { dow: names[new Date(y, m - 1, d).getDay()], dm: `${pad2(d)}/${pad2(m)}` };
};

export const hoursSince = (value) => {
  const t = toTime(value);
  return t == null ? 0 : (Date.now() - t) / 3600000;
};

export const formatHours = (h) => {
  if (h == null || Number.isNaN(h)) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} phút`;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0)} giờ`;
  return `${Math.round(h / 24)} ngày`;
};

export const compactVND = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(1)} tỷ`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1)} tr`;
  if (Math.abs(v) >= 1e3) return `${Math.round(v / 1e3)}k`;
  return `${v}`;
};

/* ------------------------------------------------------------------ */
/* Vocabulary                                                          */
/* ------------------------------------------------------------------ */
export const ROOM_STATUS = {
  AVAILABLE: { label: "Sẵn sàng", color: "var(--hc-success)" },
  VACANT: { label: "Sẵn sàng", color: "var(--hc-success)" },
  OCCUPIED: { label: "Có khách", color: "var(--hc-error)" },
  CLEANING: { label: "Đang dọn", color: "var(--hc-warning)" },
  MAINTENANCE: { label: "Bảo trì", color: "#8b5cf6" },
  RESERVED: { label: "Đã đặt", color: "var(--hc-info)" },
  OUT_OF_SERVICE: { label: "Ngừng sử dụng", color: "var(--hc-text-muted)" },
};

export const BOOKING_STATUS = {
  PENDING_DEPOSIT: { label: "Chờ đặt cọc", badge: "hc-badge-warning", color: "var(--hc-warning)" },
  CONFIRMED: { label: "Đã xác nhận", badge: "hc-badge-success", color: "var(--hc-success)" },
  CHECKED_IN: { label: "Đang lưu trú", badge: "hc-badge-info", color: "var(--hc-info)" },
  CHECKED_OUT: { label: "Đã trả phòng", badge: "hc-badge-muted", color: "var(--hc-text-muted)" },
  CANCELED: { label: "Đã hủy", badge: "hc-badge-error", color: "var(--hc-error)" },
  EXPIRED: { label: "Hết hạn", badge: "hc-badge-muted", color: "#94a3b8" },
  NO_SHOW: { label: "Không đến", badge: "hc-badge-muted", color: "#b45309" },
};

export const TASK_STATUS = {
  PENDING: { label: "Chờ xử lý", badge: "hc-badge-warning" },
  OPEN: { label: "Chờ xử lý", badge: "hc-badge-warning" },
  IN_PROGRESS: { label: "Đang làm", badge: "hc-badge-info" },
  DELIVERING: { label: "Đang giao", badge: "hc-badge-info" },
  AWAITING_INSPECTION: { label: "Chờ kiểm tra", badge: "hc-badge-primary" },
  DONE: { label: "Đã sửa xong", badge: "hc-badge-primary" },
  COMPLETED: { label: "Hoàn tất", badge: "hc-badge-success" },
  CONFIRMED: { label: "Đã nghiệm thu", badge: "hc-badge-success" },
  CANCELED: { label: "Đã hủy", badge: "hc-badge-muted" },
  CANCELLED: { label: "Đã hủy", badge: "hc-badge-muted" },
};

export const PRIORITY_META = {
  URGENT: { label: "Khẩn cấp", badge: "hc-badge-error", rank: 1 },
  HIGH: { label: "Cao", badge: "hc-badge-error", rank: 2 },
  MEDIUM: { label: "Trung bình", badge: "hc-badge-warning", rank: 3 },
  NORMAL: { label: "Bình thường", badge: "hc-badge-info", rank: 3 },
  LOW: { label: "Thấp", badge: "hc-badge-muted", rank: 4 },
};

export const TASK_TYPE_META = {
  cleaning: { label: "Dọn phòng", badge: "hc-badge-info", icon: "bi-stars", link: "/staff/rooms" },
  maintenance: { label: "Bảo trì", badge: "hc-badge-warning", icon: "bi-tools", link: "/staff/maintenance" },
  service: { label: "Dịch vụ", badge: "hc-badge-primary", icon: "bi-bell", link: "/staff/requests" },
};

export const EQUIPMENT_STATUS = {
  WORKING: { label: "Hoạt động tốt", color: "var(--hc-success)" },
  BROKEN: { label: "Hỏng", color: "var(--hc-error)" },
  UNDER_REPAIR: { label: "Đang sửa", color: "var(--hc-warning)" },
  RETIRED: { label: "Ngừng dùng", color: "var(--hc-text-muted)" },
};

export const ROLE_SHORT = {
  MANAGER: "Quản lý",
  RECEPTIONIST: "Lễ tân",
  HOUSEKEEPING: "Buồng phòng",
  MAINTENANCE: "Kỹ thuật",
  SERVICE_STAFF: "Phục vụ",
  ADMIN: "Quản trị",
};

const CLOSED = ["COMPLETED", "CONFIRMED", "CANCELED", "CANCELLED", "DONE", "AWAITING_INSPECTION", "REJECTED"];
export const isOpenTask = (task) => !CLOSED.includes(String(task.status || "").toUpperCase());
export const priorityRank = (p) => PRIORITY_META[String(p || "").toUpperCase()]?.rank || 3;

/* ------------------------------------------------------------------ */
/* Tiny presentational components                                      */
/* ------------------------------------------------------------------ */
export function Loading({ pad = 30 }) {
  return (
    <div className="hc-loading-spinner" style={{ padding: `${pad}px 0` }}>
      <div className="hc-spinner"></div>
    </div>
  );
}

export function Empty({ icon = "bi-inbox", children }) {
  return (
    <div className="hc-empty-state" style={{ padding: "26px 0" }}>
      <i className={`bi ${icon}`}></i>
      <p>{children}</p>
    </div>
  );
}

export function CardTitle({ icon, children }) {
  return (
    <div className="hc-card-title">
      <i className={`bi ${icon}`}></i>
      {children}
    </div>
  );
}

/** One metric, rendered like the Reports KPI tiles. tone: primary | success | warning | danger | info */
export function Kpi({ label, value, sub, icon, tone = "primary", to }) {
  const body = (
    <>
      <div className="rp-kpi-top">
        <span className="rp-kpi-label">{label}</span>
        {icon && <i className={`bi ${icon} ov-kpi-ico is-${tone}`}></i>}
      </div>
      <div className={`rp-kpi-value ${tone === "danger" ? "is-danger" : ""}`}>{value}</div>
      {sub && <div className="rp-kpi-sub">{sub}</div>}
    </>
  );
  return to ? (
    <Link to={to} className="rp-kpi-card is-link">
      {body}
    </Link>
  ) : (
    <div className="rp-kpi-card">{body}</div>
  );
}

/** Ranking bars (same look as the Reports ranking lists): items = [{ label, value, color, hint }] */
export function BarList({ items, total, format = (v) => v }) {
  const max = total ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rp-rank-list">
      {items.map((item) => (
        <div className="rp-rank-item" key={item.label}>
          <div className="rp-rank-head">
            <span className="rp-rank-name">{item.label}</span>
            <span className="rp-rank-meta">
              <strong>{format(item.value)}</strong>
              {item.hint}
            </span>
          </div>
          <div className="rp-rank-track">
            <div className="rp-rank-fill" style={{ width: `${Math.min(100, (item.value / max) * 100)}%`, background: item.color || undefined }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Donut with a legend list (same look as the Reports donut). segments = [{ label, value, color }] */
export function Donut({ segments, centerLabel = "Tổng", centerValue, format = (v) => v, horizontal = false }) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((s, x) => s + Math.max(x.value, 0), 0);
  let offset = 0;
  const slices = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const len = (s.value / (total || 1)) * circumference;
      const slice = { ...s, len, offset: -offset };
      offset += len;
      return slice;
    });
  return (
    <div className={`rp-donut-layout${horizontal ? " is-row" : ""}`}>
      <svg className="rp-donut-svg" viewBox="0 0 180 180" role="img" aria-label={centerLabel}>
        <circle cx="90" cy="90" r={radius} fill="none" stroke="#eef2f4" strokeWidth="22" />
        {slices.map((s) => (
          <circle key={s.label} cx="90" cy="90" r={radius} fill="none" stroke={s.color} strokeWidth="22" strokeDasharray={`${s.len} ${circumference - s.len}`} strokeDashoffset={s.offset} transform="rotate(-90 90 90)" />
        ))}
        <text x="90" y="85" textAnchor="middle" fontSize="11" fill="#64748b" fontWeight="600">
          {centerLabel}
        </text>
        <text x="90" y="106" textAnchor="middle" fontSize="15" fill="#133d46" fontWeight="700">
          {centerValue ?? total}
        </text>
      </svg>
      <div className="rp-donut-list">
        {segments.map((s) => (
          <div className="rp-donut-row" key={s.label}>
            <span className="rp-donut-left">
              <span className="rp-legend-swatch" style={{ background: s.color }} />
              <span>{s.label}</span>
            </span>
            <span className="rp-donut-right">
              <b>{format(s.value)}</b>
              <span>({total ? ((s.value / total) * 100).toFixed(1) : "0.0"}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Kept for existing call sites: a status split is now shown as a donut. */
export const StackBar = Donut;

/**
 * SVG bar chart in the Reports style (grid lines, compact axis labels, hover band), optionally stacked.
 * columns = [{ key, top, bottom, parts: [{ name, value, color }] }]
 */
export function ColumnChart({ columns, format = (v) => v, height = 240, defaultIndex = null, defaultLabel = "" }) {
  const [hover, setHover] = useState(null);
  const width = 680;
  const padLeft = 52;
  const padRight = 12;
  const padTop = 22;
  const padBottom = 40;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const totals = columns.map((c) => c.parts.reduce((s, p) => s + Math.max(p.value, 0), 0));
  const max = Math.max(1, ...totals);
  const slotW = plotW / Math.max(columns.length, 1);
  const barW = Math.max(8, Math.min(40, slotW * 0.56));
  const shown = hover != null ? hover : defaultIndex; // when nothing is hovered, keep showing the default column (e.g. today)
  const active = shown != null ? columns[shown] : null;

  return (
    <div className="rp-bar-chart-wrap">
      <svg className="rp-bar-svg" style={{ height }} viewBox={`0 0 ${width} ${height}`} role="img">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padTop + plotH * (1 - ratio);
          return (
            <g key={ratio}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray={ratio === 0 ? undefined : "3 3"} />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                {format(Math.round(max * ratio))}
              </text>
            </g>
          );
        })}
        {columns.map((c, idx) => {
          const cx = padLeft + slotW * idx + slotW / 2;
          let acc = 0;
          return (
            <g key={c.key} onMouseEnter={() => setHover(idx)} onMouseLeave={() => setHover(null)} style={{ cursor: "default" }}>
              <rect x={padLeft + slotW * idx} y={padTop} width={slotW} height={plotH} fill={shown === idx ? "rgba(30, 107, 123, 0.06)" : "transparent"} />
              {c.parts.map((part) => {
                const h = (Math.max(part.value, 0) / max) * plotH;
                const y = padTop + plotH - acc - h;
                acc += h;
                return part.value > 0 ? <rect key={part.name} x={cx - barW / 2} y={y} width={barW} height={Math.max(h, 2)} fill={part.color} /> : null;
              })}
              {totals[idx] > 0 && (
                <text x={cx} y={padTop + plotH - acc - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#133d46">
                  {format(totals[idx])}
                </text>
              )}
              <text x={cx} y={height - 22} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">
                {c.top}
              </text>
              <text x={cx} y={height - 9} textAnchor="middle" fontSize="10" fill="#64748b">
                {c.bottom}
              </text>
            </g>
          );
        })}
      </svg>
      {active && (
        <div className="rp-hover-summary">
          <span>
            <strong>
              {hover == null && defaultLabel ? `${defaultLabel} · ` : ""}
              {active.top} {active.bottom}
            </strong>
          </span>
          {active.parts.map((p) => (
            <span key={p.name}>
              {p.name}: <strong>{format(p.value)}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="rp-chart-legend">
      {items.map((s) => (
        <span className="rp-legend-item" key={s.label}>
          <span className="rp-legend-swatch" style={{ background: s.color }}></span>
          {s.label}
        </span>
      ))}
    </div>
  );
}

/** Pulls `data` out of an allSettled result, always returning an array unless `fallback` is given. */
export const settledList = (result) => (result?.status === "fulfilled" && result.value?.success && Array.isArray(result.value.data) ? result.value.data : []);
export const settledData = (result, fallback = null) => (result?.status === "fulfilled" && result.value?.success ? result.value.data : fallback);
