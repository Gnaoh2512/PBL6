import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Modal from "./Modal";
import { apiCall, formatVND } from "../../services/api";

/**
 * Cash check-out confirmation, shared by the front-desk check-out (staff bookings)
 * and the forced settlement of an occupied room (admin rooms) so both look the same.
 *
 * Props: isOpen, onClose, onConfirm, title, subtitle, guestName, loading, working, folio
 * The confirm button stays disabled until a cashier shift is open.
 */
export default function CheckoutModal({ isOpen, onClose, onConfirm, title = "Check-out khách tại quầy", subtitle, guestName, loading = false, working = false, folio }) {
  // undefined = checking, true = a cashier shift is open, false = no open shift
  const [shiftOpen, setShiftOpen] = useState(undefined);
  const [earlyPolicy, setEarlyPolicy] = useState("FULL_STAY");
  const [cancelOpenServices, setCancelOpenServices] = useState(false);
  const [chargeOverstay, setChargeOverstay] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setShiftOpen(undefined);
    setEarlyPolicy("FULL_STAY");
    setCancelOpenServices(false);
    setChargeOverstay(false);
    apiCall("/api/staff/cashier-shifts/me", { silentError: true })
      .then((res) => active && setShiftOpen(Boolean(res?.success && String(res.data?.status || "").toUpperCase() === "OPEN")))
      .catch(() => active && setShiftOpen(false));
    return () => {
      active = false;
    };
  }, [isOpen]);

  const openServicesCount = Number(folio?.openServiceRequestsCount || 0);
  const openServicesList = Array.isArray(folio?.openServiceRequestSummaries) ? folio.openServiceRequestSummaries : [];
  const earlyEligible = Boolean(folio?.earlyCheckoutEligible);
  const overdueNights = Number(folio?.overdueNights || 0);

  // Compute displayed estimate according to chosen policy
  const baseRoomCharge = Number(folio?.roomCharge || 0);
  const serviceCharge = Number(folio?.serviceCharge || 0);
  const discountAmount = Number(folio?.discountAmount || 0);
  const depositPaid = Number(folio?.depositPaid ?? folio?.depositApplied ?? 0);

  let effectiveRoomCharge = baseRoomCharge;
  if (earlyEligible && earlyPolicy === "ACTUAL_PLUS_FEE" && folio?.earlyCheckoutRoomChargeEstimate != null) {
    effectiveRoomCharge = Number(folio.earlyCheckoutRoomChargeEstimate);
  } else if (overdueNights > 0 && chargeOverstay) {
    effectiveRoomCharge = baseRoomCharge + overdueNights * Number(folio?.pricePerNight || 0);
  }

  const useDynamicEstimate =
    (earlyEligible && earlyPolicy === "ACTUAL_PLUS_FEE") || (overdueNights > 0 && chargeOverstay);
  const displayedTotal = useDynamicEstimate
    ? Math.max(0, Math.round((effectiveRoomCharge + serviceCharge) * 1.1 - discountAmount))
    : Number(folio?.totalAmount || 0);
  const rawBalance = useDynamicEstimate
    ? displayedTotal - depositPaid
    : Number(folio?.finalBalance ?? folio?.balanceDue ?? folio?.remainingBalance ?? 0);
  const cashToCollect = Math.max(0, rawBalance);
  const overpaidDisplay = useDynamicEstimate
    ? Math.max(0, depositPaid - displayedTotal)
    : Number(folio?.overpaidAmount || 0);

  const openServicesResolved = openServicesCount === 0 || cancelOpenServices;
  const ready = Boolean(folio) && !loading && shiftOpen === true && openServicesResolved;

  const handleConfirmClick = () => {
    onConfirm?.({
      earlyCheckoutPolicy: earlyEligible ? earlyPolicy : "FULL_STAY",
      cancelOpenServiceRequests: cancelOpenServices,
      chargeOverstayNights: chargeOverstay,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={working ? () => {} : onClose}
      title={title}
      subtitle={subtitle}
      icon="bi-box-arrow-right"
      accent="#dc2626"
      maxWidth="540px"
      footer={
        <>
          <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={onClose} disabled={working}>
            Hủy
          </button>
          <button type="button" className="hc-btn hc-btn-danger hc-btn-sm" onClick={handleConfirmClick} disabled={working || !ready}>
            {working ? "Đang xử lý…" : "Xác nhận đã thu tiền & trả phòng"}
          </button>
        </>
      }
    >
      <div className="u-col-16">
        {loading || !folio ? (
          <div className="hc-loading-spinner" style={{ padding: "24px 0" }}>
            <div className="hc-spinner"></div>
          </div>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              Khách <strong>{guestName || folio.customerName || "—"}</strong> sẽ được trả phòng ngay sau khi bạn xác nhận đã thu đủ tiền mặt.
            </p>

            {/* Chính sách trả phòng sớm (2 chế độ) */}
            {earlyEligible && (
              <div
                style={{
                  background: "#f0f9ff",
                  border: "1px solid #bae6fd",
                  borderRadius: "var(--hc-radius-sm)",
                  padding: "12px 14px",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ fontWeight: 700, color: "#0369a1", marginBottom: "8px" }}>
                  <i className="bi bi-clock-history" style={{ marginRight: "6px" }} />
                  Khách trả phòng sớm — Chọn chính sách tính tiền phòng:
                </div>
                <label style={{ display: "flex", gap: "8px", alignItems: "flex-start", marginBottom: "6px", cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="earlyPolicy"
                    checked={earlyPolicy === "FULL_STAY"}
                    onChange={() => setEarlyPolicy("FULL_STAY")}
                  />
                  <span>
                    <strong>Thanh toán đủ 100%</strong> theo số đêm đã đặt ({formatVND(baseRoomCharge)})
                  </span>
                </label>
                <label style={{ display: "flex", gap: "8px", alignItems: "flex-start", cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="earlyPolicy"
                    checked={earlyPolicy === "ACTUAL_PLUS_FEE"}
                    onChange={() => setEarlyPolicy("ACTUAL_PLUS_FEE")}
                  />
                  <span>
                    <strong>Đêm thực tế + Phí trả sớm 50%</strong> các đêm còn lại (Tiền phòng:{" "}
                    <strong>{formatVND(folio.earlyCheckoutRoomChargeEstimate || 0)}</strong>, gồm phí{" "}
                    {formatVND(folio.earlyCheckoutFeeEstimate || 0)})
                  </span>
                </label>
              </div>
            )}

            {/* Quá hạn trả phòng (Overstay) */}
            {overdueNights > 0 && (
              <div
                style={{
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  borderRadius: "var(--hc-radius-sm)",
                  padding: "10px 14px",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ fontWeight: 700, color: "#b45309", marginBottom: "6px" }}>
                  <i className="bi bi-alarm" style={{ marginRight: "6px" }} />
                  Khách đang quá hạn trả phòng {overdueNights} đêm!
                </div>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" }}>
                  <input type="checkbox" checked={chargeOverstay} onChange={(e) => setChargeOverstay(e.target.checked)} />
                  <span>Cộng thêm {overdueNights} đêm quá hạn vào tiền phòng ({formatVND(overdueNights * Number(folio.pricePerNight || 0))})</span>
                </label>
              </div>
            )}

            {/* Cảnh báo yêu cầu dịch vụ đang mở */}
            {openServicesCount > 0 && (
              <div
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "var(--hc-radius-sm)",
                  padding: "10px 14px",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ fontWeight: 700, color: "#b91c1c", marginBottom: "6px" }}>
                  <i className="bi bi-exclamation-octagon" style={{ marginRight: "6px" }} />
                  Còn {openServicesCount} yêu cầu dịch vụ chưa hoàn tất:
                </div>
                <ul style={{ margin: "0 0 8px 18px", padding: 0, color: "#7f1d1d" }}>
                  {openServicesList.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer", fontWeight: 600 }}>
                  <input type="checkbox" checked={cancelOpenServices} onChange={(e) => setCancelOpenServices(e.target.checked)} />
                  <span>Xác nhận tự động hủy các phiếu dịch vụ đang mở này khi Check-out</span>
                </label>
              </div>
            )}

            <div
              style={{
                background: "var(--hc-bg-subtle, #f8fafc)",
                border: "1px solid var(--hc-border-light, #e2e8f0)",
                borderRadius: "var(--hc-radius-sm)",
                padding: "12px 16px",
                fontSize: "0.875rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                <span>Tổng hóa đơn {useDynamicEstimate ? "(tạm tính theo lựa chọn)" : ""}</span>
                <strong>{formatVND(displayedTotal)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                <span>Tiền cọc đã thanh toán</span>
                <strong className="u-text-success">- {formatVND(depositPaid)}</strong>
              </div>
              {overpaidDisplay > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", color: "#b45309", fontWeight: 700 }}>
                  <span>Tiền thừa cần hoàn lại khách</span>
                  <strong>{formatVND(overpaidDisplay)}</strong>
                </div>
              )}
            </div>

            <div style={{ textAlign: "center", padding: "14px", borderRadius: "var(--hc-radius-md)", background: "#fef2f2", border: "1px solid #fecaca" }}>
              <div style={{ fontSize: "12.5px", color: "#991b1b", textTransform: "uppercase", letterSpacing: "0.04em" }}>Số tiền mặt cần thu</div>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#b91c1c", marginTop: "4px" }}>{formatVND(cashToCollect)}</div>
            </div>

            {shiftOpen === false && (
              <div className="hc-alert hc-alert-error" role="alert">
                Chưa có ca thu ngân đang mở nên chưa thể check-out. <Link to="/staff/shifts">Mở ca thu ngân</Link> rồi quay lại thực hiện.
              </div>
            )}

            <div className="hc-alert hc-alert-error" role="alert">
              Sau khi xác nhận, đơn chuyển sang "Đã trả phòng", khách không thể gọi thêm dịch vụ và phòng chuyển sang trạng thái dọn dẹp. Không thể hoàn tác.
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
