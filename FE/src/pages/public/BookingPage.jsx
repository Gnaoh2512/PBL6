import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";
import Modal from "../../components/common/Modal";
import VietQrPaymentModal from "../../components/payment/VietQrPaymentModal";
import { apiCall, formatVND } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import DatePicker from "../../components/common/DatePicker";
import SelectMenu from "../../components/common/SelectMenu";
import { addDaysISO, todayISO } from "../../utils/dateUtils";
import { getRoomVisual } from "../../utils/roomVisuals";
import "./BookingPage.css";

const getTodayStr = todayISO;
const getTomorrowStr = () => addDaysISO(todayISO(), 1);

const ID_TYPE_OPTIONS = [
  { value: "CCCD", label: "CCCD / Căn cước" },
  { value: "PASSPORT", label: "Hộ chiếu" },
  { value: "OTHER", label: "Khác" },
];

const GUEST_OPTIONS = [1, 2, 3, 4, 5, 6].map((count) => ({ value: String(count), label: `${count} khách` }));

export default function BookingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user: authUser, isAuthenticated, hasRole } = useAuth();
  const isCustomer = isAuthenticated && hasRole(["CUSTOMER"]);
  const { addToast } = useToast();

  const queryRoomId = searchParams.get("roomId") || "";
  const queryRoomTypeId = searchParams.get("roomTypeId") || "";
  const queryCheckIn = searchParams.get("checkIn") || "";
  const queryCheckOut = searchParams.get("checkOut") || "";
  const queryGuests = searchParams.get("guests") || "2";

  const [availableRooms, setAvailableRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState(queryRoomId);
  const [groupRoomIds, setGroupRoomIds] = useState([]);
  const [groupCheckoutMode, setGroupCheckoutMode] = useState(false);
  const [selectedRoomTypeId, setSelectedRoomTypeId] = useState(queryRoomTypeId);
  const [prevQueryRoomTypeId, setPrevQueryRoomTypeId] = useState(queryRoomTypeId);
  if (queryRoomTypeId !== prevQueryRoomTypeId) {
    setPrevQueryRoomTypeId(queryRoomTypeId);
    setSelectedRoomTypeId(queryRoomTypeId);
  }
  const [checkInDate, setCheckInDate] = useState(() => queryCheckIn || getTodayStr());
  const [checkOutDate, setCheckOutDate] = useState(() => queryCheckOut || getTomorrowStr());
  const [guestCount, setGuestCount] = useState(queryGuests);

  const [fullName, setFullName] = useState(authUser?.fullName || "");
  const [phone, setPhone] = useState(authUser?.phone || "");
  const [email, setEmail] = useState(authUser?.email || "");

  useEffect(() => {
    if (!authUser) return;
    setFullName((prev) => prev || authUser.fullName || "");
    setPhone((prev) => prev || authUser.phone || "");
    setEmail((prev) => prev || authUser.email || "");
  }, [authUser]);
  const [nationality, setNationality] = useState("Việt Nam");
  const [idType, setIdType] = useState("CCCD");
  const [idNumber, setIdNumber] = useState("");
  const [note, setNote] = useState("");

  // Voucher
  const [voucherCodeInput, setVoucherCodeInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherLoading, setVoucherLoading] = useState(false);

  // Form submit & QR modal
  const [submitting, setSubmitting] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [bookingData, setBookingData] = useState(null);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [qrImageFailed, setQrImageFailed] = useState(false);

  const pollingRef = useRef(null);
  const containerRef = useRef(null);

  // Make the page content exactly as wide (and aligned) as the navbar content.
  useLayoutEffect(() => {
    const el = containerRef.current;
    const navInner = document.querySelector("header.hc-navbar .hc-container");
    if (!el || !navInner) return undefined;
    const sync = () => {
      const style = getComputedStyle(navInner);
      const rect = navInner.getBoundingClientRect();
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const padRight = parseFloat(style.paddingRight) || 0;
      const parentLeft = el.parentElement.getBoundingClientRect().left;
      el.style.setProperty("--bk-content-width", `${rect.width - padLeft - padRight}px`);
      el.style.setProperty("--bk-content-offset", `${rect.left + padLeft - parentLeft}px`);
    };
    sync();
    window.addEventListener("resize", sync);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(navInner);
    return () => {
      window.removeEventListener("resize", sync);
      observer?.disconnect();
    };
  }, []);

  const loadRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const res = await apiCall("/api/public/rooms/available", {
        method: "POST",
        body: { checkInDate, checkOutDate },
        silentError: true,
      });
      if (res && res.success && res.data) {
        setAvailableRooms(res.data);
        setSelectedRoomId((current) => {
          if (queryRoomId && res.data.some((room) => String(room.roomId) === String(queryRoomId))) return queryRoomId;
          return res.data.some((room) => String(room.roomId) === String(current)) ? current : "";
        });
      }
    } catch {
      // silent fallback
    } finally {
      setRoomsLoading(false);
    }
  }, [checkInDate, checkOutDate, queryRoomId]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  const nights = Math.max(1, Math.round((new Date(checkOutDate) - new Date(checkInDate)) / (1000 * 60 * 60 * 24)) || 1);
  const singleFitRooms = availableRooms.filter((room) => Number(room.roomType?.capacity || room.capacity || 10) >= Number(guestCount));
  const needsMultiRoomForGuests = availableRooms.length > 0 && singleFitRooms.length === 0;
  const roomsForGuests = needsMultiRoomForGuests ? availableRooms : singleFitRooms;
  const filteredRooms = selectedRoomTypeId
    ? roomsForGuests.filter((room) => String(room.roomType?.roomTypeId || room.roomTypeId || "") === String(selectedRoomTypeId))
    : roomsForGuests;
  const activeRoomTypeName =
    filteredRooms[0]?.roomType?.typeName ||
    availableRooms.find((room) => String(room.roomType?.roomTypeId || room.roomTypeId || "") === String(selectedRoomTypeId))?.roomType?.typeName ||
    "";

  const selectedGroupRooms = groupRoomIds
    .map((id) => availableRooms.find((r) => String(r.roomId) === String(id)))
    .filter(Boolean);
  const singleCurrentRoom = roomsForGuests.find((r) => String(r.roomId) === String(selectedRoomId));
  const selectedRooms = groupCheckoutMode && selectedGroupRooms.length > 0
    ? selectedGroupRooms
    : singleCurrentRoom
      ? [singleCurrentRoom]
      : [];
  const currentRoom = selectedRooms[0] || null;
  const isMultiRoomSelection = selectedRooms.length > 1;
  const pricePerNight = selectedRooms.reduce(
    (sum, r) => sum + Number(r.pricePerNight ?? r.roomType?.basePrice ?? r.basePrice ?? 0),
    0,
  );
  const subtotal = pricePerNight * nights;
  const discountAmount = appliedVoucher ? appliedVoucher.discountAmount || 0 : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount);
  const depositRequired = Math.round(finalTotal * 0.3);

  const toggleGroupRoom = (roomId) => {
    const idStr = String(roomId);
    setGroupRoomIds((prev) => (prev.includes(idStr) ? prev.filter((id) => id !== idStr) : [...prev, idStr]));
  };

  const clearRoomSelection = () => {
    setSelectedRoomId("");
    setGroupCheckoutMode(false);
  };

  const handleApplyVoucher = async () => {
    const cleanCode = voucherCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      addToast("Vui lòng nhập mã voucher", "warning");
      return;
    }
    setVoucherLoading(true);
    try {
      const res = await apiCall("/api/public/vouchers/apply", {
        method: "POST",
        body: {
          code: cleanCode,
          voucherCode: cleanCode,
          orderAmount: subtotal,
        },
      });
      if (res && res.success && res.data && res.data.isValid !== false) {
        setAppliedVoucher(res.data);
        const codeDisplay = res.data.voucherCode || res.data.code || cleanCode;
        addToast(`Áp dụng thành công voucher ${codeDisplay}! Giảm ${formatVND(res.data.discountAmount || 0)}`, "success");
      } else {
        setAppliedVoucher(null);
        addToast(res?.data?.message || res?.message || "Mã voucher không hợp lệ hoặc không đủ điều kiện", "error");
      }
    } catch (err) {
      setAppliedVoucher(null);
      addToast(err.message || "Mã voucher không hợp lệ hoặc không đủ điều kiện áp dụng", "error");
    } finally {
      setVoucherLoading(false);
    }
  };

  const startPollingPayment = (code) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    pollingRef.current = setInterval(async () => {
      try {
        const res = await apiCall(`/api/public/bookings/${code}/payment-status`, { silentError: true });
        if (res && res.success && res.data && res.data.isPaid) {
          clearInterval(pollingRef.current);
          setPaymentSuccess(true);
          addToast("Thanh toán tiền cọc thành công! Đơn đặt phòng đã được xác nhận giữ chỗ!", "success", 5000);
        }
      } catch {
        // silent polling
      }
    }, 3000);
  };

  const buildReturnToBookingUrl = () => {
    const params = new URLSearchParams();
    if (selectedRoomId) params.set("roomId", String(selectedRoomId));
    if (selectedRoomTypeId) params.set("roomTypeId", String(selectedRoomTypeId));
    if (checkInDate) params.set("checkIn", checkInDate);
    if (checkOutDate) params.set("checkOut", checkOutDate);
    if (guestCount) params.set("guests", String(guestCount));
    const qs = params.toString();
    return qs ? `/booking?${qs}` : "/booking";
  };

  const redirectToLoginForBooking = () => {
    addToast("Vui lòng đăng nhập tài khoản khách hàng để đặt phòng!", "warning");
    navigate(`/login?redirect=${encodeURIComponent(buildReturnToBookingUrl())}`);
  };

  const handleSubmitBooking = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      redirectToLoginForBooking();
      return;
    }
    if (!isCustomer) {
      addToast("Chỉ tài khoản khách hàng mới đặt phòng trực tuyến. Nhân viên/Quản lý vui lòng dùng mục Khách vãng lai.", "warning");
      return;
    }
    if (selectedRooms.length === 0) {
      addToast("Vui lòng chọn phòng lưu trú!", "warning");
      return;
    }
    if (new Date(checkOutDate) <= new Date(checkInDate)) {
      addToast("Ngày trả phòng phải sau ngày nhận phòng!", "error");
      return;
    }
    if (!fullName.trim() || !phone.trim()) {
      addToast("Vui lòng điền họ tên và số điện thoại liên hệ!", "warning");
      return;
    }

    setSubmitting(true);
    const payload = {
      roomId: parseInt(selectedRooms[0].roomId),
      ...(selectedRooms.length > 1 ? { roomIds: selectedRooms.map((r) => parseInt(r.roomId)) } : {}),
      checkInDate,
      checkOutDate,
      guestCount: parseInt(guestCount),
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      nationality: nationality || "Việt Nam",
      idType,
      idNumber: idNumber.trim() || null,
      voucherCode: appliedVoucher ? appliedVoucher.voucherCode || appliedVoucher.code : voucherCodeInput.trim().toUpperCase() || null,
      note: note.trim() || null,
    };

    try {
      const res = await apiCall("/api/public/bookings", {
        method: "POST",
        body: payload,
      });

      if (res && res.success) {
        setBookingData(res.data);
        setPaymentSuccess(false);
        setQrImageFailed(false);
        setQrModalOpen(true);
        addToast("Tạo đơn đặt phòng thành công! Vui lòng quét mã VietQR để cọc giữ chỗ.", "success");
        startPollingPayment(res.data.bookingCode);
      }
    } catch (err) {
      addToast(err.message || "Lỗi tạo đơn đặt phòng", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseQrModal = () => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    setQrModalOpen(false);
  };

  const todayStr = getTodayStr();

  const handleCheckInChange = (value) => {
    setSelectedRoomId("");
    setGroupRoomIds([]);
    setGroupCheckoutMode(false);
    setCheckInDate(value);
    if (!checkOutDate || checkOutDate <= value) setCheckOutDate(addDaysISO(value, 1));
  };

  return (
    <>
      <Navbar hideLinks compact />

      <main className="hc-page booking-experience">
        <div className="hc-container" ref={containerRef}>
          <div className="hc-page-title hc-title-row">
            <div>
              <h2>Đặt Phòng Trực Tuyến</h2>
              <p>Điền thông tin lưu trú và quét mã QR thanh toán tiền cọc 30% để xác nhận giữ chỗ an toàn</p>
            </div>
            <div className="hc-title-actions">
              {currentRoom && (
                <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={clearRoomSelection}>
                  <i className="bi bi-arrow-left"></i> Chọn phòng khác
                </button>
              )}
              <Link to="/" className="hc-btn hc-btn-outline hc-btn-sm">
                <i className="bi bi-house-door"></i> Trở về trang chủ
              </Link>
            </div>
          </div>

          <section className="hc-card booking-search-card">
            <div className="hc-card-body booking-search-fields">
              <div className="hc-form-group">
                <span className="hc-label">Ngày nhận phòng</span>
                <DatePicker ariaLabel="Ngày nhận phòng" min={todayStr} value={checkInDate} onChange={handleCheckInChange} />
              </div>
              <div className="hc-form-group">
                <span className="hc-label">Ngày trả phòng</span>
                <DatePicker
                  ariaLabel="Ngày trả phòng"
                  min={addDaysISO(checkInDate, 1)}
                  value={checkOutDate}
                  onChange={(value) => {
                    setSelectedRoomId("");
                    setCheckOutDate(value);
                  }}
                />
              </div>
              <div className="hc-form-group">
                <span className="hc-label">Số khách</span>
                <SelectMenu ariaLabel="Số khách" icon="bi-people" value={guestCount} onChange={setGuestCount} options={GUEST_OPTIONS} />
              </div>
              <button type="button" className="hc-btn hc-btn-primary" onClick={loadRooms} disabled={roomsLoading || new Date(checkOutDate) <= new Date(checkInDate)}>
                <i className="bi bi-search" /> Tìm phòng trống
              </button>
            </div>
          </section>

          {!currentRoom ? (
            <section className="booking-room-results">
              <div className="booking-results-heading">
                <div>
                  <h2>{activeRoomTypeName ? `Hạng phòng: ${activeRoomTypeName}` : "Chọn không gian lưu trú"}</h2>
                  <p>
                    {filteredRooms.length} phòng phù hợp với ngày ở và số khách đã chọn.
                    {needsMultiRoomForGuests && " (Đoàn đông khách — hãy chọn ghép nhiều phòng cùng lúc trong 1 đơn)"}
                  </p>
                </div>
                {selectedRoomTypeId && (
                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setSelectedRoomTypeId("")}>
                    <i className="bi bi-grid"></i> Xem tất cả hạng phòng
                  </button>
                )}
              </div>
              {selectedGroupRooms.length > 0 && (
                <div
                  className="hc-card"
                  style={{
                    marginBottom: "16px",
                    padding: "12px 16px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                    borderLeft: "4px solid var(--hc-primary, #0f766e)",
                  }}
                >
                  <div>
                    <strong>Đã chọn ghép {selectedGroupRooms.length} phòng:</strong>{" "}
                    {selectedGroupRooms.map((r) => `P.${r.roomNumber}`).join(", ")} · Tổng sức chứa{" "}
                    <strong>{selectedGroupRooms.reduce((s, r) => s + Number(r.roomType?.capacity || r.capacity || 0), 0)} khách</strong> ·{" "}
                    <strong>
                      {formatVND(
                        selectedGroupRooms.reduce(
                          (s, r) => s + Number(r.pricePerNight ?? r.roomType?.basePrice ?? r.basePrice ?? 0),
                          0,
                        ),
                      )}
                      /đêm
                    </strong>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setGroupRoomIds([])}>
                      Bỏ chọn
                    </button>
                    <button
                      type="button"
                      className="hc-btn hc-btn-primary hc-btn-sm"
                      onClick={() => {
                        setSelectedRoomId(String(selectedGroupRooms[0].roomId));
                        setGroupCheckoutMode(true);
                      }}
                    >
                      Đặt {selectedGroupRooms.length} phòng cùng lúc <i className="bi bi-arrow-right" />
                    </button>
                  </div>
                </div>
              )}
              {roomsLoading ? (
                <div className="hc-card hc-empty-state">Đang kiểm tra phòng trống…</div>
              ) : filteredRooms.length === 0 ? (
                <div className="hc-card hc-empty-state">
                  <i className="bi bi-door-closed" />
                  <p>
                    {selectedRoomTypeId && roomsForGuests.length > 0
                      ? "Hạng phòng bạn chọn hiện đã hết phòng trống trong ngày này."
                      : "Không tìm thấy phòng phù hợp. Hãy đổi ngày hoặc số khách."}
                  </p>
                  {selectedRoomTypeId && roomsForGuests.length > 0 && (
                    <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" style={{ marginTop: "12px" }} onClick={() => setSelectedRoomTypeId("")}>
                      Xem tất cả {roomsForGuests.length} phòng trống khác
                    </button>
                  )}
                </div>
              ) : (
                <div className="booking-room-grid">
                  {filteredRooms.map((room, index) => {
                    const roomName = room.roomType?.typeName || room.roomTypeName || `Phòng ${room.roomNumber}`;
                    const roomImage = getRoomVisual(room, index).image;
                    const roomPrice = Number(room.pricePerNight ?? room.roomType?.basePrice ?? room.basePrice ?? 0);
                    return (
                      <article className="booking-room-card" key={room.roomId}>
                        <img src={roomImage} alt={roomName} loading="lazy" />
                        <div className="booking-room-card-copy">
                          {room.roomNumber ? (
                            <span className="bk-room-number">
                              Phòng <b>{room.roomNumber}</b>
                            </span>
                          ) : (
                            <span className="hc-hero-badge">AZURE BAY</span>
                          )}
                          <h3>{roomName}</h3>
                          <p>{room.roomType?.description || room.description || room.roomType?.amenities || "Không gian nghỉ dưỡng được chuẩn bị cho kỳ lưu trú thoải mái."}</p>
                          <div className="booking-room-facts">
                            <span>
                              <i className="bi bi-people" /> Tối đa {room.roomType?.capacity || room.capacity || "—"} khách
                            </span>
                            <span>
                              <i className="bi bi-geo-alt" /> Tầng {room.floor || "—"}
                            </span>
                          </div>
                          <div className="booking-room-card-footer">
                            <strong>
                              {formatVND(roomPrice)} <small>/ đêm</small>
                            </strong>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                              <button
                                type="button"
                                className={`hc-btn hc-btn-sm ${groupRoomIds.includes(String(room.roomId)) ? "hc-btn-primary" : "hc-btn-outline"}`}
                                onClick={() => toggleGroupRoom(room.roomId)}
                                title="Thêm vào đơn đặt nhiều phòng"
                              >
                                {groupRoomIds.includes(String(room.roomId)) ? "✓ Đã ghép" : "+ Ghép phòng"}
                              </button>
                              <button
                                type="button"
                                className="hc-btn hc-btn-primary"
                                onClick={() => {
                                  setGroupCheckoutMode(false);
                                  setSelectedRoomId(String(room.roomId));
                                }}
                              >
                                Chọn phòng <i className="bi bi-arrow-right" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <div className="booking-details-layout">
              {/* Left: Customer & Stay Form */}
              <div className="hc-card booking-customer-card">
                <div className="hc-card-header">
                  <div className="hc-card-title">
                    <i className="bi bi-person-lines-fill"></i>
                    Thông Tin Khách Lưu Trú
                  </div>
                </div>
                <div className="hc-card-body">
                  <form onSubmit={handleSubmitBooking} noValidate={!isAuthenticated}>
                    <div className="bk-grid-2">
                      <div className="hc-form-group">
                        <label className="hc-label">
                          Họ và tên khách <span className="hc-required">*</span>
                        </label>
                        <input type="text" className="hc-input" placeholder="Nguyễn Văn A" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                      </div>
                      <div className="hc-form-group">
                        <label className="hc-label">
                          Số điện thoại liên hệ <span className="hc-required">*</span>
                        </label>
                        <input type="tel" className="hc-input" placeholder="0912345678" value={phone} onChange={(e) => setPhone(e.target.value)} required />
                      </div>
                    </div>

                    <div className="bk-grid-2">
                      <div className="hc-form-group">
                        <label className="hc-label">Email nhận biên lai</label>
                        <input type="email" className="hc-input" placeholder="khachhang@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                      </div>
                      <div className="hc-form-group">
                        <label className="hc-label">Quốc tịch</label>
                        <input type="text" className="hc-input" value={nationality} onChange={(e) => setNationality(e.target.value)} />
                      </div>
                    </div>

                    <div className="bk-grid-1-2">
                      <div className="hc-form-group">
                        <label className="hc-label">Loại giấy tờ</label>
                        <SelectMenu ariaLabel="Loại giấy tờ" icon="bi-person-vcard" value={idType} onChange={setIdType} options={ID_TYPE_OPTIONS} />
                      </div>
                      <div className="hc-form-group">
                        <label className="hc-label">Số CCCD / Hộ chiếu</label>
                        <input type="text" className="hc-input" placeholder="048201009988" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                      </div>
                    </div>

                    <div className="hc-form-group">
                      <label className="hc-label">Yêu cầu đặc biệt (Ghi chú)</label>
                      <textarea
                        className="hc-textarea"
                        rows="2"
                        placeholder="Ví dụ: Cần phòng tầng cao, giường đôi, nhận phòng muộn sau 18h..."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      ></textarea>
                    </div>

                    {!isAuthenticated && (
                      <div className="hc-alert hc-alert-info" role="status" style={{ marginBottom: "14px" }}>
                        <i className="bi bi-info-circle-fill" style={{ marginRight: "8px" }}></i>
                        Vui lòng đăng nhập tài khoản khách hàng để hoàn tất đặt phòng và theo dõi đơn trực tuyến. Sau khi đăng nhập, bạn sẽ quay lại đúng phòng đã chọn.
                      </div>
                    )}
                    {isAuthenticated && !isCustomer && (
                      <div className="hc-alert hc-alert-warning" role="status" style={{ marginBottom: "14px" }}>
                        <i className="bi bi-exclamation-triangle-fill" style={{ marginRight: "8px" }}></i>
                        Tài khoản nội bộ không thể đặt phòng trực tuyến tại đây. Lễ tân/Quản lý vui lòng dùng mục Khách vãng lai trong cổng vận hành.
                      </div>
                    )}

                    <button
                      type="submit"
                      className="hc-btn hc-btn-primary hc-btn-lg bk-submit-btn"
                      disabled={submitting || (isAuthenticated && !isCustomer)}
                    >
                      {submitting ? (
                        <>
                          <div className="hc-spinner bk-spinner-light"></div>
                          <span>Đang tạo đơn đặt phòng...</span>
                        </>
                      ) : !isAuthenticated ? (
                        <>
                          <i className="bi bi-box-arrow-in-right"></i>
                          <span>Đăng nhập để Đặt phòng →</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-qr-code-scan"></i>
                          <span>Xác nhận Đặt phòng & Nhận mã VietQR →</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              </div>

              {/* Right: Voucher & Bill Summary */}
              <div className="booking-order-summary">
                <article className="booking-selected-room">
                  <img
                    src={getRoomVisual(currentRoom).image}
                    alt={currentRoom.roomType?.typeName || currentRoom.roomTypeName || "Phòng nghỉ Azure Bay"}
                  />
                  <div className="booking-selected-room-copy">
                    <div className="bk-selected-tags">
                      <span className="hc-hero-badge">{isMultiRoomSelection ? `ĐƠN NHÓM ${selectedRooms.length} PHÒNG` : "LỰA CHỌN CỦA BẠN"}</span>
                      {(isMultiRoomSelection || currentRoom.roomNumber) && (
                        <span className="bk-room-number">
                          Phòng <b>{selectedRooms.map((r) => r.roomNumber).filter(Boolean).join(", ")}</b>
                        </span>
                      )}
                    </div>
                    <h2>
                      {isMultiRoomSelection
                        ? `${selectedRooms.length} phòng đã chọn (${selectedRooms.map((r) => `P.${r.roomNumber}`).join(", ")})`
                        : currentRoom.roomType?.typeName || currentRoom.roomTypeName || `Phòng ${currentRoom.roomNumber}`}
                    </h2>
                    <p>{currentRoom.roomType?.description || currentRoom.description || currentRoom.roomType?.amenities || "Không gian nghỉ dưỡng được chuẩn bị cho kỳ lưu trú thoải mái."}</p>
                    <div className="booking-room-facts">
                      <span>
                        <i className="bi bi-people" /> {guestCount} khách
                      </span>
                      <span>
                        <i className="bi bi-moon-stars" /> {nights} đêm
                      </span>
                    </div>
                    <strong className="booking-selected-price">
                      {formatVND(pricePerNight)} <small>/ đêm</small>
                    </strong>
                  </div>
                </article>
                {/* Voucher Card */}
                <div className="hc-card bk-voucher-card">
                  <div className="hc-card-header">
                    <div className="hc-card-title">
                      <i className="bi bi-ticket-perforated"></i>
                      Mã Ưu Đãi
                    </div>
                  </div>
                  <div className="hc-card-body">
                    <div className="bk-voucher-row">
                      <input
                        type="text"
                        className="hc-input"
                        placeholder="Nhập mã voucher (VD: WELCOME10)"
                        value={voucherCodeInput}
                        onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase())}
                      />
                      <button type="button" className="hc-btn hc-btn-outline" onClick={handleApplyVoucher} disabled={voucherLoading}>
                        {voucherLoading ? "Đang kiểm tra..." : "Áp dụng"}
                      </button>
                    </div>
                    {appliedVoucher && (
                      <div className="bk-voucher-applied bk-voucher-applied-row">
                        <span>
                          <i className="bi bi-check-circle-fill"></i> {appliedVoucher.voucherName} (-{formatVND(appliedVoucher.discountAmount)})
                        </span>
                        <button
                          type="button"
                          className="hc-btn hc-btn-outline hc-btn-sm bk-voucher-remove"
                          onClick={() => {
                            setAppliedVoucher(null);
                            setVoucherCodeInput("");
                          }}
                          title="Hủy mã ưu đãi"
                        >
                          Hủy dùng
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bill Summary */}
                <div className="hc-card">
                  <div className="hc-card-header">
                    <div className="hc-card-title">
                      <i className="bi bi-receipt"></i>
                      Tạm Tính Chi Phí
                    </div>
                  </div>
                  <div className="hc-card-body">
                    <div className="bk-bill-row">
                      <span className="hc-text-muted">Đơn giá phòng:</span>
                      <span>{formatVND(pricePerNight)} / đêm</span>
                    </div>

                    <div className="bk-bill-row">
                      <span className="hc-text-muted">Thời gian lưu trú:</span>
                      <strong>{nights} đêm</strong>
                    </div>

                    <div className="bk-bill-row">
                      <span className="hc-text-muted">Tiền phòng gốc:</span>
                      <strong>{formatVND(subtotal)}</strong>
                    </div>

                    {discountAmount > 0 && (
                      <div className="bk-bill-row bk-bill-row-discount">
                        <span>Giảm giá mã ưu đãi:</span>
                        <strong>- {formatVND(discountAmount)}</strong>
                      </div>
                    )}

                    <hr className="hc-divider" />

                    <div className="bk-total-row">
                      <span className="bk-total-label">Tổng tiền phòng:</span>
                      <span className="bk-total-value">{formatVND(finalTotal)}</span>
                    </div>

                    <div className="bk-deposit-box">
                      <div className="bk-deposit-head">
                        <span className="bk-deposit-label">Tiền cọc yêu cầu (30%):</span>
                        <span className="bk-deposit-value">{formatVND(depositRequired)}</span>
                      </div>
                      <p className="bk-deposit-note">* Quý khách chỉ cần cọc trước 30%. Số tiền còn lại sẽ được thanh toán khi hoàn tất thủ tục check-out tại quầy lễ tân.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Dynamic VietQR Payment Modal with Polling & Auto-Redirect */}
      {bookingData && (
        <VietQrPaymentModal
          isOpen={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          bookingCode={bookingData.bookingCode}
          amount={bookingData.depositRequired}
          type="DEPOSIT"
          title="Thanh Toán Tiền Cọc Qua VietQR"
          qrInfo={bookingData.qrInfo}
          redirectUrl={`/guest/services?bookingCode=${bookingData.bookingCode}`}
        />
      )}

      <Footer variant="resort" />
    </>
  );
}
