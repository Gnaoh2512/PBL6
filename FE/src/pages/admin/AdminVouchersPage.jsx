import React, { useState, useEffect } from "react";
import useConfirm from "../../components/common/useConfirm";
import Modal from "../../components/common/Modal";
import { apiCall, formatVND, formatDate } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import SelectMenu from "../../components/common/SelectMenu";
import DatePicker from "../../components/common/DatePicker";
import Paginated from "../../components/common/TablePagination";
import TableCardHeader from "../../components/common/TableCardHeader";
import SearchInput from "../../components/common/SearchInput";

export default function AdminVouchersPage() {
  const { addToast } = useToast();
  const [confirm, confirmModal] = useConfirm();

  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [detailId, setDetailId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const openDetail = (v) => {
    setDetailId(v.voucherId);
    setEditForm({
      code: v.code || "",
      voucherName: v.voucherName || "",
      discountType: v.discountType === "PERCENTAGE" ? "PERCENT" : v.discountType || "PERCENT",
      discountValue: v.discountValue ?? "",
      maxDiscountAmount: v.maxDiscountAmount ?? "",
      minOrderAmount: v.minOrderAmount ?? 0,
      startDate: v.startDate || "",
      endDate: v.endDate || "",
      usageLimit: v.usageLimit ?? "",
    });
  };

  const closeDetail = () => {
    setDetailId(null);
    setEditForm(null);
  };

  // Create Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const INITIAL_FORM = {
    code: "",
    voucherName: "",
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscountAmount: 200000,
    minOrderAmount: 500000,
    startDate: new Date().toISOString().split("T")[0],
    endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    usageLimit: 100,
  };
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadVouchers();
  }, []);

  const loadVouchers = async () => {
    setLoading(true);
    try {
      const res = await apiCall("/api/admin/vouchers", { silentError: true });
      if (res && res.success) {
        setVouchers([...(res.data || [])].sort((a, b) => Number(b.isActive === true) - Number(a.isActive === true))); // voucher đang hoạt động lên đầu
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  const handleToggleVoucher = async (voucherId) => {
    const target = vouchers.find((item) => item.voucherId === voucherId);
    if (target && isVoucherActive(target) && !(await confirm({ title: "Tắt voucher", message: `Voucher "${target.code || target.voucherCode || ""}" sẽ ngừng áp dụng được ngay lập tức cho mọi khách hàng.`, confirmLabel: "Tắt voucher" }))) return;
    try {
      const res = await apiCall(`/api/admin/vouchers/${voucherId}/toggle`, { method: "PATCH" });
      if (res && res.success) {
        addToast("Đã đổi trạng thái kích hoạt của voucher!", "success");
        loadVouchers();
      }
    } catch (err) {
      addToast(err.message || "Lỗi bật/tắt voucher", "error");
    }
  };

  const handleCreateVoucher = async (e) => {
    e.preventDefault();

    // Validate
    if (!form.code.trim() || !form.voucherName.trim()) {
      addToast("Vui lòng điền đầy đủ mã voucher và tên chương trình!", "warning");
      return;
    }
    if (!form.discountValue || parseFloat(form.discountValue) <= 0) {
      addToast("Giá trị giảm phải lớn hơn 0!", "warning");
      return;
    }
    if ((form.discountType === "PERCENT" || form.discountType === "PERCENTAGE") && parseFloat(form.discountValue) > 100) {
      addToast("Phần trăm giảm không thể vượt quá 100%!", "warning");
      return;
    }

    setSubmitting(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      voucherName: form.voucherName.trim(),
      discountType: form.discountType,
      discountValue: parseFloat(form.discountValue),
      maxDiscountAmount: form.maxDiscountAmount ? parseFloat(form.maxDiscountAmount) : null,
      minOrderAmount: parseFloat(form.minOrderAmount) || 0,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      usageLimit: parseInt(form.usageLimit) || null,
    };

    try {
      const res = await apiCall("/api/admin/vouchers", {
        method: "POST",
        body: payload,
      });

      if (res && res.success) {
        addToast(`Tạo mã ưu đãi ${payload.code} thành công!`, "success");
        setModalOpen(false);
        setForm(INITIAL_FORM);
        loadVouchers();
      }
    } catch (err) {
      addToast(err.message || "Lỗi tạo voucher. Kiểm tra lại mã code có bị trùng không!", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e?.preventDefault?.();
    if (!editForm) return;
    const isPercentEdit = editForm.discountType === "PERCENT" || editForm.discountType === "PERCENTAGE";
    if (!editForm.code.trim() || !editForm.voucherName.trim()) {
      addToast("Vui lòng điền đầy đủ mã voucher và tên chương trình!", "warning");
      return;
    }
    if (!editForm.discountValue || parseFloat(editForm.discountValue) <= 0) {
      addToast("Giá trị giảm phải lớn hơn 0!", "warning");
      return;
    }
    if (isPercentEdit && parseFloat(editForm.discountValue) > 100) {
      addToast("Phần trăm giảm không thể vượt quá 100%!", "warning");
      return;
    }
    if (editForm.startDate && editForm.endDate && editForm.endDate < editForm.startDate) {
      addToast("Ngày kết thúc phải sau ngày bắt đầu!", "warning");
      return;
    }
    setSavingEdit(true);
    try {
      const res = await apiCall(`/api/admin/vouchers/${detailId}`, {
        method: "PUT",
        body: {
          code: editForm.code.trim().toUpperCase(),
          voucherName: editForm.voucherName.trim(),
          discountType: editForm.discountType,
          discountValue: parseFloat(editForm.discountValue),
          maxDiscountAmount: isPercentEdit && editForm.maxDiscountAmount ? parseFloat(editForm.maxDiscountAmount) : null,
          minOrderAmount: parseFloat(editForm.minOrderAmount) || 0,
          startDate: editForm.startDate || null,
          endDate: editForm.endDate || null,
          usageLimit: parseInt(editForm.usageLimit) || null,
        },
      });
      if (res && res.success) {
        addToast("Đã cập nhật voucher!", "success");
        closeDetail();
        loadVouchers();
      }
    } catch (err) {
      addToast(err.message || "Lỗi cập nhật voucher", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const isVoucherActive = (v) => v.isActive === true;

  const todayStr = new Date().toISOString().split("T")[0];
  const isExpired = (v) => Boolean(v.endDate) && String(v.endDate).slice(0, 10) < todayStr;
  const isPercentVoucher = (v) => v.discountType === "PERCENT" || v.discountType === "PERCENTAGE";
  const filteredVouchers = vouchers.filter((v) => {
    const q = search.trim().toLowerCase();
    if (q && !`${v.code || ""} ${v.voucherName || ""}`.toLowerCase().includes(q)) return false;
    if (statusFilter === "ACTIVE" && !(isVoucherActive(v) && !isExpired(v))) return false;
    if (statusFilter === "INACTIVE" && isVoucherActive(v)) return false;
    if (statusFilter === "EXPIRED" && !isExpired(v)) return false;
    if (typeFilter === "PERCENT" && !isPercentVoucher(v)) return false;
    if (typeFilter === "FIXED" && isPercentVoucher(v)) return false;
    return true;
  });
  const STATUS_FILTER_OPTIONS = [
    { value: "ALL", label: "Tất cả trạng thái" },
    { value: "ACTIVE", label: "Đang áp dụng" },
    { value: "INACTIVE", label: "Đã tắt" },
    { value: "EXPIRED", label: "Đã hết hạn" },
  ];
  const TYPE_FILTER_OPTIONS = [
    { value: "ALL", label: "Tất cả loại giảm" },
    { value: "PERCENT", label: "Giảm theo %" },
    { value: "FIXED", label: "Giảm số tiền cố định" },
  ];

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Quản Lý Mã Khuyến Mãi (Vouchers)</h2>
          <p>Tạo chiến dịch ưu đãi, cấu hình mức giảm giá và quản lý bật/tắt kích hoạt voucher</p>
        </div>

        <button type="button" className="hc-btn hc-btn-primary" onClick={() => setModalOpen(true)}>
          <i className="bi bi-plus-lg"></i> Tạo Voucher Mới
        </button>
      </div>

      <div className="hc-card">
        <TableCardHeader onRefresh={loadVouchers} loading={loading}>
          <SearchInput type="search" wrapClassName="tc-grow" placeholder="Tìm theo mã hoặc tên chương trình..." aria-label="Tìm voucher" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div>
            <SelectMenu value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} ariaLabel="Lọc trạng thái" icon="bi-funnel" />
          </div>
          <div>
            <SelectMenu value={typeFilter} onChange={setTypeFilter} options={TYPE_FILTER_OPTIONS} ariaLabel="Lọc loại giảm" icon="bi-percent" />
          </div>
        </TableCardHeader>

        <div className="hc-card-body flush u-scroll-x">
          {loading ? (
            <div className="hc-loading-spinner">
              <div className="hc-spinner"></div>
            </div>
          ) : filteredVouchers.length === 0 ? (
            <div className="hc-empty-state">
              <i className="bi bi-ticket"></i>
              <p>{vouchers.length === 0 ? "Chưa có mã voucher nào. Nhấn \"Tạo Voucher Mới\" để bắt đầu." : "Không có voucher nào phù hợp với bộ lọc."}</p>
            </div>
          ) : (
            <Paginated items={filteredVouchers}>
              {(pageRows, pager) => (
                <>
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Mã Voucher</th>
                        <th>Tên chương trình</th>
                        <th>Loại giảm</th>
                        <th>Mức giảm</th>
                        <th>Giảm tối đa</th>
                        <th>Đơn tối thiểu</th>
                        <th>Thời hạn áp dụng</th>
                        <th>Lượt dùng</th>
                        <th>Kích hoạt</th>
                        <th className="col-actions">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((v) => {
                        const active = isVoucherActive(v);
                        const isPercent = v.discountType === "PERCENT" || v.discountType === "PERCENTAGE";
                        return (
                          <tr
                            key={v.voucherId}
                            className="row-clickable"
                            style={{ opacity: active ? 1 : 0.55 }}
                            tabIndex={0}
                            title="Xem & chỉnh sửa voucher"
                            onClick={() => openDetail(v)}
                            onKeyDown={(e) => {
                              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                openDetail(v);
                              }
                            }}
                          >
                            <td>
                              <span className="hc-badge hc-badge-warning" style={{ fontSize: "13px", fontWeight: 700, letterSpacing: "0.04em" }}>
                                {v.code}
                              </span>
                            </td>
                            <td>
                              <strong>{v.voucherName}</strong>
                            </td>
                            <td>
                              <span className={`hc-badge ${isPercent ? "hc-badge-info" : "hc-badge-secondary"} u-fs-11`}>
                                {isPercent ? "Phần trăm" : "Số tiền cố định"}
                              </span>
                            </td>
                            <td>
                              <strong style={{ color: "var(--hc-secondary-dark)" }}>{isPercent ? `${v.discountValue}%` : formatVND(v.discountValue)}</strong>
                            </td>
                            <td>
                              {isPercent ? (
                                v.maxDiscountAmount && Number(v.maxDiscountAmount) > 0 ? (
                                  <strong style={{ color: "var(--hc-primary, #0284c7)", fontWeight: 600 }}>{formatVND(v.maxDiscountAmount)}</strong>
                                ) : (
                                  <span className="hc-badge" style={{ background: "#f1f5f9", color: "#64748b", fontSize: "11px", border: "1px solid #cbd5e1" }}>
                                    Không giới hạn
                                  </span>
                                )
                              ) : (
                                <span className="u-hint-muted">Cố định ({formatVND(v.discountValue)})</span>
                              )}
                            </td>
                            <td>{formatVND(v.minOrderAmount || 0)}</td>
                            <td style={{ fontSize: "13px", color: "var(--hc-text-secondary)" }}>
                              {v.startDate ? formatDate(v.startDate) : "—"} → {v.endDate ? formatDate(v.endDate) : "—"}
                            </td>
                            <td>
                              {v.usedCount || 0} / {v.usageLimit ?? "∞"}
                            </td>
                            <td>
                              <span className={`hc-badge ${active ? "hc-badge-success" : "hc-badge-muted"}`}>
                                <i className={`bi ${active ? "bi-check-circle-fill" : "bi-pause-circle"}`}></i> {active ? "Đang bật" : "Đã tắt"}
                              </span>
                            </td>
                            <td className="col-actions">
                              <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={`hc-btn hc-btn-sm ${active ? "hc-btn-outline" : "hc-btn-primary"}`}
                                  onClick={() => handleToggleVoucher(v.voucherId)}
                                  title={active ? "Đang bật — nhấn để tắt" : "Đang tắt — nhấn để bật"}
                                >
                                  <i className={`bi ${active ? "bi-pause-circle" : "bi-play-circle"}`}></i> {active ? "Tắt" : "Bật"}
                                </button>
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

      {/* Voucher detail / edit modal */}
      {(() => {
        const v = vouchers.find((item) => item.voucherId === detailId);
        if (!v || !editForm) return null;
        const active = isVoucherActive(v);
        const isPercentEdit = editForm.discountType === "PERCENT" || editForm.discountType === "PERCENTAGE";
        return (
          <Modal
            isOpen
            onClose={closeDetail}
            title={`Voucher ${v.code}`}
            subtitle={`Đã dùng ${v.usedCount || 0} / ${v.usageLimit ?? "∞"} lượt · chỉnh sửa thông tin chương trình`}
            icon="bi-ticket-detailed"
            maxWidth="560px"
            headerExtra={<span className={`hc-badge ${active ? "hc-badge-success" : "hc-badge-muted"}`}>{active ? "Đang bật" : "Đã tắt"}</span>}
            footer={
              <div className="u-actions-end">
                <button type="button" className={`hc-btn hc-btn-sm ${active ? "hc-btn-outline-danger" : "hc-btn-outline"}`} onClick={() => handleToggleVoucher(v.voucherId)}>
                  <i className={`bi ${active ? "bi-pause-circle" : "bi-play-circle"}`}></i> {active ? "Tắt voucher" : "Bật voucher"}
                </button>
                <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={closeDetail}>
                  Hủy
                </button>
                <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={handleSaveEdit} disabled={savingEdit}>
                  {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            }
          >
            <form onSubmit={handleSaveEdit}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "12px" }}>
                <div className="hc-form-group">
                  <label className="hc-label">
                    Mã Code <span className="u-text-error">*</span>
                  </label>
                  <input type="text" className="hc-input" style={{ textTransform: "uppercase" }} value={editForm.code} onChange={(e) => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })} required />
                </div>
                <div className="hc-form-group">
                  <label className="hc-label">
                    Tên chương trình ưu đãi <span className="u-text-error">*</span>
                  </label>
                  <input type="text" className="hc-input" value={editForm.voucherName} onChange={(e) => setEditForm({ ...editForm, voucherName: e.target.value })} required />
                </div>
              </div>

              <div className="u-grid-2">
                <div className="hc-form-group">
                  <label className="hc-label">
                    Kiểu giảm giá <span className="u-text-error">*</span>
                  </label>
                  <SelectMenu
                    ariaLabel="Kiểu giảm giá"
                    icon="bi-percent"
                    value={editForm.discountType}
                    onChange={(val) => setEditForm({ ...editForm, discountType: val })}
                    options={[
                      { value: "PERCENT", label: "Phần trăm (%)" },
                      { value: "FIXED", label: "Số tiền cố định (VNĐ)" },
                    ]}
                  />
                </div>
                <div className="hc-form-group">
                  <label className="hc-label">
                    Giá trị giảm <span className="u-text-error">*</span>
                    <span style={{ color: "var(--hc-text-muted)", fontWeight: 400, marginLeft: 4 }}>{isPercentEdit ? "(1 – 100%)" : "(VNĐ)"}</span>
                  </label>
                  <input type="number" className="hc-input" min="1" max={isPercentEdit ? 100 : undefined} value={editForm.discountValue} onChange={(e) => setEditForm({ ...editForm, discountValue: e.target.value })} required />
                </div>
              </div>

              {isPercentEdit && (
                <div className="hc-form-group">
                  <label className="hc-label">
                    Giảm tối đa (VNĐ)
                    <span style={{ color: "var(--hc-text-muted)", fontWeight: 400, marginLeft: 4 }}>(tùy chọn)</span>
                  </label>
                  <input
                    type="number"
                    className="hc-input"
                    min="0"
                    step="10000"
                    placeholder="Để trống = không giới hạn mức giảm tối đa"
                    value={editForm.maxDiscountAmount}
                    onChange={(e) => setEditForm({ ...editForm, maxDiscountAmount: e.target.value })}
                  />
                </div>
              )}

              <div className="u-grid-2">
                <div className="hc-form-group">
                  <label className="hc-label">Đơn tối thiểu (VNĐ)</label>
                  <input type="number" className="hc-input" min="0" step="50000" value={editForm.minOrderAmount} onChange={(e) => setEditForm({ ...editForm, minOrderAmount: e.target.value })} />
                </div>
                <div className="hc-form-group">
                  <label className="hc-label">Giới hạn số lượt dùng</label>
                  <input type="number" className="hc-input" min={Math.max(1, v.usedCount || 0)} placeholder="Để trống = không giới hạn" value={editForm.usageLimit} onChange={(e) => setEditForm({ ...editForm, usageLimit: e.target.value })} />
                </div>
              </div>

              <div className="u-grid-2">
                <div className="hc-form-group">
                  <label className="hc-label">Ngày bắt đầu</label>
                  <DatePicker ariaLabel="Ngày bắt đầu" placeholder="Chọn ngày bắt đầu" value={editForm.startDate} onChange={(val) => setEditForm({ ...editForm, startDate: val })} />
                </div>
                <div className="hc-form-group">
                  <label className="hc-label">Ngày kết thúc</label>
                  <DatePicker ariaLabel="Ngày kết thúc" placeholder="Chọn ngày kết thúc" value={editForm.endDate} min={editForm.startDate} onChange={(val) => setEditForm({ ...editForm, endDate: val })} />
                </div>
              </div>
            </form>
          </Modal>
        );
      })()}

      {/* Create Voucher Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setForm(INITIAL_FORM);
        }}
        title="Tạo Mới Mã Voucher Khuyến Mãi"
        subtitle="Cấu hình thông tin mã giảm giá cho chương trình ưu đãi"
        icon="bi-ticket-perforated"
        maxWidth="560px"
        footer={
          <div className="u-actions-end">
            <button
              type="button"
              className="hc-btn hc-btn-outline hc-btn-sm"
              onClick={() => {
                setModalOpen(false);
                setForm(INITIAL_FORM);
              }}
            >
              Hủy
            </button>
            <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={handleCreateVoucher} disabled={submitting}>
              {submitting ? "Đang tạo..." : "Tạo Voucher"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleCreateVoucher}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "12px" }}>
            <div className="hc-form-group">
              <label className="hc-label">
                Mã Code <span className="u-text-error">*</span>
              </label>
              <input
                type="text"
                className="hc-input"
                style={{ textTransform: "uppercase" }}
                placeholder="VD: SALE20"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                required
              />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">
                Tên chương trình ưu đãi <span className="u-text-error">*</span>
              </label>
              <input type="text" className="hc-input" placeholder="VD: Chào Mừng Khách Mới..." value={form.voucherName} onChange={(e) => setForm({ ...form, voucherName: e.target.value })} required />
            </div>
          </div>

          <div className="u-grid-2">
            <div className="hc-form-group">
              <label className="hc-label">
                Kiểu giảm giá <span className="u-text-error">*</span>
              </label>
              <SelectMenu
                ariaLabel="Kiểu giảm giá"
                icon="bi-percent"
                value={form.discountType}
                onChange={(val) => setForm({ ...form, discountType: val })}
                options={[
                  { value: "PERCENT", label: "Phần trăm (%)" },
                  { value: "FIXED", label: "Số tiền cố định (VNĐ)" },
                ]}
              />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">
                Giá trị giảm <span className="u-text-error">*</span>
                <span style={{ color: "var(--hc-text-muted)", fontWeight: 400, marginLeft: 4 }}>{form.discountType === "PERCENT" || form.discountType === "PERCENTAGE" ? "(1 – 100%)" : "(VNĐ)"}</span>
              </label>
              <input
                type="number"
                className="hc-input"
                min="1"
                max={form.discountType === "PERCENT" || form.discountType === "PERCENTAGE" ? 100 : undefined}
                value={form.discountValue}
                onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                required
              />
            </div>
          </div>

          {(form.discountType === "PERCENT" || form.discountType === "PERCENTAGE") && (
            <div className="hc-form-group">
              <label className="hc-label">
                Giảm tối đa (VNĐ)
                <span style={{ color: "var(--hc-text-muted)", fontWeight: 400, marginLeft: 4 }}>(tùy chọn)</span>
              </label>
              <input
                type="number"
                className="hc-input"
                min="0"
                step="10000"
                placeholder="Để trống = không giới hạn mức giảm tối đa"
                value={form.maxDiscountAmount}
                onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
              />
            </div>
          )}

          <div className="u-grid-2">
            <div className="hc-form-group">
              <label className="hc-label">Đơn tối thiểu (VNĐ)</label>
              <input type="number" className="hc-input" min="0" step="50000" value={form.minOrderAmount} onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })} />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">Giới hạn số lượt dùng</label>
              <input type="number" className="hc-input" min="1" placeholder="Để trống = không giới hạn" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} />
            </div>
          </div>

          <div className="u-grid-2">
            <div className="hc-form-group">
              <label className="hc-label">Ngày bắt đầu</label>
              <DatePicker ariaLabel="Ngày bắt đầu" placeholder="Chọn ngày bắt đầu" value={form.startDate} onChange={(val) => setForm({ ...form, startDate: val })} />
            </div>
            <div className="hc-form-group">
              <label className="hc-label">Ngày kết thúc</label>
              <DatePicker ariaLabel="Ngày kết thúc" placeholder="Chọn ngày kết thúc" value={form.endDate} min={form.startDate} onChange={(val) => setForm({ ...form, endDate: val })} />
            </div>
          </div>
        </form>
      </Modal>
      {confirmModal}
    </div>
  );
}
