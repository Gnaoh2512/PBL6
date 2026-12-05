import React, { useState, useEffect } from "react";
import useConfirm from "../../components/common/useConfirm";
import CheckoutModal from "../../components/common/CheckoutModal";
import Modal from "../../components/common/Modal";
import SelectMenu from "../../components/common/SelectMenu";
import SearchInput from "../../components/common/SearchInput";
import { apiCall, formatVND, getRoomTypeName, getRoomBasePrice, getRoomTypeId } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import { useAuth } from "../../contexts/AuthContext";
import Paginated from "../../components/common/TablePagination";
import TableCardHeader from "../../components/common/TableCardHeader";

const STATUS_META = {
  AVAILABLE: { label: "Trống", badge: "hc-badge-success" },
  OCCUPIED: { label: "Đang ở", badge: "hc-badge-error" },
  CLEANING: { label: "Đang dọn", badge: "hc-badge-warning" },
  MAINTENANCE: { label: "Bảo trì", badge: "hc-badge-muted" },
};

const BOOKING_STATUS_META = {
  PENDING_DEPOSIT: { label: "Chờ đặt cọc", badge: "hc-badge-warning" },
  CONFIRMED: { label: "Đã xác nhận", badge: "hc-badge-info" },
  CHECKED_IN: { label: "Đang lưu trú", badge: "hc-badge-success" },
  CHECKED_OUT: { label: "Đã trả phòng", badge: "hc-badge-muted" },
  CANCELED: { label: "Đã hủy", badge: "hc-badge-error" },
  EXPIRED: { label: "Hết hạn", badge: "hc-badge-muted" },
};

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "AVAILABLE", label: "Trống" },
  { value: "OCCUPIED", label: "Đang ở" },
  { value: "CLEANING", label: "Đang dọn" },
  { value: "MAINTENANCE", label: "Bảo trì" },
];

const STATUS_FORM_OPTIONS = [
  { value: "AVAILABLE", label: "Trống" },
  { value: "CLEANING", label: "Đang dọn" },
  { value: "MAINTENANCE", label: "Bảo trì" },
];

export default function AdminRoomsPage() {
  const { addToast } = useToast();
  const [confirm, confirmModal] = useConfirm();
  const { hasRole } = useAuth();
  const canEditRoom = hasRole(["ADMIN", "MANAGER"]);

  const [rooms, setRooms] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [roomDetailsOpen, setRoomDetailsOpen] = useState(false);
  const [roomBookings, setRoomBookings] = useState([]);
  const [loadingRoomBookings, setLoadingRoomBookings] = useState(false);

  // Filters
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal Create/Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editRoomId, setEditRoomId] = useState(null);
  const [form, setForm] = useState({
    roomNumber: "",
    roomTypeId: "",
    floor: 1,
    status: "AVAILABLE",
    note: "",
  });
  const [submitting, setSubmitting] = useState(false);

  // Modal Phân công Dọn phòng Chặt chẽ
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [cleaningTarget, setCleaningTarget] = useState(null);
  const [housekeepers, setHousekeepers] = useState([]);
  const [selectedHousekeeperId, setSelectedHousekeeperId] = useState("");
  const [assignPriority, setAssignPriority] = useState("MEDIUM");
  const [assignNote, setAssignNote] = useState("");
  const [loadingHousekeepers, setLoadingHousekeepers] = useState(false);
  const [submittingAssign, setSubmittingAssign] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [roomsRes, typesRes] = await Promise.all([apiCall("/api/admin/rooms", { silentError: true }), apiCall("/api/public/rooms/room-types", { silentError: true })]);

      if (roomsRes && roomsRes.success) setRooms(roomsRes.data || []);
      if (typesRes && typesRes.success) {
        setRoomTypes(typesRes.data || []);
        if (typesRes.data.length > 0 && !form.roomTypeId) {
          setForm((prev) => ({ ...prev, roomTypeId: typesRes.data[0].roomTypeId }));
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditRoomId(null);
    setForm({
      roomNumber: "",
      roomTypeId: roomTypes[0]?.roomTypeId || "",
      floor: 1,
      status: "AVAILABLE",
      note: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (room) => {
    setEditRoomId(room.roomId);
    setForm({
      roomNumber: room.roomNumber,
      roomTypeId: getRoomTypeId(room) || roomTypes[0]?.roomTypeId || "",
      floor: room.floor || 1,
      status: room.status || "AVAILABLE",
      note: room.note || "",
    });
    setModalOpen(true);
  };

  const handleSaveRoom = async (e) => {
    e.preventDefault();
    if (!form.roomNumber.trim() || !form.roomTypeId) {
      addToast("Vui lòng điền số phòng và chọn hạng phòng!", "warning");
      return;
    }

    // Restrictive action: taking a room out of service needs confirmation
    const previousStatus = editRoomId ? rooms.find((r) => r.roomId === editRoomId)?.status : null;
    if (form.status === "MAINTENANCE" && previousStatus !== "MAINTENANCE") {
      if (!(await confirm({ title: "Chuyển phòng sang bảo trì", message: `Phòng ${form.roomNumber.trim()} sẽ chuyển sang trạng thái "Bảo trì" và không thể nhận khách cho đến khi được mở lại.`, confirmLabel: "Chuyển sang bảo trì" }))) return;
    }

    setSubmitting(true);
    const payload = {
      roomNumber: form.roomNumber.trim(),
      roomTypeId: parseInt(form.roomTypeId),
      floor: parseInt(form.floor) || 1,
      status: form.status,
      note: form.note || null,
    };

    try {
      let res;
      if (editRoomId) {
        res = await apiCall(`/api/admin/rooms/${editRoomId}`, {
          method: "PUT",
          body: payload,
        });
      } else {
        res = await apiCall("/api/admin/rooms", {
          method: "POST",
          body: payload,
        });
      }

      if (res && res.success) {
        addToast(`${editRoomId ? "Cập nhật" : "Thêm"} phòng ${form.roomNumber} thành công!`, "success");
        setModalOpen(false);
        loadData();
      }
    } catch (err) {
      addToast(err.message || "Lỗi lưu thông tin phòng", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatus = async (roomId, newStatus) => {
    try {
      const res = await apiCall(`/api/admin/rooms/${roomId}/status?status=${newStatus}`, {
        method: "PATCH",
      });
      if (res && res.success) {
        addToast("Cập nhật trạng thái phòng thành công!", "success");
        loadData();
      }
    } catch (err) {
      addToast(err.message || "Lỗi đổi trạng thái", "error");
    }
  };

  const fetchHousekeepers = async () => {
    setLoadingHousekeepers(true);
    try {
      const res = await apiCall("/api/staff/available-in-shift?roleCode=ROLE_HOUSEKEEPING", { silentError: true });
      const list = res?.success && Array.isArray(res.data) ? res.data : [];
      const formatted = list.map((item) => {
        const id = item.accountId ?? item.id;
        const name = item.fullName || item.username || `Nhân viên #${id}`;
        const start = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : "";
        const end = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : "";
        const timeStr = start && end ? ` (${start} - ${end})` : "";
        const shiftStr = item.shiftName ? ` — ${item.shiftName}${timeStr}` : "";
        return {
          id: String(id),
          name: `${name}${shiftStr}`,
          raw: item,
        };
      });
      setHousekeepers(formatted);
      if (formatted.length > 0 && !selectedHousekeeperId) {
        setSelectedHousekeeperId(formatted[0].id);
      }
    } catch (err) {
      console.error("Lỗi tải danh sách buồng phòng trong ca:", err);
      setHousekeepers([]);
    } finally {
      setLoadingHousekeepers(false);
    }
  };

  const openAssignCleaningModal = (targetRoom) => {
    setCleaningTarget(targetRoom);
    setSelectedHousekeeperId("");
    setAssignPriority("MEDIUM");
    setAssignNote("");
    setAssignModalOpen(true);
    fetchHousekeepers();
  };

  const closeAssignCleaningModal = () => {
    setAssignModalOpen(false);
    setCleaningTarget(null);
    setSelectedHousekeeperId("");
    setAssignPriority("MEDIUM");
    setAssignNote("");
  };

  const handleConfirmAssignCleaning = async () => {
    if (!cleaningTarget || !selectedHousekeeperId) {
      addToast("Vui lòng chọn nhân viên buồng phòng đang trong ca trực.", "warning");
      return;
    }
    setSubmittingAssign(true);
    try {
      const res = await apiCall("/api/staff/room-cleaning", {
        method: "POST",
        body: {
          roomId: Number(cleaningTarget.roomId),
          assignedToId: Number(selectedHousekeeperId),
          priority: assignPriority,
          note: assignNote.trim() || null,
        },
      });

      if (res && res.success) {
        addToast(`Đã phân công nhân viên dọn phòng ${cleaningTarget.roomNumber} thành công!`, "success");
        closeAssignCleaningModal();
        loadData();
      }
    } catch (err) {
      addToast(err.message || "Lỗi khi phân công nhân viên buồng phòng.", "error");
    } finally {
      setSubmittingAssign(false);
    }
  };

  const housekeeperOptions = [
    {
      value: "",
      label: loadingHousekeepers ? "Đang tải nhân viên trong ca trực…" : housekeepers.length ? "Chọn nhân viên buồng phòng có ca trực" : "Không có nhân viên buồng phòng trong ca trực",
    },
    ...housekeepers.map((h) => ({ value: h.id, label: h.name })),
  ];

  const PRIORITY_OPTIONS = [
    { value: "LOW", label: "Thấp" },
    { value: "MEDIUM", label: "Trung bình" },
    { value: "HIGH", label: "Cao" },
    { value: "URGENT", label: "Khẩn cấp" },
  ];

  const openRoomDetails = async (room) => {
    setSelectedRoom(room);
    setRoomBookings([]);
    setRoomDetailsOpen(true);
    setLoadingRoomBookings(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${room.roomId}/bookings`, { silentError: true });
      if (res?.success) {
        const all = Array.isArray(res.data) ? res.data : [];
        setRoomBookings(all.filter((b) => b.status === "CHECKED_IN"));
      } else {
        addToast(res?.message || "Không tải được thông tin khách đang lưu trú.", "error");
      }
    } catch (err) {
      addToast(err.message || "Không tải được thông tin khách đang lưu trú.", "error");
    } finally {
      setLoadingRoomBookings(false);
    }
  };

  // ---- Settle & check out the guest staying in a room (destructive: requires confirmation) ----
  const [checkoutRoom, setCheckoutRoom] = useState(null);
  const [checkoutBooking, setCheckoutBooking] = useState(null);
  const [checkoutFolio, setCheckoutFolio] = useState(null);
  const [loadingCheckout, setLoadingCheckout] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);

  const closeCheckoutModal = () => {
    if (submittingCheckout) return;
    setCheckoutRoom(null);
    setCheckoutBooking(null);
    setCheckoutFolio(null);
  };

  const openCheckoutModal = async (room) => {
    setCheckoutRoom(room);
    setCheckoutBooking(null);
    setCheckoutFolio(null);
    setLoadingCheckout(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${room.roomId}/bookings`, { silentError: true });
      const stay = (Array.isArray(res?.data) ? res.data : []).find((b) => b.status === "CHECKED_IN");
      if (!stay) {
        addToast("Phòng này hiện không có khách đang lưu trú.", "warning");
        setCheckoutRoom(null);
        loadData();
        return;
      }
      setCheckoutBooking(stay);
      const folioRes = await apiCall(`/api/public/bookings/${encodeURIComponent(stay.bookingCode)}/folio`, { silentError: true });
      if (folioRes?.success) setCheckoutFolio(folioRes.data);
    } catch (err) {
      addToast(err.message || "Không tải được thông tin lưu trú của phòng.", "error");
      setCheckoutRoom(null);
    } finally {
      setLoadingCheckout(false);
    }
  };

  const handleConfirmCheckout = async () => {
    if (!checkoutRoom || submittingCheckout) return;
    setSubmittingCheckout(true);
    try {
      const res = await apiCall(`/api/admin/rooms/${checkoutRoom.roomId}/force-checkout`, {
        method: "POST",
      });
      if (res && res.success) {
        addToast(res.message || "Đã quyết toán và trả phòng cho khách.", "success");
        setSubmittingCheckout(false);
        setCheckoutRoom(null);
        setCheckoutBooking(null);
        setCheckoutFolio(null);
        loadData();
      }
    } catch (err) {
      addToast(err.message || "Không thể quyết toán phòng này.", "error");
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const filteredRooms = rooms.filter((r) => {
    const matchType = typeFilter === "ALL" || String(r.roomTypeId) === String(typeFilter);
    const matchStatus = statusFilter === "ALL" || r.status === statusFilter;
    const query = searchQuery.trim().toLowerCase();
    const matchSearch = !query || String(r.roomNumber).toLowerCase().includes(query);
    return matchType && matchStatus && matchSearch;
  });

  const typeFilterOptions = [{ value: "ALL", label: "Tất cả hạng phòng" }, ...roomTypes.map((t) => ({ value: String(t.roomTypeId), label: t.typeName }))];
  const typeFormOptions = roomTypes.map((t) => ({
    value: String(t.roomTypeId),
    label: `${t.typeName} - ${formatVND(t.basePrice)}/đêm (${t.capacity} khách)`,
  }));

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Danh Mục Phòng & Hạng Phòng</h2>
          <p>Quản lý danh sách phòng và trạng thái phòng.</p>
        </div>

        <button type="button" className="hc-btn hc-btn-primary" onClick={openCreateModal}>
          <i className="bi bi-plus-lg"></i> Thêm Phòng Mới
        </button>
      </div>

      <div className="hc-card">
        <TableCardHeader onRefresh={loadData} loading={loading}>
          <SearchInput type="search" wrapClassName="tc-grow" placeholder="Tìm theo số phòng..." aria-label="Tìm phòng" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          <div>
            <SelectMenu value={typeFilter} onChange={setTypeFilter} options={typeFilterOptions} ariaLabel="Lọc hạng phòng" icon="bi-layers" />
          </div>
          <div>
            <SelectMenu value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} ariaLabel="Lọc trạng thái" icon="bi-funnel" />
          </div>
        </TableCardHeader>

        {loading ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="hc-empty-state">
            <i className="bi bi-door-closed"></i>
            <p>Không tìm thấy phòng nào.</p>
          </div>
        ) : (
          <Paginated items={filteredRooms}>
            {(pageRows, pager) => (
              <>
                <div className="hc-card-body flush u-scroll-x">
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Số phòng</th>
                        <th>Hạng phòng</th>
                        <th>Tầng</th>
                        <th>Đơn giá</th>
                        <th>Trạng thái</th>
                        <th className="col-actions">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((r) => {
                        const meta = STATUS_META[r.status] || STATUS_META.MAINTENANCE;
                        return (
                          <tr
                            key={r.roomId}
                            className="row-clickable"
                            tabIndex={0}
                            title="Xem khách đang lưu trú"
                            onClick={() => openRoomDetails(r)}
                            onKeyDown={(e) => {
                              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                openRoomDetails(r);
                              }
                            }}
                          >
                            <td>
                              <span className="row-title">Phòng {r.roomNumber}</span>
                            </td>
                            <td>{getRoomTypeName(r)}</td>
                            <td>Tầng {r.floor || 1}</td>
                            <td>{formatVND(getRoomBasePrice(r))} / đêm</td>
                            <td>
                              <span className={`hc-badge ${meta.badge}`}>{meta.label}</span>
                            </td>
                            <td className="col-actions">
                              <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                {canEditRoom && (r.status === "AVAILABLE" || r.status === "MAINTENANCE") && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" title={r.status === "MAINTENANCE" ? "Sửa thông tin phòng đang bảo trì" : "Sửa thông tin phòng trống"} onClick={() => openEditModal(r)}>
                                    <i className="bi bi-pencil-square"></i> Sửa
                                  </button>
                                )}
                                {canEditRoom && r.status === "OCCUPIED" && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" title="Quyết toán và cho khách trả phòng ngay" onClick={() => openCheckoutModal(r)}>
                                    <i className="bi bi-receipt"></i> Quyết toán
                                  </button>
                                )}
                                {r.status === "CLEANING" && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" title="Xác nhận đã dọn xong" onClick={() => handleQuickStatus(r.roomId, "AVAILABLE")}>
                                    <i className="bi bi-check2"></i> Đã dọn xong
                                  </button>
                                )}
                                {(r.status === "AVAILABLE" || r.status === "CLEANING") && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" title="Phân công nhân viên buồng phòng có ca trực" onClick={() => openAssignCleaningModal(r)}>
                                    <i className="bi bi-person-gear"></i> Phân công dọn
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

      <Modal
        isOpen={roomDetailsOpen}
        onClose={() => {
          setRoomDetailsOpen(false);
          setSelectedRoom(null);
          setRoomBookings([]);
        }}
        title={`Khách đang lưu trú — Phòng ${selectedRoom?.roomNumber || ""}`}
        subtitle={selectedRoom ? `${getRoomTypeName(selectedRoom)} · Tầng ${selectedRoom.floor || 1}` : ""}
        icon="bi-people"
        maxWidth="860px"
      >
        {loadingRoomBookings ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : roomBookings.length === 0 ? (
          <div className="hc-empty-state">
            <i className="bi bi-calendar-x"></i>
            <p>Hiện không có khách đang lưu trú tại phòng này.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px", maxHeight: "65vh", overflowY: "auto" }}>
            {roomBookings.map((booking) => {
              const bookingStatus = BOOKING_STATUS_META[booking.status] || { label: booking.status || "Không rõ", badge: "hc-badge-muted" };
              return (
                <section key={booking.bookingId} style={{ border: "1px solid var(--hc-border-light)", borderRadius: "var(--hc-radius-md)", padding: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
                    <div>
                      <strong>{booking.customerName || "Khách chưa cập nhật tên"}</strong>
                      <div className="u-hint">{booking.bookingCode}</div>
                    </div>
                    <span className={`hc-badge ${bookingStatus.badge}`}>{bookingStatus.label}</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", fontSize: "13px" }}>
                    <div>
                      <small className="u-text-secondary u-block">Số điện thoại</small>
                      <strong>{booking.customerPhone || "—"}</strong>
                    </div>
                    <div>
                      <small className="u-text-secondary u-block">Email</small>
                      <strong>{booking.customerEmail || "—"}</strong>
                    </div>
                    <div>
                      <small className="u-text-secondary u-block">CCCD / CMND</small>
                      <strong>{booking.idNumber || "—"}</strong>
                    </div>
                    <div>
                      <small className="u-text-secondary u-block">Số khách</small>
                      <strong>{booking.guestCount ?? "—"}</strong>
                    </div>
                    <div>
                      <small className="u-text-secondary u-block">Ngày nhận phòng</small>
                      <strong>{booking.checkInDate || "—"}</strong>
                    </div>
                    <div>
                      <small className="u-text-secondary u-block">Ngày trả phòng</small>
                      <strong>{booking.checkOutDate || "—"}</strong>
                    </div>
                  </div>
                  {booking.note && <p style={{ margin: "12px 0 0", color: "var(--hc-text-secondary)", fontSize: "12px" }}>Ghi chú: {booking.note}</p>}
                </section>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editRoomId ? "Chỉnh Sửa Phòng" : "Thêm Phòng Mới"}
        subtitle={editRoomId ? `Cập nhật thông tin phòng ${form.roomNumber}` : "Tạo phòng mới trong hệ thống"}
        icon={editRoomId ? "bi-pencil-square" : "bi-door-open"}
        maxWidth="540px"
        footer={
          <div className="u-actions-end">
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setModalOpen(false)}>
              Hủy
            </button>
            <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={handleSaveRoom} disabled={submitting}>
              {submitting ? "Đang lưu..." : editRoomId ? "Lưu thông tin" : "Thêm phòng"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveRoom}>
          <div className="hc-form-group">
            <label className="hc-label">
              Số phòng <span className="u-text-error">*</span>
            </label>
            <input type="text" className="hc-input" placeholder="Ví dụ: 101, 202, 305..." value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} required />
          </div>

          <div className="hc-form-group">
            <label className="hc-label">
              Hạng phòng <span className="u-text-error">*</span>
            </label>
            <SelectMenu value={form.roomTypeId} onChange={(value) => setForm({ ...form, roomTypeId: value })} options={typeFormOptions} ariaLabel="Hạng phòng" icon="bi-layers" />
          </div>

          <div className="u-grid-auto">
            <div className="hc-form-group">
              <label className="hc-label">Tầng</label>
              <input type="number" className="hc-input" min="1" max="50" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">Trạng thái phòng</label>
              <SelectMenu value={form.status} onChange={(value) => setForm({ ...form, status: value })} options={STATUS_FORM_OPTIONS} ariaLabel="Trạng thái phòng" icon="bi-toggles" />
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Phân công Dọn phòng Chặt chẽ (Strict Housekeeper Shift Modal) */}
      <Modal
        isOpen={assignModalOpen}
        onClose={closeAssignCleaningModal}
        title={`Phân công dọn phòng — Phòng ${cleaningTarget?.roomNumber || ""}`}
        subtitle={cleaningTarget ? `Tầng ${cleaningTarget.floor || 1} · Trạng thái: ${cleaningTarget.status || "Đang dọn"}` : undefined}
        icon="bi-brush"
        maxWidth="540px"
      >
        {cleaningTarget && (
          <div className="u-col-16">
            <div
              style={{
                background: "var(--hc-bg-subtle, #f8fafc)",
                border: "1px solid var(--hc-border-light, #e2e8f0)",
                borderRadius: "var(--hc-radius-sm)",
                padding: "12px 16px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                gap: "12px",
                fontSize: "0.875rem",
              }}
            >
              <div>
                <span className="u-hint u-block">Số phòng</span>
                <strong>Phòng {cleaningTarget.roomNumber}</strong>
              </div>
              <div>
                <span className="u-hint u-block">Vị trí</span>
                <span>Tầng {cleaningTarget.floor || 1}</span>
              </div>
              <div>
                <span className="u-hint u-block">Hạng phòng</span>
                <span>{getRoomTypeName(cleaningTarget)}</span>
              </div>
            </div>

            <div className="hc-form-group">
              <label className="hc-label u-fw-600">
                Nhân viên buồng phòng (Đang trong ca trực) <span className="u-text-error">*</span>
              </label>

              {loadingHousekeepers ? (
                <div style={{ padding: "10px 0", color: "var(--hc-text-secondary)", fontSize: "0.875rem" }}>
                  <i className="bi bi-arrow-clockwise admin-schedule-spin u-mr-6"></i>
                  Đang kiểm tra lịch ca trực của nhân viên buồng phòng...
                </div>
              ) : housekeepers.length === 0 ? (
                <div
                  className="u-notice-warn"
                >
                  <i className="bi bi-exclamation-triangle-fill u-star"></i>
                  <div>
                    <strong>Không có nhân viên trong ca trực:</strong> Hiện tại không có nhân viên buồng phòng nào có lịch trực hoạt động theo ca. Vui lòng xếp ca trực tại mục{" "}
                    <strong>Quản lý Lịch làm việc</strong> trước khi phân công.
                  </div>
                </div>
              ) : (
                <SelectMenu value={selectedHousekeeperId} onChange={setSelectedHousekeeperId} options={housekeeperOptions} ariaLabel="Chọn nhân viên buồng phòng có ca trực" icon="bi-person-badge" />
              )}
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Mức độ ưu tiên</label>
              <SelectMenu value={assignPriority} onChange={setAssignPriority} options={PRIORITY_OPTIONS} ariaLabel="Mức độ ưu tiên" icon="bi-flag" />
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Ghi chú dọn phòng (tùy chọn)</label>
              <textarea className="hc-textarea" rows="2" placeholder="Ví dụ: Khách check-in sớm, thay chăn ga, bổ sung đồ dùng..." value={assignNote} onChange={(e) => setAssignNote(e.target.value)} />
            </div>

            <div className="u-modal-actions">
              <button type="button" className="hc-btn hc-btn-outline" onClick={closeAssignCleaningModal} disabled={submittingAssign}>
                Đóng
              </button>
              <button type="button" className="hc-btn hc-btn-primary" onClick={handleConfirmAssignCleaning} disabled={submittingAssign || !selectedHousekeeperId || housekeepers.length === 0}>
                <i className="bi bi-check2-circle"></i>
                {submittingAssign ? "Đang lưu…" : "Xác nhận phân công"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Settle & force check-out (same modal as the front-desk check-out) */}
      <CheckoutModal
        isOpen={Boolean(checkoutRoom)}
        onClose={closeCheckoutModal}
        onConfirm={handleConfirmCheckout}
        title={`Quyết toán & trả phòng — Phòng ${checkoutRoom?.roomNumber || ""}`}
        subtitle={checkoutBooking ? `Đơn ${checkoutBooking.bookingCode}` : undefined}
        guestName={checkoutBooking?.customerName}
        loading={loadingCheckout || !checkoutBooking}
        working={submittingCheckout}
        folio={checkoutFolio}
      />
      {confirmModal}
    </div>
  );
}
