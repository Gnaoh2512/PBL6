import React, { useEffect, useMemo, useState } from "react";
import { apiCall, formatDate, formatVND } from "../../services/api";
import { Link } from "react-router-dom";
import Paginated from "../../components/common/TablePagination";
import TableCardHeader from "../../components/common/TableCardHeader";
import DatePicker from "../../components/common/DatePicker";
import "./AdminReportsPage.css";

const DONUT_COLORS = ["#1e6b7b", "#2a9d8f", "#d97706", "#6366f1", "#dc2626", "#64748b", "#0ea5e9"];

function toLocalISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPresetRange(presetKey) {
  const today = new Date();
  const to = toLocalISO(today);
  if (presetKey === "7d") {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { from: toLocalISO(start), to };
  }
  if (presetKey === "month") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: toLocalISO(start), to };
  }
  if (presetKey === "year") {
    const start = new Date(today.getFullYear(), 0, 1);
    return { from: toLocalISO(start), to };
  }
  // default 30d
  const start = new Date(today);
  start.setDate(today.getDate() - 29);
  return { from: toLocalISO(start), to };
}

function formatCompactVND(value) {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} tỷ`;
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} tr`;
  if (abs >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
}

function csvSafeCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function DeltaBadge({ value, unit = "%" }) {
  if (value === null || value === undefined) {
    return <span className="rp-delta flat">Mới</span>;
  }
  const num = Number(value);
  if (Number.isNaN(num) || num === 0) {
    return <span className="rp-delta flat">0{unit}</span>;
  }
  const up = num > 0;
  return (
    <span className={`rp-delta ${up ? "up" : "down"}`}>
      {up ? "+" : ""}
      {num.toFixed(1)}
      {unit}
    </span>
  );
}

function RevenueBarChart({ series, mode }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const maxValue = useMemo(() => {
    if (!series || series.length === 0) return 1;
    let peak = 0;
    for (const pt of series) {
      const v = mode === "cash"
        ? Math.max(Number(pt.netCash || 0), 0)
        : Math.max(Number(pt.roomRevenue || 0) + Number(pt.serviceRevenue || 0), Number(pt.invoicedTotal || 0));
      if (v > peak) peak = v;
    }
    return peak > 0 ? peak : 1;
  }, [series, mode]);

  if (!series || series.length === 0) {
    return <div className="rp-empty">Chưa có dữ liệu doanh thu trong khoảng thời gian đã chọn.</div>;
  }

  const width = 680;
  const height = 260;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = plotW / series.length;
  const barW = Math.max(6, Math.min(34, slotW * 0.62));
  const labelStep = series.length > 14 ? Math.ceil(series.length / 10) : 1;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : null;

  return (
    <div className="rp-bar-chart-wrap">
      <svg className="rp-bar-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Biểu đồ doanh thu theo thời gian">
        {gridTicks.map((ratio) => {
          const y = padTop + plotH * (1 - ratio);
          return (
            <g key={ratio}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray={ratio === 0 ? undefined : "3 3"} />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                {formatCompactVND(maxValue * ratio)}
              </text>
            </g>
          );
        })}

        {series.map((pt, idx) => {
          const cx = padLeft + slotW * idx + slotW / 2;
          const x = cx - barW / 2;
          const isHovered = hoveredIdx === idx;
          const netCash = Math.max(Number(pt.netCash || 0), 0);
          const roomRev = Math.max(Number(pt.roomRevenue || 0), 0);
          const svcRev = Math.max(Number(pt.serviceRevenue || 0), 0);

          const cashH = (netCash / maxValue) * plotH;
          const roomH = (roomRev / maxValue) * plotH;
          const svcH = (svcRev / maxValue) * plotH;

          return (
            <g
              key={pt.bucketKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={padLeft + slotW * idx}
                y={padTop}
                width={slotW}
                height={plotH}
                fill={isHovered ? "rgba(30, 107, 123, 0.06)" : "transparent"}
              />
              {mode === "cash" ? (
                <rect
                  x={x}
                  y={padTop + plotH - cashH}
                  width={barW}
                  height={Math.max(cashH, netCash > 0 ? 2 : 0)}
                  fill={isHovered ? "#154e5a" : "#1e6b7b"}
                />
              ) : (
                <>
                  <rect
                    x={x}
                    y={padTop + plotH - roomH}
                    width={barW}
                    height={Math.max(roomH, roomRev > 0 ? 2 : 0)}
                    fill={isHovered ? "#154e5a" : "#1e6b7b"}
                  />
                  <rect
                    x={x}
                    y={padTop + plotH - roomH - svcH}
                    width={barW}
                    height={Math.max(svcH, svcRev > 0 ? 2 : 0)}
                    fill={isHovered ? "#1f7a6f" : "#2a9d8f"}
                  />
                </>
              )}
              {(idx % labelStep === 0 || idx === series.length - 1) && (
                <text x={cx} y={height - 10} textAnchor="middle" fontSize="10" fill="#64748b">
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="rp-chart-legend">
        {mode === "cash" ? (
          <span className="rp-legend-item">
            <span className="rp-legend-swatch" style={{ background: "#1e6b7b" }} />
            Thực thu ròng (đã trừ hoàn tiền)
          </span>
        ) : (
          <>
            <span className="rp-legend-item">
              <span className="rp-legend-swatch" style={{ background: "#1e6b7b" }} />
              Doanh thu tiền phòng
            </span>
            <span className="rp-legend-item">
              <span className="rp-legend-swatch" style={{ background: "#2a9d8f" }} />
              Doanh thu dịch vụ
            </span>
          </>
        )}
      </div>

      <div className="rp-hover-summary">
        {activePoint ? (
          <>
            <span>
              Kỳ: <strong>{activePoint.label}</strong>
            </span>
            <span>
              Thực thu ròng: <strong>{formatVND(activePoint.netCash)}</strong>
            </span>
            <span>
              Tiền phòng: <strong>{formatVND(activePoint.roomRevenue)}</strong>
            </span>
            <span>
              Dịch vụ: <strong>{formatVND(activePoint.serviceRevenue)}</strong>
            </span>
            <span>
              Đơn mới: <strong>{activePoint.bookingCount}</strong>
            </span>
          </>
        ) : (
          <span>Di chuột vào từng cột để xem chi tiết thực thu, tiền phòng, dịch vụ và số lượt đặt phòng.</span>
        )}
      </div>
    </div>
  );
}

function DonutBreakdown({ items, valueAccessor, centerLabel, centerValue, formatValue }) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const { total, slices } = useMemo(() => {
    const list = items || [];
    const sum = list.reduce((acc, item) => acc + Math.max(Number(valueAccessor(item) || 0), 0), 0);
    if (sum <= 0) return { total: 0, slices: [] };
    const computed = [];
    let offsetFraction = 0;
    list.forEach((item, idx) => {
      const val = Math.max(Number(valueAccessor(item) || 0), 0);
      const fraction = val / sum;
      computed.push({
        key: item.method || item.code || idx,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        dashLen: fraction * circumference,
        offset: -offsetFraction * circumference,
      });
      offsetFraction += fraction;
    });
    return { total: sum, slices: computed };
  }, [items, valueAccessor, circumference]);

  if (!items || items.length === 0 || total <= 0) {
    return <div className="rp-empty">Chưa có dữ liệu trong khoảng thời gian này.</div>;
  }

  return (
    <div className="rp-donut-layout">
      <svg className="rp-donut-svg" viewBox="0 0 180 180" role="img" aria-label={centerLabel}>
        <circle cx="90" cy="90" r={radius} fill="none" stroke="#eef2f4" strokeWidth="22" />
        {slices.map((slice) => (
          <circle
            key={slice.key}
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth="22"
            strokeDasharray={`${slice.dashLen} ${circumference - slice.dashLen}`}
            strokeDashoffset={slice.offset}
            transform="rotate(-90 90 90)"
          />
        ))}
        <text x="90" y="85" textAnchor="middle" fontSize="11" fill="#64748b" fontWeight="600">
          {centerLabel}
        </text>
        <text x="90" y="106" textAnchor="middle" fontSize="15" fill="#133d46" fontWeight="700">
          {centerValue}
        </text>
      </svg>

      <div className="rp-donut-list">
        {items.map((item, idx) => (
          <div className="rp-donut-row" key={item.method || item.code || idx}>
            <span className="rp-donut-left">
              <span className="rp-legend-swatch" style={{ background: DONUT_COLORS[idx % DONUT_COLORS.length] }} />
              <span>{item.label}</span>
            </span>
            <span className="rp-donut-right">
              <b>{formatValue(valueAccessor(item))}</b>
              <span>({Number(item.sharePct || 0).toFixed(1)}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminReportsPage() {
  const initialRange = useMemo(() => getPresetRange("30d"), []);
  const [activePreset, setActivePreset] = useState("30d");
  const [fromInput, setFromInput] = useState(initialRange.from);
  const [toInput, setToInput] = useState(initialRange.to);
  const [appliedRange, setAppliedRange] = useState(initialRange);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [chartMode, setChartMode] = useState("cash"); // cash | invoiced
  const [donutTab, setDonutTab] = useState("payment"); // payment | status
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const qs = new URLSearchParams({ from: appliedRange.from, to: appliedRange.to }).toString();
    apiCall(`/api/admin/reports/summary?${qs}`, { silentError: true, signal: controller.signal })
      .then((res) => {
        if (!active) return;
        if (res && res.success) {
          setReport(res.data);
          setError("");
        } else {
          setReport(null);
          setError(res?.message || "Không thể tải dữ liệu báo cáo.");
        }
      })
      .catch((err) => {
        if (!active || err.name === "AbortError") return;
        setReport(null);
        setError(err.message || "Không thể tải dữ liệu báo cáo.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [appliedRange, reloadKey]);

  const handlePreset = (presetKey) => {
    const next = getPresetRange(presetKey);
    setActivePreset(presetKey);
    setFromInput(next.from);
    setToInput(next.to);
    setLoading(true);
    setError("");
    setAppliedRange(next);
  };

  const handleRefresh = () => {
    setLoading(true);
    setError("");
    setReloadKey((k) => k + 1);
  };

  const handleApplyCustom = (event) => {
    event.preventDefault();
    if (!fromInput || !toInput) {
      setError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (fromInput > toInput) {
      setError("Ngày bắt đầu không được sau ngày kết thúc.");
      return;
    }
    setActivePreset("custom");
    setLoading(true);
    setError("");
    setAppliedRange({ from: fromInput, to: toInput });
  };

  const handleExportCsv = () => {
    if (!report) return;
    const k = report.kpis;
    const lines = [
      ["BÁO CÁO & THỐNG KÊ KHÁCH SẠN AZURE BAY"],
      [`Kỳ báo cáo`, `${report.fromDate} đến ${report.toDate}`, `So sánh kỳ trước`, `${report.previousFromDate} đến ${report.previousToDate}`],
      [],
      ["TỔNG QUAN CHỈ SỐ (KPI)", "Giá trị"],
      ["Thực thu ròng (VND)", k.netCashRevenue],
      ["Tổng thu gộp (VND)", k.grossCashInflow],
      ["Tổng hoàn tiền (VND)", k.totalRefund],
      ["Doanh thu hóa đơn (VND)", k.invoicedRevenue],
      ["Tiền phòng trên hóa đơn (VND)", k.roomChargeTotal],
      ["Tiền dịch vụ trên hóa đơn (VND)", k.serviceChargeTotal],
      ["Giảm giá Voucher (VND)", k.voucherDiscountTotal],
      ["Giảm giá Loyalty (VND)", k.loyaltyDiscountTotal],
      ["Công suất phòng (%)", k.occupancyRatePct],
      ["Số đêm phòng đã bán", k.soldRoomNights],
      ["Tổng đêm phòng khả dụng", k.availableRoomNights],
      ["ADR - Giá phòng TB/đêm (VND)", k.adr],
      ["RevPAR (VND)", k.revPar],
      ["Tổng lượt đặt phòng", k.totalBookings],
      ["Số đơn hủy", k.canceledBookings],
      ["Tỷ lệ hủy (%)", k.cancellationRatePct],
      [],
      ["CHI TIẾT DOANH THU THEO THỜI GIAN"],
      ["Kỳ", "Nhãn", "Thực thu ròng (VND)", "Hoàn tiền (VND)", "Tiền phòng HĐ (VND)", "Dịch vụ HĐ (VND)", "Tổng HĐ (VND)", "Số đơn đặt"],
      ...(report.revenueSeries || []).map((row) => [
        row.bucketKey,
        row.label,
        row.netCash,
        row.refund,
        row.roomRevenue,
        row.serviceRevenue,
        row.invoicedTotal,
        row.bookingCount,
      ]),
    ];

    const csvContent = "\uFEFF" + lines.map((cols) => cols.map(csvSafeCell).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `azure-bay-report-${report.fromDate}-to-${report.toDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const kpis = report?.kpis;
  const ops = report?.operations;
  const maxRoomTypeRev = useMemo(() => {
    const list = report?.topRoomTypes || [];
    return list.reduce((m, item) => Math.max(m, Number(item.estimatedRoomRevenue || 0)), 0) || 1;
  }, [report]);
  const maxServiceRev = useMemo(() => {
    const list = report?.topServices || [];
    return list.reduce((m, item) => Math.max(m, Number(item.totalRevenue || 0)), 0) || 1;
  }, [report]);

  const bookingSourcesText = useMemo(() => {
    const sources = report?.bookingSources || [];
    if (sources.length === 0) return "Chưa có đơn trong kỳ";
    return sources.map((s) => `${s.code === "ONLINE" ? "Online" : s.code === "WALK_IN" ? "Walk-in" : s.label}: ${s.count}`).join(" · ");
  }, [report]);

  return (
    <div className="ops-page rp-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Báo cáo &amp; Thống kê</h2>
          <p>Tổng hợp thực thu dòng tiền, công suất phòng, cơ cấu doanh thu và hiệu suất vận hành theo kỳ.</p>
        </div>
        <div className="rp-header-actions">
          <Link className="hc-btn hc-btn-primary" to="/admin/overview">
            <i className="bi bi-grid" /> Tổng quan
          </Link>
          <button type="button" className="hc-btn hc-btn-outline" onClick={() => window.print()} disabled={!report || loading}>
            <i className="bi bi-printer" /> In báo cáo
          </button>
          <button type="button" className="hc-btn hc-btn-outline" onClick={handleExportCsv} disabled={!report || loading}>
            <i className="bi bi-download" /> Xuất CSV (Excel)
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="hc-card rp-filter-card">
        <TableCardHeader icon="bi-calendar-range" title="Kỳ báo cáo" onRefresh={handleRefresh} loading={loading}>
          <div className="rp-presets tc-auto" role="group" aria-label="Chọn nhanh khoảng thời gian">
            {[
              { key: "7d", label: "7 ngày qua" },
              { key: "30d", label: "30 ngày qua" },
              { key: "month", label: "Tháng này" },
              { key: "year", label: "Năm nay" },
            ].map((preset) => (
              <button key={preset.key} type="button" className={`hc-btn hc-btn-sm ${activePreset === preset.key ? "hc-btn-primary" : "hc-btn-outline"}`} onClick={() => handlePreset(preset.key)}>
                {preset.label}
              </button>
            ))}
          </div>

          <form className="rp-date-form tc-auto" onSubmit={handleApplyCustom}>
            <div className="rp-date-pick">
              <DatePicker ariaLabel="Từ ngày" placeholder="Từ ngày" value={fromInput} max={toInput || undefined} onChange={setFromInput} />
            </div>
            <i className="bi bi-arrow-right rp-date-arrow" aria-hidden="true" />
            <div className="rp-date-pick">
              <DatePicker ariaLabel="Đến ngày" placeholder="Đến ngày" value={toInput} min={fromInput || undefined} onChange={setToInput} />
            </div>
            <button type="submit" className="hc-btn hc-btn-outline hc-btn-sm" disabled={loading}>
              Áp dụng
            </button>
          </form>
        </TableCardHeader>
        {report && (
          <div className="rp-period-strip">
            Từ <strong>{formatDate(report.fromDate)}</strong> đến <strong>{formatDate(report.toDate)}</strong> ({report.periodDays} ngày, gom theo <strong>{report.granularity === "DAY" ? "ngày" : "tháng"}</strong>) · So sánh với kỳ trước:{" "}
            {formatDate(report.previousFromDate)} – {formatDate(report.previousToDate)}
          </div>
        )}
      </div>

      {error && (
        <div className="hc-alert hc-alert-error" role="alert">
          <i className="bi bi-exclamation-triangle" /> {error}
        </div>
      )}

      {loading && <div className="hc-card rp-empty">Đang tổng hợp dữ liệu báo cáo…</div>}

      {!loading && report && kpis && (
        <>
          {/* Row 1: 4 KPI Cards */}
          <section className="rp-kpi-grid" aria-label="Chỉ số tổng quan">
            <div className="rp-kpi-card">
              <div className="rp-kpi-top">
                <span className="rp-kpi-label">Thực thu ròng</span>
                <DeltaBadge value={kpis.netCashRevenueChangePct} />
              </div>
              <div className="rp-kpi-value">{formatVND(kpis.netCashRevenue)}</div>
              <div className="rp-kpi-sub">
                Thu gộp: {formatVND(kpis.grossCashInflow)} · Hoàn tiền: {formatVND(kpis.totalRefund)}
              </div>
            </div>

            <div className="rp-kpi-card">
              <div className="rp-kpi-top">
                <span className="rp-kpi-label">Công suất phòng</span>
                <DeltaBadge value={kpis.occupancyRateChangePts} unit=" điểm %" />
              </div>
              <div className="rp-kpi-value">{Number(kpis.occupancyRatePct || 0).toFixed(1)}%</div>
              <div className="rp-kpi-sub">
                {kpis.soldRoomNights}/{kpis.availableRoomNights} đêm ({kpis.activeRoomCount} phòng) · ADR {formatCompactVND(kpis.adr)} · RevPAR{" "}
                {formatCompactVND(kpis.revPar)}
              </div>
            </div>

            <div className="rp-kpi-card">
              <div className="rp-kpi-top">
                <span className="rp-kpi-label">Lượt đặt phòng</span>
                <DeltaBadge value={kpis.totalBookingsChangePct} />
              </div>
              <div className="rp-kpi-value">{kpis.totalBookings}</div>
              <div className="rp-kpi-sub">
                Hủy: {kpis.canceledBookings} ({Number(kpis.cancellationRatePct || 0).toFixed(1)}%) · {bookingSourcesText}
              </div>
            </div>

            <div className="rp-kpi-card">
              <div className="rp-kpi-top">
                <span className="rp-kpi-label">Hóa đơn &amp; Giảm giá</span>
                <DeltaBadge value={kpis.totalDiscountChangePct} />
              </div>
              <div className="rp-kpi-value">{formatVND(kpis.invoicedRevenue)}</div>
              <div className="rp-kpi-sub">
                Phòng: {formatCompactVND(kpis.roomChargeTotal)} · DV: {formatCompactVND(kpis.serviceChargeTotal)} · Giảm giá:{" "}
                {formatCompactVND(kpis.totalDiscount)} (Voucher {formatCompactVND(kpis.voucherDiscountTotal)} / Loyalty{" "}
                {formatCompactVND(kpis.loyaltyDiscountTotal)})
              </div>
            </div>
          </section>

          {/* Row 2: Revenue series + Donut breakdown */}
          <section className="rp-charts-grid">
            <div className="hc-card">
              <TableCardHeader
                icon="bi-bar-chart-line"
                title={`Biểu đồ doanh thu theo ${report.granularity === "DAY" ? "ngày" : "tháng"}`}
                subtitle={chartMode === "cash" ? "Tính theo ngày ghi nhận thanh toán (đã trừ giao dịch hoàn tiền)" : "Tính theo ngày xuất hóa đơn (loại trừ hóa đơn đã hủy)"}
                actions={
                  <div className="hc-tab-group in-title" role="tablist">
                    <button type="button" className={`hc-tab-btn ${chartMode === "cash" ? "active" : ""}`} onClick={() => setChartMode("cash")}>
                      Thực thu ròng
                    </button>
                    <button type="button" className={`hc-tab-btn ${chartMode === "invoiced" ? "active" : ""}`} onClick={() => setChartMode("invoiced")}>
                      Phòng &amp; Dịch vụ
                    </button>
                  </div>
                }
              />
              <div className="rp-card-body">
                <RevenueBarChart series={report.revenueSeries} mode={chartMode} />
              </div>
            </div>

            <div className="hc-card">
              <TableCardHeader
                icon="bi-pie-chart"
                title={donutTab === "payment" ? "Phương thức thanh toán" : "Trạng thái đặt phòng"}
                subtitle={donutTab === "payment" ? "Tỷ trọng theo tổng tiền thu gộp" : "Phân bố các đơn tạo trong kỳ"}
                actions={
                  <div className="hc-tab-group in-title" role="tablist">
                    <button type="button" className={`hc-tab-btn ${donutTab === "payment" ? "active" : ""}`} onClick={() => setDonutTab("payment")}>
                      Thanh toán
                    </button>
                    <button type="button" className={`hc-tab-btn ${donutTab === "status" ? "active" : ""}`} onClick={() => setDonutTab("status")}>
                      Đặt phòng
                    </button>
                  </div>
                }
              />
              <div className="rp-card-body">
                {donutTab === "payment" ? (
                  <DonutBreakdown
                    items={report.paymentMethods}
                    valueAccessor={(item) => item.inflowAmount}
                    centerLabel="Tổng thu"
                    centerValue={formatCompactVND(kpis.grossCashInflow)}
                    formatValue={formatVND}
                  />
                ) : (
                  <DonutBreakdown
                    items={report.bookingStatuses}
                    valueAccessor={(item) => item.count}
                    centerLabel="Tổng đơn"
                    centerValue={String(kpis.totalBookings)}
                    formatValue={(v) => `${v} đơn`}
                  />
                )}
              </div>
            </div>
          </section>

          {/* Row 3: Top Room Types & Top Services */}
          <section className="rp-two-col">
            <div className="hc-card">
              <TableCardHeader icon="bi-building" title="Hiệu quả theo hạng phòng" subtitle="Theo số đêm phòng thực bán nằm trong kỳ" />
              <div className="rp-card-body">
                {(report.topRoomTypes || []).length === 0 ? (
                  <div className="rp-empty">Chưa có đêm phòng nào được bán trong kỳ.</div>
                ) : (
                  <div className="rp-rank-list">
                    {report.topRoomTypes.map((rt) => {
                      const pct = Math.min(100, (Number(rt.estimatedRoomRevenue || 0) / maxRoomTypeRev) * 100);
                      return (
                        <div className="rp-rank-item" key={rt.roomTypeId ?? rt.typeName}>
                          <div className="rp-rank-head">
                            <span className="rp-rank-name">{rt.typeName}</span>
                            <span className="rp-rank-meta">
                              {rt.soldNights} đêm · {rt.bookingCount} đơn · <strong>{formatVND(rt.estimatedRoomRevenue)}</strong> (
                              {Number(rt.sharePct || 0).toFixed(1)}%)
                            </span>
                          </div>
                          <div className="rp-rank-track">
                            <div className="rp-rank-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="hc-card">
              <TableCardHeader icon="bi-cup-hot" title="Top dịch vụ phát sinh" subtitle="Tổng hợp từ lịch sử sử dụng dịch vụ (loại trừ đơn hủy)" />
              <div className="rp-card-body">
                {(report.topServices || []).length === 0 ? (
                  <div className="rp-empty">Chưa có dịch vụ nào được sử dụng trong kỳ.</div>
                ) : (
                  <div className="rp-rank-list">
                    {report.topServices.slice(0, 8).map((svc) => {
                      const pct = Math.min(100, (Number(svc.totalRevenue || 0) / maxServiceRev) * 100);
                      return (
                        <div className="rp-rank-item" key={svc.serviceId ?? svc.serviceName}>
                          <div className="rp-rank-head">
                            <span className="rp-rank-name">
                              {svc.serviceName} <span className="rp-card-sub">({svc.categoryName})</span>
                            </span>
                            <span className="rp-rank-meta">
                              {svc.usageCount} lượt (SL {svc.totalQuantity}) · <strong>{formatVND(svc.totalRevenue)}</strong>
                            </span>
                          </div>
                          <div className="rp-rank-track">
                            <div className="rp-rank-fill" style={{ width: `${pct}%`, background: "#2a9d8f" }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Row 4: Operations & Cashier Shift summary */}
          {ops && (
            <section className="hc-card">
              <TableCardHeader icon="bi-activity" title="Vận hành nội bộ &amp; Đối soát ca thu ngân" subtitle="Tỷ lệ hoàn thành, thời gian xử lý trung bình và độ khớp tiền mặt cuối ca" />
              <div className="rp-card-body">
                <div className="rp-ops-grid">
                  <div className="rp-ops-tile">
                    <div className="rp-ops-title">
                      <i className="bi bi-stars" /> Buồng phòng
                    </div>
                    <div className="rp-ops-main">
                      {ops.cleaning.completed}/{ops.cleaning.total}
                    </div>
                    <div className="rp-ops-sub">
                      Hoàn thành: {Number(ops.cleaning.completionRatePct || 0).toFixed(1)}% · Đang mở: {ops.cleaning.pendingOrActive}
                      <br />
                      TB xử lý: {ops.cleaning.avgResolutionMinutes != null ? `${ops.cleaning.avgResolutionMinutes} phút` : "Chưa có dữ liệu"}
                    </div>
                  </div>

                  <div className="rp-ops-tile">
                    <div className="rp-ops-title">
                      <i className="bi bi-tools" /> Bảo trì thiết bị
                    </div>
                    <div className="rp-ops-main">
                      {ops.maintenance.completed}/{ops.maintenance.total}
                    </div>
                    <div className="rp-ops-sub">
                      Hoàn thành: {Number(ops.maintenance.completionRatePct || 0).toFixed(1)}% · Đang mở: {ops.maintenance.pendingOrActive}
                      <br />
                      TB xử lý: {ops.maintenance.avgResolutionMinutes != null ? `${ops.maintenance.avgResolutionMinutes} phút` : "Chưa có dữ liệu"}
                    </div>
                  </div>

                  <div className="rp-ops-tile">
                    <div className="rp-ops-title">
                      <i className="bi bi-bell" /> Yêu cầu dịch vụ
                    </div>
                    <div className="rp-ops-main">
                      {ops.serviceRequests.completed}/{ops.serviceRequests.total}
                    </div>
                    <div className="rp-ops-sub">
                      Hoàn thành: {Number(ops.serviceRequests.completionRatePct || 0).toFixed(1)}% · Đang mở: {ops.serviceRequests.pendingOrActive}
                      <br />
                      TB xử lý:{" "}
                      {ops.serviceRequests.avgResolutionMinutes != null ? `${ops.serviceRequests.avgResolutionMinutes} phút` : "Chưa có dữ liệu"}
                    </div>
                  </div>

                  <div className="rp-ops-tile">
                    <div className="rp-ops-title">
                      <i className="bi bi-cash-coin" /> Ca thu ngân
                    </div>
                    <div className="rp-ops-main">
                      {ops.cashierShifts.closedShifts}/{ops.cashierShifts.totalShifts} đã chốt
                    </div>
                    <div className="rp-ops-sub">
                      Đang mở: {ops.cashierShifts.openShifts} · Ca lệch két: {ops.cashierShifts.shiftsWithDiscrepancy}
                      <br />
                      Tổng lệch tiền mặt: <strong>{formatVND(ops.cashierShifts.totalDiscrepancy)}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Row 5: Detailed Revenue Table */}
          <section className="hc-card rp-table-card">
            <TableCardHeader icon="bi-table" title={`Bảng chi tiết doanh thu theo ${report.granularity === "DAY" ? "ngày" : "tháng"}`} subtitle="Hiển thị toàn bộ các mốc thời gian trong kỳ để đối chiếu khi xuất CSV" />
            <div className="rp-card-body is-flush">
              <Paginated items={report.revenueSeries || []} pageSize={10}>
                {(pageItems) => (
                  <div className="hc-table-wrap">
                    <table className="hc-table">
                      <thead>
                        <tr>
                          <th>Kỳ</th>
                          <th className="rp-num">Thực thu ròng</th>
                          <th className="rp-num">Hoàn tiền</th>
                          <th className="rp-num">Tiền phòng (HĐ)</th>
                          <th className="rp-num">Dịch vụ (HĐ)</th>
                          <th className="rp-num">Tổng hóa đơn</th>
                          <th className="rp-num">Đơn mới</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageItems.map((row) => (
                          <tr key={row.bucketKey}>
                            <td>
                              <strong>{row.label}</strong>
                            </td>
                            <td className="rp-num">{formatVND(row.netCash)}</td>
                            <td className="rp-num">{formatVND(row.refund)}</td>
                            <td className="rp-num">{formatVND(row.roomRevenue)}</td>
                            <td className="rp-num">{formatVND(row.serviceRevenue)}</td>
                            <td className="rp-num">
                              <strong>{formatVND(row.invoicedTotal)}</strong>
                            </td>
                            <td className="rp-num">{row.bookingCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Paginated>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
