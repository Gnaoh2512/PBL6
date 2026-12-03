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

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setShiftOpen(undefined);
    apiCall("/api/staff/cashier-shifts/me", { silentError: true })
      .then((res) => active && setShiftOpen(Boolean(res?.success && String(res.data?.status || "").toUpperCase() === "OPEN")))
      .catch(() => active && setShiftOpen(false));
    return () => {
      active = false;
    };
  }, [isOpen]);

  const cashToCollect = folio ? (folio.finalBalance ?? folio.balanceDue ?? folio.remainingBalance ?? 0) : 0;
  const ready = Boolean(folio) && !loading && shiftOpen === true;

  return (
    <Modal
      isOpen={isOpen}
      onClose={working ? () => {} : onClose}
      title={title}
      subtitle={subtitle}
      icon="bi-box-arrow-right"
      accent="#dc2626"
      maxWidth="500px"
      footer={
        <>
          <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={onClose} disabled={working}>
            Hủy
          </button>
          <button type="button" className="hc-btn hc-btn-danger hc-btn-sm" onClick={onConfirm} disabled={working || !ready}>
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
                <span>Tổng hóa đơn</span>
                <strong>{formatVND(folio.totalAmount || 0)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                <span>Tiền cọc đã thanh toán</span>
                <strong className="u-text-success">- {formatVND(folio.depositPaid ?? folio.depositApplied ?? 0)}</strong>
              </div>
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
