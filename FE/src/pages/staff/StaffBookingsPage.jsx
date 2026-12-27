import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Modal from "../../components/common/Modal";
import useConfirm from "../../components/common/useConfirm";
import CheckoutModal from "../../components/common/CheckoutModal";
import SelectMenu from "../../components/common/SelectMenu";
import DatePicker from "../../components/common/DatePicker";
import { addDaysISO, todayISO } from "../../utils/dateUtils";
import { apiCall, formatDate, formatVND } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import TableCardHeader from "../../components/common/TableCardHeader";
import SearchInput from "../../components/common/SearchInput";
import Paginated from "../../components/common/TablePagination";

const STATUS_META = {
  PENDING_DEPOSIT: { label: "Chờ đặt cọc", badge: "hc-badge-warning" },
  CONFIRMED: { label: "Đã xác nhận", badge: "hc-badge-success" },
  CHECKED_IN: { label: "Đang lưu trú", badge: "hc-badge-info" },
  CHECKED_OUT: { label: "Đã trả phòng", badge: "hc-badge-muted" },
  CANCELED: { label: "Đã hủy", badge: "hc-badge-error" },
  EXPIRED: { label: "Hết hạn", badge: "hc-badge-muted" },
};

const STATUS_OPTIONS = [{ value: "", label: "Tất cả trạng thái" }, ...Object.entries(STATUS_META).map(([value, meta]) => ({ value, label: meta.label }))];

export default function StaffBookingsPage() {
  const { addToast } = useToast();
  const [confirm, confirmModal] = useConfirm();
  const [bookings, setBookings] = useState([]);
  const [searchParams] = useSearchParams();
  const [keyword, setKeyword] = useState(searchParams.get("keyword") || ""); // deep link from the overview rows
  const [status, setStatus] = useState("PENDING_DEPOSIT"); // default: đặt phòng đang chờ xử lý cọc
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");

  // Cancel-with-refund modal state
  const [refundModal, setRefundModal] = useState(null); // booking object
  const [refundNote, setRefundNote] = useState("");
  const [refundWorking, setRefundWorking] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (keyword.trim()) query.set("keyword", keyword.trim());
      if (status) query.set("status", status);
      const response = await apiCall(`/api/staff/bookings${query.size ? `?${query}` : ""}`, { silentError: true });
      setBookings(response?.success ? response.data || [] : []);
    } catch (error) {
      setBookings([]);
      addToast(error.message || "Không thể tải danh sách đặt phòng.", "error");
    } finally {
      setLoading(false);
    }
  }, [addToast, keyword, status]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const updateBooking = async (booking, action) => {
    if (action === "cancel" && !(await confirm({ title: "Hủy đơn đặt phòng", message: `Bạn có chắc chắn muốn hủy đơn ${booking.bookingCode}? Khách sẽ mất phòng đã đặt và thao tác này không thể hoàn tác.`, confirmLabel: "Hủy đơn" }))) return;
    setWorking(`${booking.bookingCode}-${action}`);
    try {
      let body;
      if (action === "cancel") body = { reason: "Hủy theo thao tác của nhân viên." };
      const response = await apiCall(
        action === "check-in" ? `/api/staff/billing/bookings/${encodeURIComponent(booking.bookingCode)}/check-in` : `/api/staff/bookings/${encodeURIComponent(booking.bookingCode)}/${action}`,
        { method: "POST", body },
      );
      if (response?.success) {
        const messages = {
          "confirm-deposit": "Đã xác nhận tiền cọc.",
          cancel: "Đã hủy đặt phòng.",
          "check-in": "Check-in thành công! Phòng chuyển sang OCCUPIED.",
        };
        addToast(messages[action] || "Cập nhật thành công.", "success");
        await loadBookings();
      }
    } catch (error) {
      addToast(error.message || "Không thể cập nhật đặt phòng.", "error");
    } finally {
      setWorking("");
    }
  };

  // ---- Check-out at the desk (cash) ----
  const [checkoutModal, setCheckoutModal] = useState(null);
  const [checkoutFolio, setCheckoutFolio] = useState(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutWorking, setCheckoutWorking] = useState(false);

  const openCheckout = async (booking) => {
    setCheckoutModal(booking);
    setCheckoutFolio(null);
    setCheckoutLoading(true);
    try {
      const res = await apiCall(`/api/public/bookings/${encodeURIComponent(booking.bookingCode)}/folio`, { silentError: true });
      if (res?.success) setCheckoutFolio(res.data);
      else addToast(res?.message || "Không tải được hóa đơn của đơn đặt phòng.", "error");
    } catch (error) {
      addToast(error.message || "Không tải được hóa đơn của đơn đặt phòng.", "error");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const closeCheckout = () => {
    if (checkoutWorking) return;
    setCheckoutModal(null);
    setCheckoutFolio(null);
  };

  const handleConfirmCheckout = async (options = {}) => {
    if (!checkoutModal) return;
    setCheckoutWorking(true);
    try {
      const response = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(checkoutModal.bookingCode)}/check-out`, {
        method: "POST",
        body: {
          paymentMethod: "CASH",
          earlyCheckoutPolicy: options.earlyCheckoutPolicy || "FULL_STAY",
          cancelOpenServiceRequests: Boolean(options.cancelOpenServiceRequests),
          chargeOverstayNights: Boolean(options.chargeOverstayNights),
        },
      });
      if (response?.success) {
        addToast(response.message || "Check-out thành công.", "success");
        setCheckoutModal(null);
        setCheckoutFolio(null);
        await loadBookings();
      }
    } catch (error) {
      addToast(error.message || "Không thể check-out đơn đặt phòng này.", "error");
    } finally {
      setCheckoutWorking(false);
    }
  };

  // ---- Extend stay (Gia hạn ngày trả phòng) ----
  const [extendModal, setExtendModal] = useState(null);
  const [extendDate, setExtendDate] = useState("");
  const [extendNote, setExtendNote] = useState("");
  const [extendWorking, setExtendWorking] = useState(false);

  const openExtendModal = (booking) => {
    setExtendModal(booking);
    setExtendDate(addDaysISO(booking.checkOutDate || todayISO(), 1));
    setExtendNote("");
  };

  const handleConfirmExtend = async () => {
    if (!extendModal || !extendDate) return;
    setExtendWorking(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(extendModal.bookingCode)}/extend`, {
        method: "POST",
        body: { newCheckOutDate: extendDate, note: extendNote.trim() || null },
      });
      if (res?.success) {
        addToast(res.message || "Gia hạn ngày trả phòng thành công.", "success");
        setExtendModal(null);
        await loadBookings();
      }
    } catch (error) {
      addToast(error.message || "Không thể gia hạn đặt phòng.", "error");
    } finally {
      setExtendWorking(false);
    }
  };

  // ---- Room transfer (Đổi phòng giữa kỳ) ----
  const [transferModal, setTransferModal] = useState(null);
  const [transferRooms, setTransferRooms] = useState([]);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [transferWorking, setTransferWorking] = useState(false);

  const openTransferModal = async (booking) => {
    setTransferModal(booking);
    setTransferTargetId("");
    setTransferReason("");
    setTransferRooms([]);
    setTransferLoading(true);
    try {
      const today = todayISO();
      const checkOut = booking.checkOutDate && booking.checkOutDate > today ? booking.checkOutDate : addDaysISO(today, 1);
      const res = await apiCall("/api/public/rooms/available", {
        method: "POST",
        body: { checkInDate: today, checkOutDate: checkOut },
        silentError: true,
      });
      const list = (res?.success ? res.data || [] : []).filter(
        (r) => String(r.status || "").toUpperCase() === "AVAILABLE" && String(r.roomId) !== String(booking.roomId),
      );
      setTransferRooms(list);
      if (list.length > 0) setTransferTargetId(String(list[0].roomId));
    } catch {
      addToast("Không tải được danh sách phòng trống để đổi.", "error");
    } finally {
      setTransferLoading(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!transferModal || !transferTargetId) return;
    setTransferWorking(true);
    try {
      const res = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(transferModal.bookingCode)}/transfer-room`, {
        method: "POST",
        body: {
          fromRoomId: transferModal.roomId || null,
          targetRoomId: Number(transferTargetId),
          reason: transferReason.trim() || "Khách yêu cầu đổi phòng",
        },
      });
      if (res?.success) {
        addToast(res.message || "Đổi phòng thành công.", "success");
        setTransferModal(null);
        await loadBookings();
      }
    } catch (error) {
      addToast(error.message || "Không thể đổi phòng.", "error");
    } finally {
      setTransferWorking(false);
    }
  };

  // ---- Unmatched SePay Reconciliation (Đối soát chuyển khoản sai mã đơn) ----
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [unmatchedList, setUnmatchedList] = useState([]);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [reconcileInputs, setReconcileInputs] = useState({});
  const [reconcileWorkingId, setReconcileWorkingId] = useState(null);

  const loadUnmatchedPayments = useCallback(async () => {
    setReconcileLoading(true);
    try {
      const res = await apiCall("/api/staff/billing/unmatched-payments", { silentError: true });
      setUnmatchedList(res?.success ? res.data || [] : []);
    } catch {
      setUnmatchedList([]);
    } finally {
      setReconcileLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUnmatchedPayments();
  }, [loadUnmatchedPayments]);

  const openUnmatchedCount = unmatchedList.filter((item) => item.status === "OPEN").length;

  const handleReconcile = async (entry) => {
    const targetCode = (reconcileInputs[entry.auditLogId] || "").trim().toUpperCase();
    if (!targetCode) {
      addToast("Vui lòng nhập mã đơn đặt phòng cần gán.", "warning");
      return;
    }
    setReconcileWorkingId(entry.auditLogId);
    try {
      const res = await apiCall(`/api/staff/billing/unmatched-payments/${entry.auditLogId}/reconcile`, {
        method: "POST",
        body: { bookingCode: targetCode },
      });
      if (res?.success) {
        addToast(res.message || `Đã gán giao dịch vào đơn ${targetCode}.`, "success");
        await Promise.all([loadUnmatchedPayments(), loadBookings()]);
      }
    } catch (error) {
      addToast(error.message || "Không thể đối soát giao dịch này.", "error");
    } finally {
      setReconcileWorkingId(null);
    }
  };

  const handleCancelWithRefund = async () => {
    if (!refundModal) return;
    setRefundWorking(true);
    try {
      const response = await apiCall(`/api/staff/billing/bookings/${encodeURIComponent(refundModal.bookingCode)}/cancel-with-refund`, {
        method: "POST",
        body: { reason: refundNote || "Hủy và hoàn tiền cọc." },
      });
      if (response?.success) {
        addToast("Đã hủy đặt phòng và tính hoàn cọc theo chính sách.", "success");
        setRefundModal(null);
        setRefundNote("");
        await loadBookings();
      }
    } catch (error) {
      addToast(error.message || "Không thể hủy và hoàn tiền.", "error");
    } finally {
      setRefundWorking(false);
    }
  };

  return (
    <div className="ops-page">
      <div
        className="hc-page-title"
        style={{
          display: "flex",
          justify: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "16px",
          textAlign: "left",
        }}
      >
        <div>
          <h2>Đặt phòng</h2>
          <p>Tìm kiếm, xác nhận cọc, check-in và xử lý các đặt phòng theo trạng thái.</p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="hc-btn hc-btn-outline"
            onClick={() => {
              setReconcileOpen(true);
              loadUnmatchedPayments();
            }}
          >
            <i className="bi bi-arrow-left-right"></i> Đối soát SePay
            {openUnmatchedCount > 0 && (
              <span className="hc-badge hc-badge-warning" style={{ marginLeft: "6px" }}>
                {openUnmatchedCount}
              </span>
            )}
          </button>
          <Link className="hc-btn hc-btn-primary" to="/staff/walkin">
            <i className="bi bi-plus-lg"></i> Khách vãng lai
          </Link>
        </div>
      </div>

      <div className="hc-card">
        <TableCardHeader onRefresh={loadBookings} loading={loading}>
          <SearchInput
            type="search"
            wrapClassName="tc-grow"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="Tên khách, số điện thoại, mã đặt phòng"
            aria-label="Tìm khách hoặc mã đặt phòng"
          />
          <div>
            <SelectMenu value={status} onChange={setStatus} options={STATUS_OPTIONS} ariaLabel="Lọc trạng thái" icon="bi-funnel" />
          </div>
        </TableCardHeader>

        {loading ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : bookings.length === 0 ? (
          <div className="hc-empty-state">
            <i className="bi bi-calendar-x"></i>
            <p>Không tìm thấy đặt phòng phù hợp.</p>
          </div>
        ) : (
          <Paginated items={bookings}>
            {(pageRows, pager) => (
              <>
                <div className="hc-card-body flush u-scroll-x">
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Mã đặt phòng</th>
                        <th>Khách</th>
                        <th>Phòng</th>
                        <th>Lưu trú</th>
                        <th>Thanh toán</th>
                        <th>Trạng thái</th>
                        <th className="col-actions">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((booking) => {
                        const meta = STATUS_META[booking.status] || { label: booking.status, badge: "hc-badge-muted" };
                        return (
                          <tr key={booking.bookingCode}>
                            <td>
                              <strong>{booking.bookingCode}</strong>
                              {booking.source && <div className="u-hint">{booking.source}</div>}
                            </td>
                            <td>
                              {booking.customerName}
                              <div className="u-hint">{booking.customerPhone}</div>
                            </td>
                            <td>
                              {booking.roomType?.typeName || booking.roomNumber || "—"}
                              {booking.roomNumber ? ` · ${booking.roomNumber}` : ""}
                            </td>
                            <td className="u-nowrap">
                              {formatDate(booking.checkInDate)} – {formatDate(booking.checkOutDate)}
                            </td>
                            <td>
                              {formatVND(booking.totalAmount || booking.totalRoomCharge)}
                              {booking.depositPaid > 0 && <div className="u-hint">Cọc: {formatVND(booking.depositPaid)}</div>}
                            </td>
                            <td>
                              <span className={`hc-badge ${meta.badge}`}>{meta.label}</span>
                            </td>
                            <td className="col-actions">
                              <div className="row-actions">
                                {/* Xác nhận cọc (PENDING_DEPOSIT) */}
                                {booking.status === "PENDING_DEPOSIT" && (
                                  <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" disabled={!!working} onClick={() => updateBooking(booking, "confirm-deposit")}>
                                    {working === `${booking.bookingCode}-confirm-deposit` ? "Đang xử lý…" : "Xác nhận cọc"}
                                  </button>
                                )}

                                {/* Check-in (chỉ khi CONFIRMED) */}
                                {booking.status === "CONFIRMED" && (
                                  <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" disabled={!!working} onClick={() => updateBooking(booking, "check-in")}>
                                    {working === `${booking.bookingCode}-check-in` ? "Đang xử lý…" : "Check-in"}
                                  </button>
                                )}

                                {/* Check-out tại quầy (CHECKED_IN) */}
                                {booking.status === "CHECKED_IN" && (
                                  <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" disabled={!!working} onClick={() => openCheckout(booking)}>
                                    <i className="bi bi-box-arrow-right"></i> Trả phòng
                                  </button>
                                )}

                                {/* Gia hạn ngày trả phòng (CONFIRMED / CHECKED_IN) */}
                                {["CONFIRMED", "CHECKED_IN"].includes(booking.status) && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" disabled={!!working} onClick={() => openExtendModal(booking)}>
                                    <i className="bi bi-calendar-plus"></i> Gia hạn
                                  </button>
                                )}

                                {/* Đổi phòng giữa kỳ (CHECKED_IN) */}
                                {booking.status === "CHECKED_IN" && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" disabled={!!working} onClick={() => openTransferModal(booking)}>
                                    <i className="bi bi-arrow-left-right"></i> Đổi phòng
                                  </button>
                                )}

                                {/* Hủy có hoàn cọc (CONFIRMED) */}
                                {booking.status === "CONFIRMED" && (
                                  <button
                                    type="button"
                                    className="hc-btn hc-btn-outline hc-btn-sm"
                                    disabled={!!working}
                                    onClick={() => {
                                      setRefundModal(booking);
                                      setRefundNote("");
                                    }}
                                  >
                                    Hủy & hoàn cọc
                                  </button>
                                )}

                                {/* Hủy đơn giản */}
                                {!["CANCELED", "CHECKED_OUT", "EXPIRED", "CHECKED_IN"].includes(booking.status) && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" disabled={!!working} onClick={() => updateBooking(booking, "cancel")}>
                                    {working === `${booking.bookingCode}-cancel` ? "Đang hủy…" : "Hủy đơn"}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {pager}
              </>
            )}
          </Paginated>
        )}
      </div>

      {/* Modal Hủy & Hoàn cọc */}
      <Modal
        isOpen={!!refundModal}
        onClose={() => setRefundModal(null)}
        title="Hủy đặt phòng & Hoàn cọc"
        subtitle={refundModal ? `Đơn đặt phòng #${refundModal.bookingCode}` : undefined}
        icon="bi-exclamation-triangle"
        accent="var(--hc-warning)"
        maxWidth="500px"
        footer={
          <>
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setRefundModal(null)}>
              Quay lại
            </button>
            <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" disabled={refundWorking} onClick={handleCancelWithRefund}>
              {refundWorking ? "Đang xử lý…" : "Xác nhận hủy & hoàn cọc"}
            </button>
          </>
        }
      >
        {refundModal && (
          <div>
            <p style={{ marginTop: 0 }}>
              Bạn đang hủy đặt phòng <strong>{refundModal.bookingCode}</strong> của khách <strong>{refundModal.customerName}</strong>.
            </p>
            <div
              style={{
                padding: "12px",
                borderRadius: "var(--hc-radius-md)",
                backgroundColor: "var(--hc-warning-bg, #fffbe6)",
                color: "var(--hc-warning, #d97706)",
                fontSize: "13px",
                marginBottom: "16px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <i className="bi bi-info-circle"></i>
              <span>Hệ thống sẽ tự động tính số tiền hoàn cọc theo chính sách hủy phòng.</span>
            </div>
            <div className="hc-form-group" style={{ marginBottom: 0 }}>
              <label className="hc-label">Ghi chú lý do hủy</label>
              <textarea className="hc-textarea" value={refundNote} onChange={(e) => setRefundNote(e.target.value)} placeholder="Nhập lý do hủy (tùy chọn)" rows={3} />
            </div>
          </div>
        )}
      </Modal>
      {/* Modal Check-out tại quầy */}
      <CheckoutModal
        isOpen={!!checkoutModal}
        onClose={closeCheckout}
        onConfirm={handleConfirmCheckout}
        subtitle={checkoutModal ? `Đơn ${checkoutModal.bookingCode}${checkoutModal.roomNumber ? ` · Phòng ${checkoutModal.roomNumber}` : ""}` : undefined}
        guestName={checkoutModal?.customerName}
        loading={checkoutLoading}
        working={checkoutWorking}
        folio={checkoutFolio}
      />

      {/* Modal Gia hạn ngày trả phòng */}
      <Modal
        isOpen={!!extendModal}
        onClose={() => !extendWorking && setExtendModal(null)}
        title="Gia hạn ngày trả phòng"
        subtitle={extendModal ? `Đơn ${extendModal.bookingCode} · Phòng ${extendModal.roomNumber || "—"}` : undefined}
        icon="bi-calendar-plus"
        maxWidth="480px"
        footer={
          <>
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setExtendModal(null)} disabled={extendWorking}>
              Hủy
            </button>
            <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={handleConfirmExtend} disabled={extendWorking || !extendDate}>
              {extendWorking ? "Đang gia hạn…" : "Xác nhận gia hạn"}
            </button>
          </>
        }
      >
        {extendModal && (
          <div className="u-col-16">
            <p style={{ margin: 0 }}>
              Ngày trả phòng hiện tại: <strong>{formatDate(extendModal.checkOutDate)}</strong>. Hệ thống sẽ kiểm tra phòng không trùng lịch khách kế tiếp trước khi gia hạn.
            </p>
            <div className="hc-form-group" style={{ marginBottom: 0 }}>
              <label className="hc-label">Ngày trả phòng mới</label>
              <DatePicker
                ariaLabel="Ngày trả phòng mới"
                min={addDaysISO(extendModal.checkOutDate || todayISO(), 1)}
                value={extendDate}
                onChange={setExtendDate}
              />
            </div>
            <div className="hc-form-group" style={{ marginBottom: 0 }}>
              <label className="hc-label">Ghi chú gia hạn</label>
              <input
                type="text"
                className="hc-input"
                value={extendNote}
                onChange={(e) => setExtendNote(e.target.value)}
                placeholder="VD: Khách gia hạn thêm 2 đêm công tác"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Đổi phòng giữa kỳ */}
      <Modal
        isOpen={!!transferModal}
        onClose={() => !transferWorking && setTransferModal(null)}
        title="Đổi phòng cho khách đang lưu trú"
        subtitle={transferModal ? `Đơn ${transferModal.bookingCode} · Đang ở Phòng ${transferModal.roomNumber || "—"}` : undefined}
        icon="bi-arrow-left-right"
        maxWidth="500px"
        footer={
          <>
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setTransferModal(null)} disabled={transferWorking}>
              Hủy
            </button>
            <button
              type="button"
              className="hc-btn hc-btn-primary hc-btn-sm"
              onClick={handleConfirmTransfer}
              disabled={transferWorking || transferLoading || !transferTargetId}
            >
              {transferWorking ? "Đang chuyển phòng…" : "Xác nhận đổi phòng"}
            </button>
          </>
        }
      >
        {transferModal && (
          <div className="u-col-16">
            <p style={{ margin: 0 }}>
              Phòng cũ sẽ tự động chuyển sang <strong>CLEANING</strong> (tạo phiếu dọn buồng), hóa đơn tự cộng dồn tiền phòng theo từng chặng giá phòng cũ & mới.
            </p>
            {transferLoading ? (
              <div className="hc-loading-spinner" style={{ padding: "16px 0" }}>
                <div className="hc-spinner"></div>
              </div>
            ) : transferRooms.length === 0 ? (
              <div className="hc-alert hc-alert-warning" role="alert">
                Hiện không có phòng trống sẵn sàng (AVAILABLE) nào khác cho phần thời gian lưu trú còn lại.
              </div>
            ) : (
              <div className="hc-form-group" style={{ marginBottom: 0 }}>
                <label className="hc-label">Chọn phòng đích</label>
                <SelectMenu
                  ariaLabel="Chọn phòng đích"
                  value={transferTargetId}
                  onChange={setTransferTargetId}
                  options={transferRooms.map((r) => ({
                    value: String(r.roomId),
                    label: `Phòng ${r.roomNumber} — ${r.roomType?.typeName || "Phòng nghỉ"} (${formatVND(r.pricePerNight ?? r.roomType?.basePrice ?? 0)}/đêm)`,
                  }))}
                />
              </div>
            )}
            <div className="hc-form-group" style={{ marginBottom: 0 }}>
              <label className="hc-label">Lý do đổi phòng</label>
              <input
                type="text"
                className="hc-input"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="VD: Nâng hạng phòng / Sự cố thiết bị phòng cũ"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Đối soát chuyển khoản SePay sai mã đơn */}
      <Modal
        isOpen={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="Đối soát chuyển khoản SePay sai mã đơn"
        subtitle="Danh sách các giao dịch tiền vào không tự khớp mã booking — lễ tân gán thủ công theo biên lai khách hàng"
        icon="bi-bank"
        maxWidth="720px"
        footer={
          <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setReconcileOpen(false)}>
            Đóng
          </button>
        }
      >
        {reconcileLoading ? (
          <div className="hc-loading-spinner" style={{ padding: "24px 0" }}>
            <div className="hc-spinner"></div>
          </div>
        ) : unmatchedList.length === 0 ? (
          <div className="hc-empty-state" style={{ padding: "24px 0" }}>
            <i className="bi bi-check-circle"></i>
            <p>Không có giao dịch SePay sai nội dung nào cần đối soát.</p>
          </div>
        ) : (
          <div className="u-col-12">
            {unmatchedList.map((entry) => (
              <div
                key={entry.auditLogId}
                style={{
                  border: "1px solid var(--hc-border-light, #e2e8f0)",
                  borderRadius: "var(--hc-radius-sm)",
                  padding: "12px 14px",
                  background: entry.status === "OPEN" ? "#fffbeb" : "#f8fafc",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <div>
                    <strong>{formatVND(entry.amount)}</strong> · Mã GD: <code>{entry.referenceCode}</code>
                  </div>
                  <span className={`hc-badge ${entry.status === "OPEN" ? "hc-badge-warning" : "hc-badge-success"}`}>
                    {entry.status === "OPEN" ? "Chờ đối soát" : `Đã gán: ${entry.reconciledBookingCode || "OK"}`}
                  </span>
                </div>
                <div className="u-hint" style={{ marginTop: "4px" }}>
                  Nội dung CK: {entry.content}
                </div>
                {entry.status === "OPEN" && (
                  <div style={{ display: "flex", gap: "8px", marginTop: "10px", alignItems: "center" }}>
                    <input
                      type="text"
                      className="hc-input"
                      style={{ flex: 1 }}
                      placeholder="Nhập mã đơn cần gán (VD: BK-20261225-XXXX)"
                      value={reconcileInputs[entry.auditLogId] || ""}
                      onChange={(e) => setReconcileInputs((prev) => ({ ...prev, [entry.auditLogId]: e.target.value.toUpperCase() }))}
                    />
                    <button
                      type="button"
                      className="hc-btn hc-btn-primary hc-btn-sm"
                      disabled={reconcileWorkingId === entry.auditLogId}
                      onClick={() => handleReconcile(entry)}
                    >
                      {reconcileWorkingId === entry.auditLogId ? "Đang gán…" : "Gán vào đơn"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {confirmModal}
    </div>
  );
}
