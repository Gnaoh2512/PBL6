import { useCallback, useEffect, useState } from "react";
import Modal from "../../components/common/Modal";
import SelectMenu from "../../components/common/SelectMenu";
import { apiCall, formatDateTime } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import "./StaffMaintenance.css";
import Paginated from "../../components/common/TablePagination";
import TableCardHeader from "../../components/common/TableCardHeader";
import SearchInput from "../../components/common/SearchInput";
import "../../components/common/DetailModal.css";
import "./StaffMaintenance.css";

const TECHNICIANS_ENDPOINT = "/api/staff/available-in-shift?roleCode=ROLE_MAINTENANCE";

const STATUS_META = {
  OPEN: { label: "Chờ xử lý", badge: "hc-badge-warning" },
  IN_PROGRESS: { label: "Đang xử lý", badge: "hc-badge-info" },
  DONE: { label: "Đã sửa xong", badge: "hc-badge-primary" },
  CONFIRMED: { label: "Đã nghiệm thu", badge: "hc-badge-success" },
};

const PRIORITY_META = {
  LOW: { label: "Thấp", badge: "hc-badge-muted" },
  MEDIUM: { label: "Trung bình", badge: "hc-badge-info" },
  HIGH: { label: "Cao", badge: "hc-badge-warning" },
  URGENT: { label: "Khẩn cấp", badge: "hc-badge-error" },
};

const STATUS_OPTIONS = [{ value: "", label: "Tất cả trạng thái" }, ...Object.entries(STATUS_META).map(([value, meta]) => ({ value, label: meta.label }))];
const PRIORITY_FILTER_OPTIONS = [{ value: "", label: "Mọi mức độ" }, ...Object.entries(PRIORITY_META).map(([value, meta]) => ({ value, label: meta.label }))];
const PRIORITY_FORM_OPTIONS = Object.entries(PRIORITY_META).map(([value, meta]) => ({ value, label: meta.label }));

const EMPTY_FORM = { roomId: "", title: "", description: "", priority: "MEDIUM" };

const toTechnician = (item) => {
  const id = item.accountId ?? item.staffId ?? item.userId ?? item.id;
  if (!id) return null;
  const name = item.fullName || item.name || item.username || `Nhân viên #${id}`;
  const start = item.shiftStartTime ? String(item.shiftStartTime).slice(0, 5) : "";
  const end = item.shiftEndTime ? String(item.shiftEndTime).slice(0, 5) : "";
  const timeStr = start && end ? ` (${start} - ${end})` : "";
  const shiftStr = item.shiftName ? ` — ${item.shiftName}${timeStr}` : "";
  return { id: String(id), name: `${name}${shiftStr}` };
};

const PRIORITY_ACCENT = {
  LOW: "var(--hc-text-muted)",
  MEDIUM: "var(--hc-info)",
  HIGH: "var(--hc-warning)",
  URGENT: "var(--hc-error)",
};

const STEPS = [
  { label: "Đã báo cáo", icon: "bi-flag" },
  { label: "Phân công", icon: "bi-person-gear" },
  { label: "Sửa xong", icon: "bi-wrench" },
  { label: "Nghiệm thu", icon: "bi-patch-check" },
];

const stepIndexOf = (request) => {
  if (request.status === "CONFIRMED") return 3;
  if (request.status === "DONE") return 2;
  if (request.status === "IN_PROGRESS" || request.assignedToStaff) return 1;
  return 0;
};

const PRIORITY_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const STATUS_RANK = { OPEN: 0, IN_PROGRESS: 1, DONE: 2, CONFIRMED: 3 };

// Việc cần làm trước: chưa xong lên đầu, rồi theo mức ưu tiên, rồi mới nhất
const sortByUrgency = (items) =>
  [...items].sort(
    (a, b) =>
      (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
      (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) ||
      (Date.parse(b.reportedAt || "") || 0) - (Date.parse(a.reportedAt || "") || 0),
  );

export default function StaffMaintenancePage({ embedded = false }) {
  const { hasRole } = useAuth();
  const { addToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [status, setStatus] = useState("OPEN"); // default: việc đang chờ xử lý
  const [priority, setPriority] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [workingId, setWorkingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  // Detail modal state
  const [selectedId, setSelectedId] = useState(null);
  const [technicianId, setTechnicianId] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");

  // Preserved functional roles from original working file
  const canComplete = hasRole(["MAINTENANCE", "MANAGER", "ADMIN"]);
  const canAssign = hasRole(["MANAGER", "ADMIN"]);
  const canConfirm = hasRole(["MANAGER", "RECEPTIONIST", "ADMIN"]);
  const canReport = hasRole(["HOUSEKEEPING", "RECEPTIONIST", "MANAGER", "ADMIN"]);

  // Rooms (for the report form) rarely change: fetch once instead of on every filter change
  useEffect(() => {
    if (!canReport) return;
    apiCall("/api/admin/rooms", { silentError: true })
      .then((res) => setRooms(res?.success ? res.data || [] : []))
      .catch(() => setRooms([]));
  }, [canReport]);

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (priority) params.set("priority", priority);
      const query = params.size ? `?${params}` : "";
      const requestResult = await apiCall(`/api/staff/maintenance/requests${query}`, { silentError: true });
      setRequests(sortByUrgency(requestResult?.success ? requestResult.data || [] : []));
    } catch (error) {
      addToast(error.message || "Không thể tải yêu cầu bảo trì.", "error");
    } finally {
      setLoading(false);
    }
  }, [addToast, priority, status]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const [loadingTechnicians, setLoadingTechnicians] = useState(false);

  const fetchTechnicians = useCallback(async () => {
    if (!canAssign) return;
    setLoadingTechnicians(true);
    try {
      const res = await apiCall(TECHNICIANS_ENDPOINT, { silentError: true });
      const list = res?.success ? res.data || [] : [];
      setTechnicians(list.map(toTechnician).filter(Boolean));
    } catch {
      setTechnicians([]);
    } finally {
      setLoadingTechnicians(false);
    }
  }, [canAssign]);

  useEffect(() => {
    fetchTechnicians();
  }, [fetchTechnicians]);

  const reportIssue = async (event) => {
    event.preventDefault();
    if (!form.roomId) {
      addToast("Vui lòng chọn phòng gặp sự cố.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiCall("/api/staff/maintenance/report", {
        method: "POST",
        body: { ...form, roomId: Number(form.roomId) },
      });
      if (result?.success) {
        addToast("Đã gửi báo cáo bảo trì.", "success");
        setForm(EMPTY_FORM);
        await loadData();
      }
    } catch (error) {
      addToast(error.message || "Không thể gửi báo cáo.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openRequest = (request) => {
    setSelectedId(request.requestId);
    setTechnicianId("");
    setResolutionNote("");
    fetchTechnicians();
  };
  const closeModal = () => setSelectedId(null);

  const updateRequest = async (request, action) => {
    setWorkingId(request.requestId);
    try {
      const note = resolutionNote.trim();
      if (action === "assign" && !technicianId) throw new Error("Vui lòng chọn kỹ thuật viên.");
      if (action === "complete" && !note) throw new Error("Vui lòng nhập ghi chú xử lý.");
      const endpoint =
        action === "assign"
          ? `/api/staff/maintenance/requests/${request.requestId}/assign?technicianId=${encodeURIComponent(technicianId)}`
          : `/api/staff/maintenance/requests/${request.requestId}/${action}`;
      const response = await apiCall(endpoint, { method: "POST", body: action === "complete" ? { resolutionNote: note } : undefined });
      if (response?.success) {
        addToast(action === "complete" ? "Đã cập nhật hoàn tất bảo trì." : action === "assign" ? "Đã phân công kỹ thuật viên." : "Đã xác nhận nghiệm thu.", "success");
        await loadData();
        if (action !== "assign") closeModal();
      }
    } catch (error) {
      addToast(error.message || "Không thể cập nhật yêu cầu.", "error");
    } finally {
      setWorkingId(null);
    }
  };

  const roomFormOptions = [
    { value: "", label: "Chọn phòng" },
    ...rooms.map((room) => ({
      value: String(room.roomId),
      label: `Phòng ${room.roomNumber}${room.floor ? ` · Tầng ${room.floor}` : ""}`,
    })),
  ];
  // Search runs in the browser over what the status/priority filters already returned
  const keyword = search.trim().toLowerCase();
  const visibleRequests = keyword
    ? requests.filter((r) => [r.title, r.description, r.roomNumber, r.equipmentName, r.assignedToStaff, r.requestId].some((v) => String(v ?? "").toLowerCase().includes(keyword)))
    : requests;
  const technicianOptions = [
    {
      value: "",
      label: loadingTechnicians
        ? "Đang tải danh sách ca trực…"
        : technicians.length
        ? "Chọn kỹ thuật viên có ca trực"
        : "Không có kỹ thuật viên trong ca trực",
    },
    ...technicians.map((t) => ({ value: t.id, label: t.name })),
  ];

  const selected = requests.find((r) => r.requestId === selectedId) || null;
  const selectedClosed = selected ? ["DONE", "CONFIRMED"].includes(selected.status) : false;
  const selStatus = selected ? STATUS_META[selected.status] || { label: selected.status, badge: "hc-badge-muted" } : null;
  const selPriority = selected ? PRIORITY_META[selected.priority] || { label: selected.priority, badge: "hc-badge-muted" } : null;
  const showAssign = !!selected && canAssign && !selectedClosed;
  const showComplete = !!selected && canComplete && selected.status === "IN_PROGRESS";
  const showConfirm = !!selected && canConfirm && selected.status === "DONE";
  const busy = workingId !== null;

  return (
    <div className={`ops-page${embedded ? " ops-embedded" : ""}`}>
      {!embedded && (
        <div className="hc-page-title">
          <div>
            <h2>Bảo trì & sự cố</h2>
            <p>Báo cáo, theo dõi và nghiệm thu các yêu cầu sửa chữa.</p>
          </div>
        </div>
      )}

      <div className={canReport ? "mt-layout" : undefined}>
      <div className="hc-card">
        <TableCardHeader icon={embedded ? "bi-wrench-adjustable" : undefined} title={embedded ? "Yêu cầu bảo trì" : undefined} onRefresh={loadData} loading={loading}>
          <SearchInput type="search" wrapClassName="tc-grow" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm sự cố, phòng, thiết bị, người xử lý" aria-label="Tìm yêu cầu bảo trì" />
          <div>
            <SelectMenu value={status} onChange={setStatus} options={STATUS_OPTIONS} ariaLabel="Lọc trạng thái" icon="bi-funnel" />
          </div>
          <div>
            <SelectMenu value={priority} onChange={setPriority} options={PRIORITY_FILTER_OPTIONS} ariaLabel="Lọc ưu tiên" icon="bi-flag" />
          </div>
        </TableCardHeader>

        {loading ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : visibleRequests.length === 0 ? (
          <div className="hc-empty-state">
            <i className="bi bi-tools"></i>
            <p>Không có yêu cầu bảo trì phù hợp.</p>
          </div>
        ) : (
          <Paginated items={visibleRequests}>
            {(pageRows, pager) => (
              <>
                <div className="hc-card-body flush u-scroll-x">
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Sự cố</th>
                        <th>Phòng</th>
                        <th>Ưu tiên</th>
                        <th>Người xử lý</th>
                        <th>Báo lúc</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((request) => {
                        const statusMeta = STATUS_META[request.status] || { label: request.status, badge: "hc-badge-muted" };
                        const priorityMeta = PRIORITY_META[request.priority] || { label: request.priority, badge: "hc-badge-muted" };
                        return (
                          <tr
                            key={request.requestId}
                            className="mt-row"
                            tabIndex={0}
                            onClick={() => openRequest(request)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                openRequest(request);
                              }
                            }}
                          >
                            <td>
                              <strong>{request.title}</strong>
                              {request.description && <div style={{ fontSize: "12px", color: "var(--hc-text-secondary)", marginTop: "2px" }}>{request.description}</div>}
                              {request.equipmentName && <div className="u-hint">Thiết bị: {request.equipmentName}</div>}
                            </td>
                            <td>{request.roomNumber || "—"}</td>
                            <td>
                              <span className={`hc-badge ${priorityMeta.badge}`}>{priorityMeta.label}</span>
                            </td>
                            <td>{request.assignedToStaff || "Chưa phân công"}</td>
                            <td>{formatDateTime(request.reportedAt)}</td>
                            <td>
                              <span className={`hc-badge ${statusMeta.badge}`}>{statusMeta.label}</span>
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

        {canReport && (
          <div className="hc-card mt-form-card">
            <div className="hc-card-header">
              <div className="hc-card-title">
                <i className="bi bi-exclamation-triangle"></i>
                Tạo yêu cầu bảo trì
              </div>
            </div>
            <div className="hc-card-body">
              <form onSubmit={reportIssue}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
                  <div className="hc-form-group">
                    <label className="hc-label">
                      Phòng <span className="u-text-error">*</span>
                    </label>
                    <SelectMenu value={form.roomId} onChange={(value) => setForm({ ...form, roomId: value })} options={roomFormOptions} ariaLabel="Chọn phòng" icon="bi-door-open" />
                  </div>
                  <div className="hc-form-group">
                    <label className="hc-label">Mức độ ưu tiên</label>
                    <SelectMenu value={form.priority} onChange={(value) => setForm({ ...form, priority: value })} options={PRIORITY_FORM_OPTIONS} ariaLabel="Mức độ ưu tiên" icon="bi-flag" />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
                  <div className="hc-form-group">
                    <label className="hc-label">
                      Tiêu đề <span className="u-text-error">*</span>
                    </label>
                    <input className="hc-input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Mô tả ngắn sự cố" />
                  </div>
                  <div className="hc-form-group">
                    <label className="hc-label">Mô tả</label>
                    <input className="hc-input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Thông tin bổ sung" />
                  </div>
                </div>

                <button type="submit" className="hc-btn hc-btn-primary" disabled={submitting || !rooms.length}>
                  {submitting ? "Đang gửi…" : "Gửi báo cáo"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Request detail modal */}
      <Modal
        isOpen={!!selected}
        onClose={closeModal}
        title={selected ? selected.title : "Chi tiết yêu cầu"}
        subtitle={selected ? `Yêu cầu #${selected.requestId}${selected.roomNumber ? ` · Phòng ${selected.roomNumber}` : ""}` : undefined}
        icon="bi-tools"
        accent={selected ? PRIORITY_ACCENT[selected.priority] : undefined}
        headerExtra={selected ? <span className={`hc-badge ${selStatus.badge}`}>{selStatus.label}</span> : undefined}
        maxWidth="600px"
        footer={
          <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={closeModal}>
            Đóng
          </button>
        }
      >
        {selected && (
          <div className="dm-modal">
            <ol className="dm-steps" aria-label="Tiến độ xử lý">
              {STEPS.map((step, i) => {
                const idx = stepIndexOf(selected);
                return (
                  <li key={step.label} className={`dm-step ${i <= idx ? "is-done" : ""} ${i === idx ? "is-current" : ""}`} aria-current={i === idx ? "step" : undefined}>
                    <span className="dm-step-dot">
                      <i className={`bi ${i < idx ? "bi-check-lg" : step.icon}`}></i>
                    </span>
                    {step.label}
                  </li>
                );
              })}
            </ol>

            <div className="dm-tiles">
              <div className="dm-tile">
                <div className="dm-tile-icon">
                  <i className="bi bi-door-open"></i>
                </div>
                <div className="dm-tile-body">
                  <div className="dm-label">Phòng</div>
                  <div className="dm-value">{selected.roomNumber || "—"}</div>
                </div>
              </div>
              <div className="dm-tile">
                <div className="dm-tile-icon">
                  <i className="bi bi-hdd-stack"></i>
                </div>
                <div className="dm-tile-body">
                  <div className="dm-label">Thiết bị</div>
                  <div className="dm-value" title={selected.equipmentName || undefined}>
                    {selected.equipmentName || "Sự cố chung"}
                  </div>
                </div>
              </div>
              <div className="dm-tile">
                <div className="dm-tile-icon">
                  <i className="bi bi-flag"></i>
                </div>
                <div className="dm-tile-body">
                  <div className="dm-label">Ưu tiên</div>
                  <div className="dm-value">{selPriority.label}</div>
                </div>
              </div>
              <div className="dm-tile">
                <div className="dm-tile-icon">
                  <i className="bi bi-clock-history"></i>
                </div>
                <div className="dm-tile-body">
                  <div className="dm-label">Báo lúc</div>
                  <div className="dm-value">{formatDateTime(selected.reportedAt)}</div>
                </div>
              </div>
              <div className="dm-tile" style={{ gridColumn: "1 / -1" }}>
                <div className={`dm-avatar ${selected.assignedToStaff ? "" : "is-empty"}`}>
                  {selected.assignedToStaff ? String(selected.assignedToStaff).trim().charAt(0).toUpperCase() : <i className="bi bi-person-dash"></i>}
                </div>
                <div className="dm-tile-body">
                  <div className="dm-label">Người xử lý</div>
                  <div className="dm-value">{selected.assignedToStaff || "Chưa phân công"}</div>
                </div>
              </div>
            </div>

            {selected.description && (
              <div className="dm-block">
                <div className="dm-label">Mô tả sự cố</div>
                <p>{selected.description}</p>
              </div>
            )}

            {selected.resolutionNote && (
              <div className="dm-block is-success">
                <div className="dm-label">
                  <i className="bi bi-check-circle-fill"></i> Ghi chú xử lý
                </div>
                <p>{selected.resolutionNote}</p>
              </div>
            )}

            {showAssign && (
              <div className="dm-panel">
                <h4 className="dm-panel-title">
                  <i className="bi bi-person-gear"></i> Phân công kỹ thuật viên (Theo ca trực)
                </h4>
                {loadingTechnicians ? (
                  <div style={{ padding: "8px 0", color: "var(--hc-text-secondary)", fontSize: "0.875rem" }}>
                    <i className="bi bi-arrow-clockwise admin-schedule-spin u-mr-6"></i>
                    Đang kiểm tra lịch trực của kỹ thuật viên...
                  </div>
                ) : technicians.length === 0 ? (
                  <div
                    style={{
                      background: "#fffbeb",
                      border: "1px solid #fef3c7",
                      borderRadius: "var(--hc-radius-sm)",
                      padding: "10px 14px",
                      fontSize: "0.85rem",
                      color: "#92400e",
                      marginTop: "8px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <i className="bi bi-exclamation-triangle-fill u-star"></i>
                    <div>
                      <strong>Không có kỹ thuật viên trong ca trực:</strong> Hiện không có nhân viên bảo trì nào có lịch trực hoạt động trong ca hiện tại. Vui lòng phân công ca tại mục <strong>Quản lý Lịch làm việc</strong>.
                    </div>
                  </div>
                ) : (
                  <div className="dm-inline" style={{ marginTop: "8px" }}>
                    <SelectMenu
                      value={technicianId}
                      onChange={setTechnicianId}
                      options={technicianOptions}
                      ariaLabel="Chọn kỹ thuật viên có ca trực"
                      icon="bi-person-badge"
                    />
                    <button
                      type="button"
                      className="hc-btn hc-btn-primary"
                      disabled={busy || !technicianId}
                      onClick={() => updateRequest(selected, "assign")}
                    >
                      {workingId === selected.requestId ? "Đang xử lý…" : "Phân công"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {showComplete && (
              <div className="dm-panel">
                <h4 className="dm-panel-title">
                  <i className="bi bi-clipboard-check"></i> Hoàn tất sửa chữa
                </h4>
                <div className="hc-form-group">
                  <textarea
                    className="hc-textarea"
                    rows="3"
                    aria-label="Ghi chú sửa chữa"
                    placeholder="Mô tả công việc đã thực hiện, linh kiện thay thế..."
                    value={resolutionNote}
                    onChange={(event) => setResolutionNote(event.target.value)}
                  ></textarea>
                </div>
                <button type="button" className="hc-btn hc-btn-primary u-w-full" disabled={busy} onClick={() => updateRequest(selected, "complete")}>
                  <i className="bi bi-check2-circle"></i> {workingId === selected.requestId ? "Đang xử lý…" : "Hoàn tất yêu cầu"}
                </button>
              </div>
            )}

            {showConfirm && (
              <div className="dm-panel">
                <h4 className="dm-panel-title">
                  <i className="bi bi-patch-check"></i> Nghiệm thu
                </h4>
                <button type="button" className="hc-btn hc-btn-primary u-w-full" disabled={busy} onClick={() => updateRequest(selected, "confirm")}>
                  <i className="bi bi-patch-check"></i> Xác nhận nghiệm thu
                </button>
              </div>
            )}

            {!showAssign && !showComplete && !showConfirm && !selectedClosed && (
              <div className="dm-readonly">
                <i className="bi bi-eye"></i> Bạn chỉ có quyền xem yêu cầu này.
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
