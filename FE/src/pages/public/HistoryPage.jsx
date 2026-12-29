import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";
import Modal from "../../components/common/Modal";
import { apiCall, formatVND, formatDate, formatDateTime, getAuthUser } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import SelectMenu from "../../components/common/SelectMenu";
import Paginated from "../../components/common/TablePagination";
import ServiceHistoryList from "../../components/common/ServiceHistoryList";
import { bookingStatusLabel } from "../../utils/labels";
import "../../styles/GuestPages.css";

const BOOKING_STATUS_LABEL = {
  PENDING: "Chờ xác nhận",
  PENDING_DEPOSIT: "Chờ cọc",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đang lưu trú",
  CHECKED_OUT: "Đã trả phòng",
  CANCELLED: "Đã hủy",
  CANCELED: "Đã hủy",
};

const getBookingStatus = (b) => b?.status || b?.bookingStatus || "PENDING";

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "PENDING_DEPOSIT", label: "Chờ cọc" },
  { value: "PENDING", label: "Chờ xác nhận" },
  { value: "CONFIRMED", label: "Đã xác nhận" },
  { value: "CHECKED_IN", label: "Đang lưu trú" },
  { value: "CHECKED_OUT", label: "Đã trả phòng" },
  { value: "CANCELED", label: "Đã hủy" },
];

function PageShell({ portal, children }) {
  return portal ? (
    <div className="ops-page guest-page">{children}</div>
  ) : (
    <main className="hc-page">
      <div className="hc-container guest-page">{children}</div>
    </main>
  );
}

const statusLabel = (status) => BOOKING_STATUS_LABEL[status || "PENDING"] || bookingStatusLabel(status);

export default function HistoryPage({ portal = false }) {
  const { addToast } = useToast();
  const navigate = useNavigate();
  const authUser = getAuthUser();

  const [activeTab, setActiveTab] = useState(authUser ? "MEMBER" : "PHONE");
  const [phoneInput, setPhoneInput] = useState(authUser?.phone || "");
  const [bookings, setBookings] = useState([]);
  const [paidInvoiceTotals, setPaidInvoiceTotals] = useState({});
  const [loading, setLoading] = useState(false);

  // Filters (applied to the loaded list)
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Folio Detail Modal
  const [selectedBookingCode, setSelectedBookingCode] = useState("");
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [bookingDetail, setBookingDetail] = useState(null);
  const [billingFolio, setBillingFolio] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [checkingDeposit, setCheckingDeposit] = useState(false);
  const [simulatingDeposit, setSimulatingDeposit] = useState(false);

  useEffect(() => {
    if (authUser && activeTab === "MEMBER") {
      loadMemberHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const loadPaidInvoiceTotals = async (bookingList) => {
    const paidBookings = (bookingList || []).filter((booking) => getBookingStatus(booking) === "CHECKED_OUT" && booking.bookingCode);
    if (paidBookings.length === 0) {
      setPaidInvoiceTotals({});
      return;
    }

    const results = await Promise.allSettled(paidBookings.map((booking) => apiCall(`/api/public/bookings/${encodeURIComponent(booking.bookingCode)}/folio`, { silentError: true })));
    const totals = {};
    results.forEach((result, index) => {
      if (result.status === "fulfilled" && result.value?.success && result.value.data?.totalAmount != null) {
        totals[paidBookings[index].bookingCode] = result.value.data.totalAmount;
      }
    });
    setPaidInvoiceTotals(totals);
  };

  const loadPhoneHistory = async () => {
    if (!phoneInput.trim()) {
      addToast("Vui lòng nhập số điện thoại để tra cứu!", "warning");
      return;
    }

    setLoading(true);
    try {
      const res = await apiCall(`/api/public/history/lookup?phone=${encodeURIComponent(phoneInput.trim())}`);
      if (res && res.success) {
        setBookings(res.data || []);
        loadPaidInvoiceTotals(res.data || []);
        if (res.data.length === 0) {
          addToast("Không tìm thấy đơn đặt phòng nào với số điện thoại này", "info");
        }
      } else {
        setBookings([]);
      }
    } catch (err) {
      setBookings([]);
      addToast(err.message || "Lỗi tra cứu đơn đặt phòng", "error");
    } finally {
      setLoading(false);
    }
  };

  const loadMemberHistory = async () => {
    setLoading(true);
    try {
      const res = await apiCall("/api/customer/bookings/history");
      if (res && res.success) {
        setBookings(res.data || []);
        loadPaidInvoiceTotals(res.data || []);
      } else {
        setBookings([]);
      }
    } catch {
      setBookings([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = () => {
    if (activeTab === "MEMBER") loadMemberHistory();
    else loadPhoneHistory();
  };

  const checkPendingDepositStatus = async (code, silent = false) => {
    if (!code) return;
    if (!silent) setCheckingDeposit(true);
    try {
      const res = await apiCall(`/api/public/bookings/${encodeURIComponent(code)}/payment-status`, { silentError: true });
      const data = res?.data;
      if (!data) return;
      if (data.isPaid || data.paid) {
        addToast("Đã nhận tiền cọc thành công! Đơn đặt phòng đã được xác nhận.", "success");
        openDetailModal(code);
        handleRefresh();
      } else if (data.bookingStatus === "EXPIRED") {
        addToast("Đơn đặt phòng đã quá hạn thanh toán cọc.", "warning");
        openDetailModal(code);
        handleRefresh();
      } else if (!silent) {
        addToast("Hệ thống chưa ghi nhận tiền cọc. Vui lòng quét mã QR và thử lại sau ít giây.", "info");
      }
    } catch {
      if (!silent) addToast("Không thể kiểm tra trạng thái cọc lúc này.", "error");
    } finally {
      if (!silent) setCheckingDeposit(false);
    }
  };

  useEffect(() => {
    if (!detailModalOpen || !selectedBookingCode || !bookingDetail) return undefined;
    if (getBookingStatus(bookingDetail) !== "PENDING_DEPOSIT") return undefined;

    const timer = setInterval(() => {
      checkPendingDepositStatus(selectedBookingCode, true);
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailModalOpen, selectedBookingCode, bookingDetail]);

  const simulatePendingDeposit = async (code) => {
    if (!code) return;
    setSimulatingDeposit(true);
    try {
      const res = await apiCall(`/api/public/bookings/${encodeURIComponent(code)}/simulate-deposit`, { method: "POST" });
      if (res && res.success) {
        addToast("Giả lập thanh toán tiền cọc thành công! Đơn đặt phòng đã được xác nhận.", "success");
        await openDetailModal(code);
        handleRefresh();
      } else {
        addToast(res?.message || "Không thể giả lập thanh toán lúc này.", "error");
      }
    } catch (err) {
      addToast(err.message || "Chức năng giả lập thanh toán chỉ khả dụng ở môi trường Demo/Local.", "warning");
    } finally {
      setSimulatingDeposit(false);
    }
  };

  const copyTransferContent = (text) => {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => addToast("Đã sao chép nội dung chuyển khoản!", "success"),
        () => addToast("Không thể sao chép tự động, vui lòng sao chép thủ công.", "warning")
      );
    }
  };

  const openDetailModal = async (code) => {
    setSelectedBookingCode(code);
    setDetailModalOpen(true);
    setLoadingDetail(true);
    setBookingDetail(null);
    setBillingFolio(null);

    try {
      const endpoint =
        activeTab === "MEMBER" ? `/api/customer/bookings/history/${encodeURIComponent(code)}` : `/api/public/history/lookup/${encodeURIComponent(code)}?phone=${encodeURIComponent(phoneInput.trim())}`;

      // History provides guest/service details. The folio endpoint provides
      // the calculated discount and payable total.
      const [detailResult, folioResult] = await Promise.allSettled([apiCall(endpoint), apiCall(`/api/public/bookings/${encodeURIComponent(code)}/folio`, { silentError: true })]);

      if (detailResult.status === "fulfilled" && detailResult.value?.success) {
        setBookingDetail(detailResult.value.data);
      } else {
        setBookingDetail(null);
      }
      if (folioResult.status === "fulfilled" && folioResult.value?.success) {
        setBillingFolio(folioResult.value.data);
      }
    } catch (err) {
      setBookingDetail(null);
      setBillingFolio(null);
      addToast(err.message || "Không thể tải chi tiết đơn", "error");
    } finally {
      setLoadingDetail(false);
    }
  };

  const BOOKING_RANK = { CHECKED_IN: 0, CONFIRMED: 1, PENDING: 2, PENDING_DEPOSIT: 2, CHECKED_OUT: 3, CANCELED: 4 };
  const sortedBookings = [...bookings].sort(
    (a, b) =>
      (BOOKING_RANK[getBookingStatus(a)] ?? 9) - (BOOKING_RANK[getBookingStatus(b)] ?? 9) ||
      (Date.parse(b.createdAt || b.checkInDate || "") || 0) - (Date.parse(a.createdAt || a.checkInDate || "") || 0),
  ); // đơn đang lưu trú / sắp tới lên đầu
  const filteredBookings = sortedBookings.filter((b) => {
    const currentStatus = getBookingStatus(b);
    const matchStatus = statusFilter === "ALL" || currentStatus === statusFilter;
    const query = searchQuery.trim().toLowerCase();
    const matchSearch = !query || `${b.bookingCode || ""} ${b.roomNumber || ""} ${b.roomTypeName || ""} ${b.customerName || b.fullName || ""}`.toLowerCase().includes(query);
    return matchStatus && matchSearch;
  });

  const hasFilter = statusFilter !== "ALL" || searchQuery.trim() !== "";

  const navigateServices = (code) => {
    const target = portal ? `/guest/services?bookingCode=${encodeURIComponent(code)}` : `/services?bookingCode=${encodeURIComponent(code)}`;
    navigate(target);
  };

  return (
    <>
      {!portal && <Navbar />}

      <PageShell portal={portal}>
        {/* Header */}
        <div className="hc-page-title">
          <div>
            <h2>Lịch Sử Đặt Phòng</h2>
            <p>Kiểm tra trạng thái phòng nghỉ, theo dõi lịch trình nhận/trả phòng và xem hóa đơn chi tiết.</p>
          </div>

          <div className="guest-title-actions">
            <Link to="/booking" className="hc-btn hc-btn-primary">
              <i className="bi bi-calendar-plus"></i> Đặt thêm phòng
            </Link>
            {!portal && (
              <button type="button" className="hc-btn hc-btn-outline" onClick={handleRefresh} disabled={loading || (activeTab === "PHONE" && !phoneInput.trim())}>
                <i className="bi bi-arrow-clockwise"></i> Làm mới
              </button>
            )}
          </div>
        </div>

        {/* Lookup source (when outside portal or switching mode) */}
        {(!portal || activeTab === "PHONE") && (
          <div className="hc-card guest-card">
            <div className="hc-card-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {authUser && (
                <div className="hc-tab-group" style={{ marginBottom: 0 }}>
                  <button type="button" className={`hc-tab-btn ${activeTab === "MEMBER" ? "active" : ""}`} onClick={() => setActiveTab("MEMBER")}>
                    <i className="bi bi-person-check"></i> Đơn của tôi ({authUser.username})
                  </button>
                  <button type="button" className={`hc-tab-btn ${activeTab === "PHONE" ? "active" : ""}`} onClick={() => setActiveTab("PHONE")}>
                    <i className="bi bi-telephone"></i> Tra cứu theo số điện thoại
                  </button>
                </div>
              )}

              {activeTab === "PHONE" && (
                <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "nowrap" }}>
                  <div className="guest-search" style={{ flex: 1, width: "auto" }}>
                    <i className="bi bi-telephone"></i>
                    <input
                      type="tel"
                      className="hc-input"
                      placeholder="Nhập số điện thoại đã dùng khi đặt phòng..."
                      aria-label="Số điện thoại tra cứu"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") loadPhoneHistory();
                      }}
                    />
                  </div>
                  <button type="button" className="hc-btn hc-btn-primary u-nowrap" onClick={loadPhoneHistory} disabled={loading}>
                    <i className="bi bi-search"></i> {loading ? "Đang tra cứu..." : "Tìm đơn"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bookings Card */}
        <div className="hc-card guest-card">
          <div className="hc-card-header" style={{ paddingLeft: "20px", paddingRight: "20px" }}>
            <div className="guest-toolbar">
              <div className="guest-toolbar-title">
                <i className="bi bi-list-check text-primary"></i> Danh sách đơn đặt phòng
              </div>

              <div className="guest-toolbar-controls">
                <div className="guest-search">
                  <i className="bi bi-search"></i>
                  <input
                    type="text"
                    className="hc-input"
                    placeholder="Lọc theo mã đơn, số phòng, hạng phòng..."
                    aria-label="Lọc danh sách đơn"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="guest-select-wrap">
                  <SelectMenu ariaLabel="Lọc trạng thái đơn" icon="bi-funnel" value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} />
                </div>
              </div>
            </div>
          </div>

          <div className="hc-card-body flush u-scroll-x">
            {loading ? (
              <div className="hc-loading-spinner">
                <div className="hc-spinner"></div>
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="hc-empty-state">
                <i className="bi bi-inbox"></i>
                <p>
                  {hasFilter
                    ? "Không tìm thấy đơn đặt phòng nào khớp với bộ lọc."
                    : activeTab === "PHONE"
                      ? 'Nhập số điện thoại và bấm "Tìm đơn" để xem các đơn đặt phòng.'
                      : "Bạn chưa có đơn đặt phòng nào. Hãy khám phá và đặt phòng nghỉ dưỡng tại Azure Bay ngay hôm nay!"}
                </p>
                {!hasFilter && (
                  <Link to="/booking" className="hc-btn hc-btn-primary" style={{ marginTop: "14px" }}>
                    <i className="bi bi-search"></i> Tìm phòng nghỉ
                  </Link>
                )}
              </div>
            ) : (
              <Paginated items={filteredBookings}>
                {(pageRows, pager) => (
                  <>
                    <table className="hc-table hc-table-blue u-w-full">
                      <thead>
                        <tr>
                          <th style={{ textAlign: "left", paddingLeft: "20px" }}>Mã đơn</th>
                          <th className="u-text-left">Phòng nghỉ</th>
                          <th className="u-text-left">Thời gian lưu trú</th>
                          <th className="u-text-left">Tổng chi phí</th>
                          <th className="u-text-left">Trạng thái</th>
                          <th className="col-actions">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageRows.map((b) => {
                          const status = getBookingStatus(b);

                          return (
                            <tr
                              key={b.bookingCode || b.bookingId}
                              className="guest-booking-row"
                              onClick={() => openDetailModal(b.bookingCode)}
                              title="Nhấn để xem chi tiết lượt đặt phòng"
                            >
                              <td style={{ paddingLeft: "20px" }}>
                                <strong style={{ color: "var(--hc-primary)", fontSize: "14px" }}>{b.bookingCode}</strong>
                              </td>
                              <td>
                                <strong>{b.roomNumber ? `Phòng ${b.roomNumber}` : "Đang bố trí"}</strong>
                                <div className="guest-cell-sub">{b.roomTypeName || "Hạng tiêu chuẩn"}</div>
                              </td>
                              <td>
                                <div>
                                  {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)}
                                </div>
                                <div className="guest-cell-sub">
                                  {b.nights ? `${b.nights} đêm` : ""} {b.guestCount ? `· ${b.guestCount} khách` : ""}
                                </div>
                              </td>
                              <td>
                                <strong style={{ fontSize: "14px" }}>{formatVND(paidInvoiceTotals[b.bookingCode] ?? b.totalAmount)}</strong>
                                {status === "CHECKED_OUT" && <div className="guest-cell-sub">Tổng hóa đơn đã thanh toán</div>}
                                {Number(b.depositPaid ?? b.depositAmount ?? b.depositApplied ?? 0) > 0 && (
                                  <div className="guest-cell-sub u-text-success">
                                    Đã cọc: {formatVND(b.depositPaid ?? b.depositAmount ?? b.depositApplied ?? 0)}
                                  </div>
                                )}
                              </td>
                              <td>
                                <span className={`hc-badge hc-badge-booking-${status}`}>{statusLabel(status)}</span>
                              </td>
                              <td className="col-actions" style={{ paddingRight: "20px" }} onClick={(e) => e.stopPropagation()}>
                                <div className="row-actions">
                                  {status === "PENDING_DEPOSIT" ? (
                                    <button
                                      type="button"
                                      className="hc-btn hc-btn-primary hc-btn-sm"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openDetailModal(b.bookingCode);
                                      }}
                                      title="Mở lại mã QR để hoàn tất thanh toán cọc"
                                    >
                                      <i className="bi bi-qr-code-scan"></i> Thanh toán cọc
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="hc-btn hc-btn-outline hc-btn-sm"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openDetailModal(b.bookingCode);
                                      }}
                                      title="Xem chi tiết lượt đặt phòng"
                                    >
                                      <i className="bi bi-eye"></i> Chi tiết
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {pager}
                  </>
                )}
              </Paginated>
            )}
          </div>
        </div>
      </PageShell>

      {/* Detail Modal */}
      <Modal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={`Chi Tiết Đơn Đặt Phòng #${selectedBookingCode}`}
        subtitle={bookingDetail ? `${bookingDetail.roomNumber ? `Phòng ${bookingDetail.roomNumber}` : "Đang xếp phòng"} · ${formatDate(bookingDetail.checkInDate)} → ${formatDate(bookingDetail.checkOutDate)}` : "Thông tin lưu trú, dịch vụ & hóa đơn"}
        icon="bi-receipt"
        maxWidth="660px"
        headerExtra={bookingDetail ? <span className={`hc-badge hc-badge-booking-${getBookingStatus(bookingDetail)}`}>{statusLabel(getBookingStatus(bookingDetail))}</span> : null}
        footer={
          <div className="u-actions-end">
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setDetailModalOpen(false)}>
              Đóng
            </button>
            {bookingDetail && getBookingStatus(bookingDetail) === "CHECKED_IN" && (
              <button
                type="button"
                className="hc-btn hc-btn-primary hc-btn-sm"
                onClick={() => {
                  setDetailModalOpen(false);
                  navigateServices(selectedBookingCode);
                }}
              >
                <i className="bi bi-receipt"></i> Mở hóa đơn & dịch vụ
              </button>
            )}
          </div>
        }
      >
        {loadingDetail ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : !bookingDetail ? (
          <div className="hc-empty-state">
            <i className="bi bi-receipt-cutoff"></i>
            <p>Không thể tải chi tiết đơn này.</p>
          </div>
        ) : (
          <div style={{ fontSize: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}>
              <span className="u-hint-muted">Tạo lúc: {formatDateTime(bookingDetail.createdAt)}</span>
            </div>

            <div style={{ background: "var(--hc-bg)", padding: "16px", borderRadius: "var(--hc-radius-md)", marginBottom: "16px", border: "1px solid var(--hc-border)" }}>
              <div className="u-grid-auto">
                <div>
                  <span className="u-hint">Khách hàng</span>
                  <div className="u-fw-600">{bookingDetail.customerName || bookingDetail.fullName}</div>
                </div>
                <div>
                  <span className="u-hint">Số điện thoại</span>
                  <div className="u-fw-600">{bookingDetail.customerPhone || bookingDetail.phone || "—"}</div>
                </div>
                <div>
                  <span className="u-hint">Phòng nghỉ</span>
                  <div className="u-fw-600">
                    {bookingDetail.roomNumber ? `Phòng ${bookingDetail.roomNumber}` : "Đang xếp phòng"} ({bookingDetail.roomTypeName || "Tiêu chuẩn"})
                  </div>
                </div>
                <div>
                  <span className="u-hint">Thời gian lưu trú</span>
                  <div className="u-fw-600">
                    {formatDate(bookingDetail.checkInDate)} → {formatDate(bookingDetail.checkOutDate)}
                  </div>
                </div>
              </div>
            </div>

            {/* Chi tiết dịch vụ đã sử dụng trong kỳ */}
            <div style={{ borderTop: "1px solid var(--hc-border-light)", paddingTop: "14px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "6px" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--hc-primary-dark)" }}>
                  <i className="bi bi-stars u-mr-6"></i>
                  Dịch vụ đã đăng ký & sử dụng
                </span>
              </div>

              {bookingDetail.servicesUsed && bookingDetail.servicesUsed.length > 0 ? (
                <ServiceHistoryList items={bookingDetail.servicesUsed} />
              ) : (
                <div style={{ background: "var(--hc-bg)", padding: "16px", borderRadius: "var(--hc-radius-md)", textAlign: "center", border: "1px dashed var(--hc-border)" }}>
                  <p style={{ color: "var(--hc-text-secondary)", margin: 0, fontSize: "13px" }}>Chưa có dịch vụ nào được đăng ký trong lần đặt phòng này.</p>
                  {getBookingStatus(bookingDetail) === "CHECKED_IN" && (
                    <button
                      type="button"
                      className="hc-btn hc-btn-outline hc-btn-sm"
                      style={{ marginTop: "10px" }}
                      onClick={() => {
                        setDetailModalOpen(false);
                        navigateServices(selectedBookingCode);
                      }}
                    >
                      <i className="bi bi-plus-circle"></i> Gọi dịch vụ lên phòng ngay
                    </button>
                  )}
                </div>
              )}
            </div>

            {getBookingStatus(bookingDetail) === "PENDING_DEPOSIT" && bookingDetail.qrCode && (
              <div
                style={{
                  border: "1px solid var(--hc-primary-border, #b8d8e8)",
                  background: "var(--hc-surface-soft, #f4f9fc)",
                  borderRadius: "12px",
                  padding: "16px",
                  marginBottom: "18px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
                  <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--hc-primary)" }}>
                    <i className="bi bi-qr-code-scan" style={{ marginRight: "6px" }}></i>
                    Hoàn tất thanh toán cọc qua VietQR
                  </h4>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="hc-btn hc-btn-outline hc-btn-sm"
                      disabled={checkingDeposit || simulatingDeposit}
                      onClick={() => checkPendingDepositStatus(selectedBookingCode, false)}
                    >
                      <i className="bi bi-arrow-clockwise"></i> {checkingDeposit ? "Đang kiểm tra..." : "Kiểm tra thanh toán"}
                    </button>
                    <button
                      type="button"
                      className="hc-btn hc-btn-outline hc-btn-sm"
                      disabled={simulatingDeposit || checkingDeposit}
                      onClick={() => simulatePendingDeposit(selectedBookingCode)}
                      title="Dành cho Demo / Kiểm thử nhanh ở môi trường local"
                      style={{ borderColor: "var(--hc-primary-light)", color: "var(--hc-primary)" }}
                    >
                      <i className="bi bi-lightning-charge-fill text-warning"></i> {simulatingDeposit ? "Đang xử lý..." : "Giả lập thanh toán (Demo)"}
                    </button>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
                  {bookingDetail.qrCode.qrImageUrl && (
                    <img
                      src={bookingDetail.qrCode.qrImageUrl}
                      alt={`Mã VietQR đặt cọc ${selectedBookingCode}`}
                      style={{
                        width: "168px",
                        height: "168px",
                        objectFit: "contain",
                        background: "#fff",
                        borderRadius: "10px",
                        border: "1px solid var(--hc-border-light)",
                        padding: "6px",
                      }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: "220px", fontSize: "13px", display: "grid", gap: "6px" }}>
                    <div>
                      <span className="u-text-secondary">Ngân hàng: </span>
                      <strong>{bookingDetail.qrCode.bankId || "N/A"}</strong>
                    </div>
                    <div>
                      <span className="u-text-secondary">Số tài khoản: </span>
                      <strong>{bookingDetail.qrCode.accountNo || "N/A"}</strong>
                    </div>
                    <div>
                      <span className="u-text-secondary">Chủ tài khoản: </span>
                      <strong>{bookingDetail.qrCode.accountName || "N/A"}</strong>
                    </div>
                    <div>
                      <span className="u-text-secondary">Số tiền cọc: </span>
                      <strong className="u-text-primary">{formatVND(bookingDetail.qrCode.amount ?? bookingDetail.depositRequired ?? 0)}</strong>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className="u-text-secondary">Nội dung CK: </span>
                      <code style={{ padding: "2px 6px", borderRadius: "4px", background: "#fff", border: "1px solid var(--hc-border-light)", fontWeight: 700 }}>
                        {bookingDetail.qrCode.transferContent || selectedBookingCode}
                      </code>
                      <button
                        type="button"
                        className="hc-btn hc-btn-outline hc-btn-sm"
                        style={{ padding: "2px 8px", fontSize: "12px" }}
                        onClick={() => copyTransferContent(bookingDetail.qrCode.transferContent || selectedBookingCode)}
                      >
                        <i className="bi bi-clipboard"></i> Sao chép
                      </button>
                    </div>
                    <div className="u-text-secondary" style={{ fontSize: "12px", marginTop: "4px" }}>
                      Hệ thống tự động kiểm tra giao dịch mỗi 5 giây. Vui lòng chuyển khoản đúng số tiền và nội dung trước khi hết hạn giữ phòng ({bookingDetail.qrCode.timeoutMinutes || 15} phút từ lúc tạo đơn).
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div style={{ borderTop: "1px solid var(--hc-border-light)", paddingTop: "14px" }}>
              {(() => {
                const bill = billingFolio || bookingDetail;
                const totalDiscount = Number(bill?.discountAmount ?? 0);
                const deposit = Number(bill?.depositPaid ?? bill?.depositAmount ?? bill?.depositApplied ?? 0);
                return (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                      <span className="u-text-secondary">Tiền phòng</span>
                      <strong>{formatVND(bill?.roomCharge ?? bookingDetail.roomCharge ?? bookingDetail.totalAmount ?? 0)}</strong>
                    </div>
                    {Number(bill?.serviceCharge ?? bookingDetail.serviceCharge ?? 0) > 0 && (
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <span className="u-text-secondary">Dịch vụ phát sinh</span>
                        <strong>{formatVND(bill?.serviceCharge ?? bookingDetail.serviceCharge)}</strong>
                      </div>
                    )}
                    {Number(bill?.taxAmount ?? 0) > 0 && (
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <span className="u-text-secondary">Thuế giá trị gia tăng</span>
                        <strong>{formatVND(bill.taxAmount)}</strong>
                      </div>
                    )}
                    {totalDiscount > 0 && (
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--hc-success)" }}>
                        <span>Giảm giá (hội viên / voucher)</span>
                        <strong>- {formatVND(totalDiscount)}</strong>
                      </div>
                    )}
                    {deposit > 0 && (
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--hc-success)" }}>
                        <span>Tiền cọc đã thanh toán</span>
                        <strong>- {formatVND(deposit)}</strong>
                      </div>
                    )}
                    <hr className="hc-divider" style={{ margin: "10px 0" }} />
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "16px" }}>
                      <span>Tổng chi phí</span>
                      <span className="u-text-primary">{formatVND(bill?.totalAmount ?? bookingDetail.totalAmount ?? 0)}</span>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </Modal>

      {!portal && <Footer />}
    </>
  );
}
