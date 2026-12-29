import React, { useCallback, useEffect, useState } from "react";
import { apiCall } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import { useAuth } from "../../contexts/AuthContext";
import useConfirm from "../../components/common/useConfirm";
import Modal from "../../components/common/Modal";
import SelectMenu from "../../components/common/SelectMenu";
import SearchInput from "../../components/common/SearchInput";
import TableCardHeader from "../../components/common/TableCardHeader";
import Paginated from "../../components/common/TablePagination";

const STATUS_LABELS = {
  WORKING: "Đang hoạt động",
  BROKEN: "Hỏng",
  UNDER_REPAIR: "Đang sửa chữa",
  RETIRED: "Đã thanh lý",
};

const STATUS_COLORS = {
  WORKING: "hc-badge-success",
  BROKEN: "hc-badge-error",
  UNDER_REPAIR: "hc-badge-warning",
  RETIRED: "hc-badge-muted",
};

// Accepts: [..] | {data:[..]} | {data:{content:[..]}} | {data:{items:[..]}}
const unwrapList = (res) => {
  if (Array.isArray(res)) return res;
  const d = res && typeof res === "object" && "data" in res ? res.data : res;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.content)) return d.content;
  if (Array.isArray(d?.items)) return d.items;
  return [];
};

const normalizeEquipment = (e) => ({
  ...e,
  equipmentId: e.equipmentId ?? e.equipment_id ?? e.id,
  roomId: e.roomId ?? e.room_id ?? e.room?.roomId ?? e.room?.id ?? null,
  roomNumber: e.roomNumber ?? e.room_number ?? e.room?.roomNumber ?? null,
  equipmentName: e.equipmentName ?? e.equipment_name ?? e.name ?? "",
  serialNumber: e.serialNumber ?? e.serial_number ?? e.serial ?? "",
  status: String(e.status ?? e.equipmentStatus ?? "WORKING").toUpperCase(),
  note: e.note ?? e.notes ?? "",
});

const normalizeRoom = (r) => ({
  ...r,
  roomId: r.roomId ?? r.room_id ?? r.id,
  roomNumber: r.roomNumber ?? r.room_number ?? r.number ?? r.name,
});

// Returns { list, error }
const readList = (settled, fallbackMsg) => {
  if (settled.status === "rejected") {
    return { list: [], error: settled.reason?.message || fallbackMsg };
  }
  const res = settled.value;
  if (res == null) return { list: [], error: fallbackMsg };
  if (res.success === false) return { list: [], error: res.message || fallbackMsg };
  return { list: unwrapList(res), error: null };
};

const EMPTY_FORM = {
  roomId: "",
  equipmentName: "",
  serialNumber: "",
  status: "WORKING",
  note: "",
};

export default function AdminEquipmentPage({ embedded = false }) {
  const { addToast } = useToast();
  const [confirm, confirmModal] = useConfirm();
  const { hasRole } = useAuth();
  // Manager owns asset CRUD; Manager + Maintenance can edit details & change status; Receptionist is read-only
  const canCreate = hasRole(["MANAGER"]);
  const canEdit = hasRole(["MANAGER", "MAINTENANCE"]);
  const canChangeStatus = hasRole(["MANAGER", "MAINTENANCE"]);
  const canRetire = hasRole(["MANAGER"]);
  const [equipment, setEquipment] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [roomFilter, setRoomFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null); // null = create, object = edit
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const [equipRes, roomRes] = await Promise.allSettled([apiCall("/api/admin/equipment", { silentError: true }), apiCall("/api/admin/rooms", { silentError: true })]);
    const eq = readList(equipRes, "Không thể tải danh sách thiết bị.");
    const rm = readList(roomRes, "Không thể tải danh sách phòng.");

    // Temporary diagnostics: open DevTools > Console to see exactly what the API returned
    console.debug("[AdminEquipment] /api/admin/equipment ->", equipRes);
    console.debug("[AdminEquipment] /api/admin/rooms ->", roomRes);

    setEquipment(eq.list.map(normalizeEquipment));
    setRooms(rm.list.map(normalizeRoom));
    if (eq.error) setLoadError(eq.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (item) => {
    if (!canEdit) return;
    setEditTarget(item);
    setForm({
      roomId: item.roomId ? String(item.roomId) : "",
      equipmentName: item.equipmentName || "",
      serialNumber: item.serialNumber || "",
      status: item.status || "WORKING",
      note: item.note || "",
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.equipmentName.trim()) {
      addToast("Vui lòng nhập tên thiết bị.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        roomId: form.roomId ? Number(form.roomId) : null,
        equipmentName: form.equipmentName.trim(),
        serialNumber: form.serialNumber.trim() || null,
        status: form.status,
        note: form.note.trim() || null,
      };
      let res;
      if (editTarget) {
        res = await apiCall(`/api/admin/equipment/${editTarget.equipmentId}`, { method: "PUT", body });
      } else {
        res = await apiCall("/api/admin/equipment", { method: "POST", body });
      }
      if (res?.success) {
        addToast(editTarget ? "Đã cập nhật thiết bị." : "Đã thêm thiết bị mới.", "success");
        setModalOpen(false);
        await loadData();
      }
    } catch (err) {
      addToast(err.message || "Không thể lưu thiết bị.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (item, newStatus) => {
    if (newStatus !== "WORKING" && !(await confirm({ title: "Đổi trạng thái thiết bị", message: `Thiết bị "${item.equipmentName || item.name || ""}" sẽ được chuyển sang "${STATUS_LABELS[newStatus] || newStatus}" và không còn sử dụng được cho đến khi được đánh dấu hoạt động lại.`, confirmLabel: "Xác nhận" }))) return;
    try {
      const res = await apiCall(`/api/admin/equipment/${item.equipmentId}/status?status=${encodeURIComponent(newStatus)}`, { method: "PATCH" });
      if (res?.success) {
        addToast(`Đã cập nhật trạng thái thiết bị sang ${STATUS_LABELS[newStatus] || newStatus}.`, "success");
        await loadData();
      }
    } catch (err) {
      addToast(err.message || "Không thể cập nhật trạng thái.", "error");
    }
  };

  const filtered = equipment.filter((item) => {
    const matchStatus = statusFilter === "ALL" || item.status === statusFilter;
    const matchRoom = roomFilter === "ALL" || String(item.roomId) === roomFilter;
    const q = search.trim().toLowerCase();
    const matchSearch = !q || (item.equipmentName || "").toLowerCase().includes(q) || (item.serialNumber || "").toLowerCase().includes(q);
    return matchStatus && matchRoom && matchSearch;
  });

  const getRoomLabel = (item) => {
    if (!item.roomId) return "Khu vực chung";
    const room = rooms.find((r) => String(r.roomId) === String(item.roomId));
    const number = room?.roomNumber ?? item.roomNumber;
    return number ? `Phòng ${number}` : `Phòng #${item.roomId}`;
  };

  // SelectMenu Options
  const statusOptions = [{ value: "ALL", label: "Tất cả trạng thái" }, ...Object.entries(STATUS_LABELS).map(([v, label]) => ({ value: v, label }))];

  const roomOptions = [{ value: "ALL", label: "Tất cả vị trí" }, { value: "null", label: "Khu vực chung" }, ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}` }))];

  const roomFormOptions = [
    { value: "", label: "Khu vực chung (không thuộc phòng nào)" },
    ...rooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber}${r.floor ? ` · Tầng ${r.floor}` : ""}` })),
  ];

  const statusFormOptions = Object.entries(STATUS_LABELS)
    .filter(([v]) => canRetire || v !== "RETIRED")
    .map(([v, label]) => ({ value: v, label }));

  return (
    <div className={`ops-page${embedded ? " ops-embedded" : ""}`}>
      {!embedded && (
        <div className="hc-page-title u-bar">
          <div>
            <h2>Thiết Bị &amp; Tài Sản</h2>
            <p>Theo dõi và quản lý tình trạng cơ sở vật chất, thiết bị trong khách sạn.</p>
          </div>
          {canCreate && (
            <button type="button" className="hc-btn hc-btn-primary" onClick={openCreate}>
              <i className="bi bi-plus-lg"></i> Thêm Thiết Bị
            </button>
          )}
        </div>
      )}

      <div className="hc-card">
        <TableCardHeader
          icon={embedded ? "bi-cpu" : undefined}
          title={embedded ? "Thiết bị & tài sản" : undefined}
          onRefresh={loadData}
          loading={loading}
          actions={
            canCreate && embedded ? (
              <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={openCreate}>
                <i className="bi bi-plus-lg"></i> Thêm thiết bị
              </button>
            ) : null
          }
        >
          <SearchInput type="search" wrapClassName="tc-grow" placeholder="Tìm theo tên, số serial..." aria-label="Tìm thiết bị" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div>
            <SelectMenu value={statusFilter} onChange={setStatusFilter} options={statusOptions} ariaLabel="Lọc trạng thái" icon="bi-funnel" />
          </div>
          <div>
            <SelectMenu value={roomFilter} onChange={setRoomFilter} options={roomOptions} ariaLabel="Lọc vị trí" icon="bi-geo-alt" />
          </div>
        </TableCardHeader>

        {loadError && !loading && (
          <div
            role="alert"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: "12px 16px",
              color: "var(--hc-error)",
              borderBottom: "1px solid var(--hc-border-light)",
            }}
          >
            <span>
              <i className="bi bi-exclamation-triangle"></i> {loadError}
            </span>
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={loadData}>
              Thử lại
            </button>
          </div>
        )}

        {loading ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="hc-empty-state">
            <i className="bi bi-cpu"></i>
            <p>Không tìm thấy thiết bị nào phù hợp.</p>
          </div>
        ) : (
          <Paginated items={filtered}>
            {(pageRows, pager) => (
              <>
                <div className="hc-card-body flush u-scroll-x">
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Tên thiết bị</th>
                        <th>Số serial</th>
                        <th>Vị trí</th>
                        <th>Trạng thái</th>
                        <th>Ghi chú</th>
                        {canChangeStatus && <th className="col-actions">Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((item) => (
                        <tr
                          key={item.equipmentId}
                          className={canEdit ? "row-clickable" : undefined}
                          tabIndex={canEdit ? 0 : undefined}
                          title={canEdit ? "Chỉnh sửa thông tin" : undefined}
                          onClick={() => openEdit(item)}
                          onKeyDown={(e) => {
                            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                              e.preventDefault();
                              openEdit(item);
                            }
                          }}
                        >
                          <td>
                            <strong>{item.equipmentName}</strong>
                          </td>
                          <td>{item.serialNumber || "—"}</td>
                          <td>{getRoomLabel(item)}</td>
                          <td>
                            <span className={`hc-badge ${STATUS_COLORS[item.status] || "hc-badge-muted"}`}>{STATUS_LABELS[item.status] || item.status}</span>
                          </td>
                          <td style={{ maxWidth: 200, fontSize: "13px", color: "var(--hc-text-secondary)" }}>{item.note || "—"}</td>
                          {canChangeStatus && (
                            <td className="col-actions">
                              <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                {item.status !== "WORKING" && (
                                  <button type="button" className="hc-btn hc-btn-outline-success hc-btn-sm" onClick={() => handleStatusChange(item, "WORKING")} title="Đánh dấu hoạt động">
                                    Hoạt động
                                  </button>
                                )}
                                {item.status !== "UNDER_REPAIR" && item.status !== "RETIRED" && (
                                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => handleStatusChange(item, "UNDER_REPAIR")} title="Đưa vào sửa chữa">
                                    Sửa chữa
                                  </button>
                                )}
                                {item.status !== "BROKEN" && item.status !== "RETIRED" && (
                                  <button type="button" className="hc-btn hc-btn-outline-danger hc-btn-sm" onClick={() => handleStatusChange(item, "BROKEN")} title="Đánh dấu hỏng">
                                    Hỏng
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {pager}
              </>
            )}
          </Paginated>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editTarget ? "Chỉnh Sửa Thiết Bị" : "Thêm Thiết Bị Mới"}
        subtitle={editTarget ? `Cập nhật thông tin ${form.equipmentName}` : "Khai báo thiết bị, tài sản mới trong hệ thống"}
        icon={editTarget ? "bi-pencil-square" : "bi-cpu"}
        maxWidth="540px"
        footer={
          <div className="u-actions-end">
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => setModalOpen(false)}>
              Hủy
            </button>
            <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Đang lưu..." : editTarget ? "Lưu thông tin" : "Thêm thiết bị"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSubmit}>
          <div className="hc-form-group">
            <label className="hc-label">
              Tên thiết bị <span className="u-text-error">*</span>
            </label>
            <input
              type="text"
              className="hc-input"
              value={form.equipmentName}
              onChange={(e) => setForm({ ...form, equipmentName: e.target.value })}
              placeholder="Ví dụ: Điều hòa, TV, Tủ lạnh..."
              required
            />
          </div>

          <div className="u-grid-auto">
            <div className="hc-form-group">
              <label className="hc-label">Vị trí phòng</label>
              <SelectMenu value={form.roomId} onChange={(val) => setForm({ ...form, roomId: val })} options={roomFormOptions} ariaLabel="Chọn vị trí phòng" icon="bi-door-closed" />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">Trạng thái</label>
              <SelectMenu value={form.status} onChange={(val) => setForm({ ...form, status: val })} options={statusFormOptions} ariaLabel="Trạng thái thiết bị" icon="bi-activity" />
            </div>
          </div>

          <div className="hc-form-group">
            <label className="hc-label">Số serial / Mã tài sản</label>
            <input type="text" className="hc-input" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} placeholder="Nhập số serial (tùy chọn)" />
          </div>

          <div className="hc-form-group">
            <label className="hc-label">Ghi chú</label>
            <textarea
              className="hc-textarea"
              rows={3}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Ghi chú bổ sung về tình trạng thiết bị..."
            ></textarea>
          </div>
        </form>
      </Modal>
      {confirmModal}
    </div>
  );
}
