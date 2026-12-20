import React, { useCallback, useEffect, useRef, useState } from "react";
import Modal from "../../components/common/Modal";
import useConfirm from "../../components/common/useConfirm";
import SelectMenu from "../../components/common/SelectMenu";
import DatePicker from "../../components/common/DatePicker";
import Paginated from "../../components/common/TablePagination";
import TableCardHeader from "../../components/common/TableCardHeader";
import SearchInput from "../../components/common/SearchInput";
import { apiCall, apiDownloadFile, formatDate, formatDateTime } from "../../services/api";
import { useToast } from "../../contexts/ToastContext";
import "./AdminKnowledgePage.css";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const CATEGORY_OPTIONS = [
  { value: "policy", label: "Chính sách khách sạn" },
  { value: "procedure", label: "Quy trình / SOP" },
  { value: "faq", label: "Câu hỏi thường gặp (FAQ)" },
  { value: "service", label: "Hướng dẫn dịch vụ" },
  { value: "general", label: "Tài liệu chung" },
];

const CATEGORY_FILTER_OPTIONS = [
  { value: "ALL", label: "Tất cả danh mục" },
  ...CATEGORY_OPTIONS,
];

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "PUBLISHED", label: "Đang áp dụng RAG" },
  { value: "DRAFT", label: "Bản nháp" },
  { value: "ARCHIVED", label: "Ngưng áp dụng" },
];

const AUDIENCE_OPTIONS = [
  { value: "guest", label: "Công khai — Nạp vào Chatbot khách" },
  { value: "internal", label: "Nội bộ — Chỉ lưu trữ, không trả lời khách" },
];

const CATEGORY_LABELS = Object.fromEntries(CATEGORY_OPTIONS.map((o) => [o.value, o.label]));

function formatFileSize(bytes) {
  if (!bytes || Number.isNaN(Number(bytes))) return "0 KB";
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function statusBadge(status) {
  switch (status) {
    case "PUBLISHED":
      return { cls: "hc-badge-success", icon: "bi-check-circle-fill", label: "Đang áp dụng" };
    case "DRAFT":
      return { cls: "hc-badge-warning", icon: "bi-pencil-square", label: "Bản nháp" };
    default:
      return { cls: "hc-badge-muted", icon: "bi-archive", label: "Ngưng áp dụng" };
  }
}

function syncBadge(syncStatus) {
  switch (syncStatus) {
    case "SYNCED":
      return { cls: "hc-badge-info", icon: "bi-cloud-check", label: "Đã nạp AI" };
    case "FAILED":
      return { cls: "hc-badge-danger", icon: "bi-exclamation-triangle", label: "Lỗi đồng bộ" };
    case "PENDING":
      return { cls: "hc-badge-warning", icon: "bi-hourglass-split", label: "Chờ đồng bộ" };
    default:
      return { cls: "hc-badge-secondary", icon: "bi-dash-circle", label: "Chưa nạp AI" };
  }
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const INITIAL_UPLOAD_FORM = {
  title: "",
  category: "policy",
  version: "1.0.0",
  audience: "guest",
  description: "",
  effectiveFrom: todayIso(),
  effectiveTo: "",
  publishNow: true,
};

export default function AdminKnowledgePage() {
  const { addToast } = useToast();
  const [confirm, confirmModal] = useConfirm();
  const fileInputRef = useRef(null);
  const editFileInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState({
    stats: {
      totalDocuments: 0,
      publishedDocuments: 0,
      draftDocuments: 0,
      archivedDocuments: 0,
      totalPublishedChunks: 0,
    },
    aiStatus: null,
    documents: [],
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [syncingAll, setSyncingAll] = useState(false);

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState(INITIAL_UPLOAD_FORM);
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [submittingUpload, setSubmittingUpload] = useState(false);

  // Detail & edit modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall("/api/admin/knowledge-documents", { silentError: true });
      if (res && res.success && res.data) {
        setOverview(res.data);
      }
    } catch (err) {
      addToast(err.message || "Không thể tải danh sách tài liệu tri thức AI.", "error");
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    let active = true;
    apiCall("/api/admin/knowledge-documents", { silentError: true })
      .then((res) => {
        if (active && res && res.success && res.data) {
          setOverview(res.data);
        }
      })
      .catch((err) => {
        if (active) addToast(err.message || "Không thể tải danh sách tài liệu tri thức AI.", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [addToast]);

  const validateDocxSelection = (file) => {
    if (!file) return false;
    if (!file.name.toLowerCase().endsWith(".docx")) {
      addToast("Chỉ hỗ trợ tệp Microsoft Word định dạng .docx.", "warning");
      return false;
    }
    if (file.size > MAX_FILE_BYTES) {
      addToast("Tệp .docx vượt quá giới hạn tối đa 5 MB.", "warning");
      return false;
    }
    if (file.size === 0) {
      addToast("Tệp .docx đang trống.", "warning");
      return false;
    }
    return true;
  };

  const handleSelectUploadFile = (file) => {
    if (!validateDocxSelection(file)) return;
    setSelectedFile(file);
    setUploadForm((prev) => {
      if (prev.title.trim()) return prev;
      const derived = file.name.replace(/\.docx$/i, "").replace(/[_-]+/g, " ").trim();
      return { ...prev, title: derived };
    });
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      addToast("Vui lòng chọn tệp .docx trước khi tải lên.", "warning");
      return;
    }
    if (!uploadForm.title.trim()) {
      addToast("Vui lòng nhập tiêu đề tài liệu.", "warning");
      return;
    }
    if (uploadForm.effectiveTo && uploadForm.effectiveTo < uploadForm.effectiveFrom) {
      addToast("Ngày hết hiệu lực không được nhỏ hơn ngày bắt đầu hiệu lực.", "warning");
      return;
    }

    const fd = new FormData();
    fd.append("file", selectedFile);
    fd.append("title", uploadForm.title.trim());
    fd.append("category", uploadForm.category);
    fd.append("version", uploadForm.version.trim() || "1.0.0");
    fd.append("audience", uploadForm.audience);
    if (uploadForm.description.trim()) fd.append("description", uploadForm.description.trim());
    if (uploadForm.effectiveFrom) fd.append("effectiveFrom", uploadForm.effectiveFrom);
    if (uploadForm.effectiveTo) fd.append("effectiveTo", uploadForm.effectiveTo);
    fd.append("publishNow", String(uploadForm.publishNow));

    setSubmittingUpload(true);
    try {
      const res = await apiCall("/api/admin/knowledge-documents", {
        method: "POST",
        body: fd,
      });
      if (res && res.success) {
        addToast(res.message || "Tải lên tài liệu thành công!", "success");
        setUploadOpen(false);
        setSelectedFile(null);
        setUploadForm({ ...INITIAL_UPLOAD_FORM, effectiveFrom: todayIso() });
        await loadOverview();
        if (res.data) {
          setDetailData(res.data);
          setEditMode(false);
        }
      }
    } catch (err) {
      addToast(err.message || "Lỗi khi tải lên tài liệu .docx.", "error");
    } finally {
      setSubmittingUpload(false);
    }
  };

  const openDetail = async (docId) => {
    setDetailLoading(true);
    setEditMode(false);
    setEditFile(null);
    try {
      const res = await apiCall(`/api/admin/knowledge-documents/${docId}`);
      if (res && res.success && res.data) {
        setDetailData(res.data);
      }
    } catch (err) {
      addToast(err.message || "Không thể tải chi tiết tài liệu.", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const startEdit = () => {
    if (!detailData?.document) return;
    const d = detailData.document;
    setEditForm({
      title: d.title || "",
      category: d.category || "policy",
      version: d.version || "1.0.0",
      audience: d.audience || "guest",
      description: d.description || "",
      effectiveFrom: d.effectiveFrom ? String(d.effectiveFrom).slice(0, 10) : todayIso(),
      effectiveTo: d.effectiveTo ? String(d.effectiveTo).slice(0, 10) : "",
    });
    setEditFile(null);
    setEditMode(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!detailData?.document || !editForm) return;
    if (!editForm.title.trim()) {
      addToast("Tiêu đề tài liệu không được để trống.", "warning");
      return;
    }
    if (editForm.effectiveTo && editForm.effectiveTo < editForm.effectiveFrom) {
      addToast("Ngày hết hiệu lực không được nhỏ hơn ngày bắt đầu.", "warning");
      return;
    }

    const fd = new FormData();
    if (editFile) fd.append("file", editFile);
    fd.append("title", editForm.title.trim());
    fd.append("category", editForm.category);
    fd.append("version", editForm.version.trim() || "1.0.0");
    fd.append("audience", editForm.audience);
    fd.append("description", editForm.description.trim());
    if (editForm.effectiveFrom) fd.append("effectiveFrom", editForm.effectiveFrom);
    if (editForm.effectiveTo) fd.append("effectiveTo", editForm.effectiveTo);

    setSavingEdit(true);
    try {
      const res = await apiCall(`/api/admin/knowledge-documents/${detailData.document.documentId}`, {
        method: "PUT",
        body: fd,
      });
      if (res && res.success) {
        addToast("Đã cập nhật tài liệu thành công!", "success");
        setDetailData(res.data);
        setEditMode(false);
        setEditFile(null);
        loadOverview();
      }
    } catch (err) {
      addToast(err.message || "Lỗi khi cập nhật tài liệu.", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePublish = async (doc) => {
    try {
      const res = await apiCall(`/api/admin/knowledge-documents/${doc.documentId}/publish`, {
        method: "PATCH",
      });
      if (res && res.success) {
        addToast(res.message || "Đã xuất bản tài liệu vào AI RAG!", "success");
        if (detailData?.document?.documentId === doc.documentId) {
          setDetailData(res.data);
        }
        loadOverview();
      }
    } catch (err) {
      addToast(err.message || "Không thể xuất bản tài liệu.", "error");
    }
  };

  const handleArchive = async (doc) => {
    const ok = await confirm({
      title: "Ngưng áp dụng tài liệu RAG",
      message: `Tài liệu "${doc.title}" sẽ được gỡ ngay khỏi bộ nhớ tìm kiếm của Trợ lý AI (tệp gốc vẫn được lưu trữ để bật lại sau).`,
      confirmLabel: "Ngưng áp dụng",
    });
    if (!ok) return;
    try {
      const res = await apiCall(`/api/admin/knowledge-documents/${doc.documentId}/archive`, {
        method: "PATCH",
      });
      if (res && res.success) {
        addToast(res.message || "Đã ngừng áp dụng tài liệu.", "info");
        if (detailData?.document?.documentId === doc.documentId) {
          setDetailData(res.data);
        }
        loadOverview();
      }
    } catch (err) {
      addToast(err.message || "Không thể ngưng áp dụng tài liệu.", "error");
    }
  };

  const handleDelete = async (doc) => {
    const ok = await confirm({
      title: "Xóa vĩnh viễn tài liệu",
      message: `Bạn có chắc muốn xóa tài liệu "${doc.title}" (${doc.originalFileName})? Tài liệu sẽ bị gỡ khỏi cả AI RAG và hệ thống lưu trữ.`,
      confirmLabel: "Xóa vĩnh viễn",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await apiCall(`/api/admin/knowledge-documents/${doc.documentId}`, {
        method: "DELETE",
      });
      if (res && res.success) {
        addToast("Đã xóa tài liệu thành công.", "success");
        if (detailData?.document?.documentId === doc.documentId) {
          setDetailData(null);
        }
        loadOverview();
      }
    } catch (err) {
      addToast(err.message || "Không thể xóa tài liệu.", "error");
    }
  };

  const handleDownload = async (doc) => {
    try {
      await apiDownloadFile(
        `/api/admin/knowledge-documents/${doc.documentId}/download`,
        doc.originalFileName || `${doc.docCode}.docx`
      );
    } catch (err) {
      addToast(err.message || "Không thể tải tệp gốc.", "error");
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await apiCall("/api/admin/knowledge-documents/sync-all", { method: "POST" });
      if (res && res.success) {
        addToast(res.message || "Đã đồng bộ toàn bộ tài liệu sang AI RAG!", "success");
        loadOverview();
      }
    } catch (err) {
      addToast(err.message || "Đồng bộ sang AI Service thất bại.", "error");
    } finally {
      setSyncingAll(false);
    }
  };

  const docs = overview.documents || [];
  const filteredDocs = docs.filter((d) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !`${d.title || ""} ${d.docCode || ""} ${d.originalFileName || ""} ${d.description || ""}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
    if (categoryFilter !== "ALL" && d.category !== categoryFilter) return false;
    return true;
  });

  const aiStatus = overview.aiStatus;
  const aiDotClass = !aiStatus?.configured
    ? "unconfigured"
    : aiStatus.reachable
      ? "online"
      : "offline";

  return (
    <div className="ops-page">
      <div className="hc-page-title u-bar">
        <div>
          <h2>Tài Liệu Tri Thức AI (Word .docx)</h2>
          <p>
            Tải lên chính sách, quy trình và FAQ dạng Word (.docx) để cập nhật trực tiếp vào RAG của Trợ lý AI mà không cần sửa mã nguồn
          </p>
        </div>

        <div className="kb-header-actions">
          <button
            type="button"
            className="hc-btn hc-btn-outline"
            onClick={handleSyncAll}
            disabled={syncingAll}
            title="Đồng bộ lại toàn bộ tài liệu đang áp dụng sang AI Service"
          >
            <i className={`bi ${syncingAll ? "bi-arrow-repeat" : "bi-cloud-arrow-up"}`}></i>{" "}
            {syncingAll ? "Đang đồng bộ..." : "Đồng bộ AI"}
          </button>
          <button
            type="button"
            className="hc-btn hc-btn-primary"
            onClick={() => {
              setSelectedFile(null);
              setUploadForm({ ...INITIAL_UPLOAD_FORM, effectiveFrom: todayIso() });
              setUploadOpen(true);
            }}
          >
            <i className="bi bi-file-earmark-plus"></i> Thêm tài liệu (.docx)
          </button>
        </div>
      </div>

      <div className="kb-info-banner">
        <i className="bi bi-info-circle-fill" style={{ fontSize: 16, marginTop: 1 }}></i>
        <div>
          <strong>Cơ chế RAG 2 tầng an toàn:</strong> 14 chính sách cốt lõi (giờ nhận/trả phòng, cọc 30%, công thức hủy phòng...) tiếp tục được bảo vệ bởi Verification Gate. Mọi tài liệu Word (.docx) bạn xuất bản ở phạm vi <strong>Công khai</strong> tại đây sẽ được tách đoạn giữ nguyên đề mục &amp; bảng biểu và tự động cập nhật vào Chatbot ngay lập tức (hot-reload).
        </div>
      </div>

      <div className="kb-kpi-grid">
        <div className="kb-kpi-card">
          <div className="kb-kpi-label">
            <i className="bi bi-files"></i> Tổng tài liệu
          </div>
          <div className="kb-kpi-value">{overview.stats?.totalDocuments ?? 0}</div>
          <div className="kb-kpi-sub">
            {overview.stats?.draftDocuments ?? 0} bản nháp · {overview.stats?.archivedDocuments ?? 0} ngưng áp dụng
          </div>
        </div>

        <div className="kb-kpi-card">
          <div className="kb-kpi-label">
            <i className="bi bi-check2-circle"></i> Đang áp dụng RAG
          </div>
          <div className="kb-kpi-value">{overview.stats?.publishedDocuments ?? 0}</div>
          <div className="kb-kpi-sub">Các tài liệu đã duyệt &amp; đang hiệu lực</div>
        </div>

        <div className="kb-kpi-card">
          <div className="kb-kpi-label">
            <i className="bi bi-card-text"></i> Đoạn tri thức (Chunks)
          </div>
          <div className="kb-kpi-value">{overview.stats?.totalPublishedChunks ?? 0}</div>
          <div className="kb-kpi-sub">Tách tự động theo đề mục, bước &amp; bảng</div>
        </div>

        <div className="kb-kpi-card">
          <div className="kb-kpi-label">
            <i className="bi bi-cpu"></i> Trạng thái AI Service
          </div>
          <div className="kb-ai-pill" style={{ marginTop: 4 }}>
            <span className={`kb-ai-dot ${aiDotClass}`}></span>
            {!aiStatus?.configured
              ? "Chưa bật cấu hình"
              : aiStatus.reachable
                ? `Trực tuyến (${aiStatus.indexedDocumentCount} tài liệu)`
                : "Mất kết nối"}
          </div>
          <div className="kb-kpi-sub">
            {aiStatus?.reachable
              ? `${aiStatus.indexedChunkCount} chunks trong FTS5 · Rev #${aiStatus.revision}`
              : aiStatus?.message || "Đang kiểm tra kết nối..."}
          </div>
        </div>
      </div>

      <div className="hc-card">
        <TableCardHeader onRefresh={loadOverview} loading={loading}>
          <SearchInput
            type="search"
            wrapClassName="tc-grow"
            placeholder="Tìm theo tiêu đề, mã tài liệu, tên tệp .docx..."
            aria-label="Tìm tài liệu"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div>
            <SelectMenu
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={CATEGORY_FILTER_OPTIONS}
              ariaLabel="Lọc danh mục"
              icon="bi-tag"
            />
          </div>
          <div>
            <SelectMenu
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_FILTER_OPTIONS}
              ariaLabel="Lọc trạng thái"
              icon="bi-funnel"
            />
          </div>
        </TableCardHeader>

        <div className="hc-card-body flush u-scroll-x">
          {loading ? (
            <div className="hc-loading-spinner">
              <div className="hc-spinner"></div>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="hc-empty-state">
              <i className="bi bi-file-earmark-word"></i>
              <p>
                {docs.length === 0
                  ? 'Chưa có tài liệu Word (.docx) nào. Nhấn "Thêm tài liệu (.docx)" để nạp chính sách mới vào RAG.'
                  : "Không tìm thấy tài liệu nào phù hợp với bộ lọc."}
              </p>
            </div>
          ) : (
            <Paginated items={filteredDocs}>
              {(pageRows, pager) => (
                <>
                  <table className="hc-table">
                    <thead>
                      <tr>
                        <th>Tài liệu</th>
                        <th>Danh mục &amp; Phạm vi</th>
                        <th>Phiên bản / Hiệu lực</th>
                        <th>Chunks</th>
                        <th>Trạng thái</th>
                        <th>Đồng bộ AI</th>
                        <th className="col-actions">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((doc) => {
                        const st = statusBadge(doc.status);
                        const sy = syncBadge(doc.aiSyncStatus);
                        return (
                          <tr
                            key={doc.documentId}
                            className="row-clickable"
                            tabIndex={0}
                            onClick={() => openDetail(doc.documentId)}
                            onKeyDown={(e) => {
                              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                openDetail(doc.documentId);
                              }
                            }}
                          >
                            <td>
                              <div className="kb-doc-title-cell">
                                <strong>{doc.title}</strong>
                                <div className="kb-doc-meta-line">
                                  <span className="kb-code-chip">{doc.docCode}</span>
                                  <span>
                                    <i className="bi bi-file-earmark-word"></i> {doc.originalFileName} ({formatFileSize(doc.fileSizeBytes)})
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                <span className="hc-badge hc-badge-secondary u-fs-11">
                                  {CATEGORY_LABELS[doc.category] || doc.category}
                                </span>
                                <span
                                  className={`hc-badge u-fs-11 ${
                                    doc.audience === "guest" ? "hc-badge-info" : "hc-badge-muted"
                                  }`}
                                >
                                  <i className={`bi ${doc.audience === "guest" ? "bi-globe" : "bi-lock"}`}></i>{" "}
                                  {doc.audience === "guest" ? "Chatbot khách" : "Nội bộ"}
                                </span>
                              </div>
                            </td>
                            <td style={{ fontSize: 13 }}>
                              <div>
                                <strong>v{doc.version}</strong>
                              </div>
                              <div style={{ color: "var(--hc-text-secondary)", fontSize: 12 }}>
                                {formatDate(doc.effectiveFrom)} → {doc.effectiveTo ? formatDate(doc.effectiveTo) : "Vô thời hạn"}
                              </div>
                            </td>
                            <td>
                              <strong>{doc.chunkCount ?? 0}</strong> đoạn
                            </td>
                            <td>
                              <span className={`hc-badge ${st.cls}`}>
                                <i className={`bi ${st.icon}`}></i> {st.label}
                              </span>
                            </td>
                            <td>
                              <span
                                className={`hc-badge ${sy.cls}`}
                                title={doc.aiSyncError || (doc.aiSyncedAt ? `Đồng bộ lúc ${formatDateTime(doc.aiSyncedAt)}` : "")}
                              >
                                <i className={`bi ${sy.icon}`}></i> {sy.label}
                              </span>
                            </td>
                            <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <button
                                  type="button"
                                  className="hc-btn hc-btn-outline hc-btn-sm"
                                  title="Xem trước đoạn trích (Chunks)"
                                  onClick={() => openDetail(doc.documentId)}
                                >
                                  <i className="bi bi-eye"></i>
                                </button>
                                {doc.status === "PUBLISHED" ? (
                                  <button
                                    type="button"
                                    className="hc-btn hc-btn-outline hc-btn-sm"
                                    title="Ngưng áp dụng khỏi RAG"
                                    onClick={() => handleArchive(doc)}
                                  >
                                    <i className="bi bi-pause-circle"></i>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="hc-btn hc-btn-primary hc-btn-sm"
                                    title="Xuất bản vào AI RAG"
                                    onClick={() => handlePublish(doc)}
                                  >
                                    <i className="bi bi-rocket-takeoff"></i>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="hc-btn hc-btn-outline hc-btn-sm"
                                  title="Tải tệp .docx gốc"
                                  onClick={() => handleDownload(doc)}
                                >
                                  <i className="bi bi-download"></i>
                                </button>
                                <button
                                  type="button"
                                  className="hc-btn hc-btn-outline hc-btn-sm"
                                  title="Xóa tài liệu"
                                  onClick={() => handleDelete(doc)}
                                >
                                  <i className="bi bi-trash"></i>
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

      {/* Upload Modal */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => !submittingUpload && setUploadOpen(false)}
        title="Thêm tài liệu chính sách mới (.docx)"
        subtitle="Tự động tách đoạn theo đề mục & bảng biểu để nạp vào Trợ lý AI"
        icon="bi-file-earmark-word"
        maxWidth="720px"
      >
        <form onSubmit={handleUploadSubmit}>
          <div
            className={`kb-dropzone ${dragging ? "dragging" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = e.dataTransfer?.files?.[0];
              if (dropped) handleSelectUploadFile(dropped);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSelectUploadFile(f);
                e.target.value = "";
              }}
            />
            <div className="kb-dropzone-icon">
              <i className="bi bi-file-earmark-word"></i>
            </div>
            <div>
              <strong>Kéo thả tệp Word (.docx) vào đây</strong> hoặc bấm để chọn từ máy
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
              Hỗ trợ tiêu đề, đánh số bước, gạch đầu dòng và bảng biểu · Tối đa 5 MB
            </div>
            {selectedFile && (
              <div className="kb-dropzone-file">
                <i className="bi bi-check-circle-fill"></i>
                <span>
                  {selectedFile.name} ({formatFileSize(selectedFile.size)})
                </span>
              </div>
            )}
          </div>

          <div className="kb-form-grid" style={{ marginTop: 16 }}>
            <div className="hc-form-group kb-form-full">
              <label className="hc-label">Tiêu đề tài liệu *</label>
              <input
                type="text"
                className="hc-input"
                placeholder="Ví dụ: Quy trình hủy đặt phòng cho khách có đảm bảo"
                value={uploadForm.title}
                onChange={(e) => setUploadForm((f) => ({ ...f, title: e.target.value }))}
                required
              />
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Danh mục</label>
              <SelectMenu
                value={uploadForm.category}
                onChange={(v) => setUploadForm((f) => ({ ...f, category: v }))}
                options={CATEGORY_OPTIONS}
                ariaLabel="Danh mục tài liệu"
              />
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Phiên bản</label>
              <input
                type="text"
                className="hc-input"
                placeholder="1.0.0"
                value={uploadForm.version}
                onChange={(e) => setUploadForm((f) => ({ ...f, version: e.target.value }))}
              />
            </div>

            <div className="hc-form-group kb-form-full">
              <label className="hc-label">Phạm vi áp dụng</label>
              <SelectMenu
                value={uploadForm.audience}
                onChange={(v) => setUploadForm((f) => ({ ...f, audience: v }))}
                options={AUDIENCE_OPTIONS}
                ariaLabel="Phạm vi áp dụng"
              />
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Hiệu lực từ ngày *</label>
              <DatePicker
                value={uploadForm.effectiveFrom}
                onChange={(v) => setUploadForm((f) => ({ ...f, effectiveFrom: v }))}
              />
            </div>

            <div className="hc-form-group">
              <label className="hc-label">Hết hiệu lực (để trống nếu vô thời hạn)</label>
              <DatePicker
                value={uploadForm.effectiveTo}
                onChange={(v) => setUploadForm((f) => ({ ...f, effectiveTo: v }))}
              />
            </div>

            <div className="hc-form-group kb-form-full">
              <label className="hc-label">Ghi chú mô tả (tùy chọn)</label>
              <textarea
                className="hc-input"
                rows={2}
                placeholder="Tóm tắt phạm vi hoặc ghi chú cập nhật..."
                value={uploadForm.description}
                onChange={(e) => setUploadForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>

            <div className="kb-form-full">
              <label className="kb-checkbox-row">
                <input
                  type="checkbox"
                  checked={uploadForm.publishNow}
                  onChange={(e) => setUploadForm((f) => ({ ...f, publishNow: e.target.checked }))}
                />
                <span>
                  <strong>Xuất bản ngay vào AI RAG sau khi tải lên</strong>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    Bỏ chọn nếu bạn muốn lưu ở trạng thái <em>Bản nháp</em> để xem trước các đoạn trích (chunks) trước khi duyệt.
                  </div>
                </span>
              </label>
            </div>
          </div>

          <div className="hc-modal-footer" style={{ marginTop: 18 }}>
            <button
              type="button"
              className="hc-btn hc-btn-outline"
              onClick={() => setUploadOpen(false)}
              disabled={submittingUpload}
            >
              Hủy
            </button>
            <button type="submit" className="hc-btn hc-btn-primary" disabled={submittingUpload}>
              <i className="bi bi-cloud-upload"></i>{" "}
              {submittingUpload ? "Đang xử lý & tách đoạn..." : "Tải lên tài liệu"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail & Chunk Preview Modal */}
      <Modal
        isOpen={Boolean(detailData) || detailLoading}
        onClose={() => {
          setDetailData(null);
          setEditMode(false);
        }}
        title={
          detailLoading
            ? "Đang tải chi tiết tài liệu..."
            : editMode
              ? `Chỉnh sửa: ${detailData?.document?.title || ""}`
              : detailData?.document?.title || "Chi tiết tài liệu"
        }
        icon="bi-file-earmark-text"
        maxWidth="780px"
      >
        {detailLoading ? (
          <div className="hc-loading-spinner">
            <div className="hc-spinner"></div>
          </div>
        ) : detailData?.document && editMode && editForm ? (
          <form onSubmit={handleSaveEdit}>
            <div className="kb-form-grid">
              <div className="hc-form-group kb-form-full">
                <label className="hc-label">Tiêu đề *</label>
                <input
                  type="text"
                  className="hc-input"
                  value={editForm.title}
                  onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
              </div>

              <div className="hc-form-group">
                <label className="hc-label">Danh mục</label>
                <SelectMenu
                  value={editForm.category}
                  onChange={(v) => setEditForm((f) => ({ ...f, category: v }))}
                  options={CATEGORY_OPTIONS}
                  ariaLabel="Danh mục"
                />
              </div>

              <div className="hc-form-group">
                <label className="hc-label">Phiên bản</label>
                <input
                  type="text"
                  className="hc-input"
                  value={editForm.version}
                  onChange={(e) => setEditForm((f) => ({ ...f, version: e.target.value }))}
                />
              </div>

              <div className="hc-form-group kb-form-full">
                <label className="hc-label">Phạm vi áp dụng</label>
                <SelectMenu
                  value={editForm.audience}
                  onChange={(v) => setEditForm((f) => ({ ...f, audience: v }))}
                  options={AUDIENCE_OPTIONS}
                  ariaLabel="Phạm vi áp dụng"
                />
              </div>

              <div className="hc-form-group">
                <label className="hc-label">Hiệu lực từ ngày</label>
                <DatePicker
                  value={editForm.effectiveFrom}
                  onChange={(v) => setEditForm((f) => ({ ...f, effectiveFrom: v }))}
                />
              </div>

              <div className="hc-form-group">
                <label className="hc-label">Hết hiệu lực</label>
                <DatePicker
                  value={editForm.effectiveTo}
                  onChange={(v) => setEditForm((f) => ({ ...f, effectiveTo: v }))}
                />
              </div>

              <div className="hc-form-group kb-form-full">
                <label className="hc-label">Ghi chú mô tả</label>
                <textarea
                  className="hc-input"
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>

              <div className="hc-form-group kb-form-full">
                <label className="hc-label">Thay thế tệp .docx (tùy chọn)</label>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    ref={editFileInputRef}
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && validateDocxSelection(f)) setEditFile(f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="hc-btn hc-btn-outline hc-btn-sm"
                    onClick={() => editFileInputRef.current?.click()}
                  >
                    <i className="bi bi-file-earmark-arrow-up"></i> Chọn tệp .docx mới
                  </button>
                  <span style={{ fontSize: 13, color: "#475569" }}>
                    {editFile
                      ? `${editFile.name} (${formatFileSize(editFile.size)})`
                      : `Giữ nguyên tệp hiện tại: ${detailData.document.originalFileName}`}
                  </span>
                </div>
              </div>
            </div>

            <div className="hc-modal-footer" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="hc-btn hc-btn-outline"
                onClick={() => setEditMode(false)}
                disabled={savingEdit}
              >
                Quay lại
              </button>
              <button type="submit" className="hc-btn hc-btn-primary" disabled={savingEdit}>
                {savingEdit ? "Đang lưu & đồng bộ..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        ) : detailData?.document ? (
          <div>
            {detailData.document.aiSyncError && (
              <div className="kb-sync-alert">
                <strong>Cảnh báo đồng bộ AI:</strong> {detailData.document.aiSyncError}
              </div>
            )}

            <div className="kb-detail-meta">
              <div className="kb-detail-meta-item">
                <span>Mã tài liệu</span>
                <code>{detailData.document.docCode}</code>
              </div>
              <div className="kb-detail-meta-item">
                <span>Tệp gốc (.docx)</span>
                <strong>
                  {detailData.document.originalFileName} ({formatFileSize(detailData.document.fileSizeBytes)})
                </strong>
              </div>
              <div className="kb-detail-meta-item">
                <span>Danh mục / Phạm vi</span>
                <strong>
                  {CATEGORY_LABELS[detailData.document.category] || detailData.document.category} ·{" "}
                  {detailData.document.audience === "guest" ? "Chatbot khách" : "Nội bộ"}
                </strong>
              </div>
              <div className="kb-detail-meta-item">
                <span>Phiên bản &amp; Hiệu lực</span>
                <strong>
                  v{detailData.document.version} ({formatDate(detailData.document.effectiveFrom)} →{" "}
                  {detailData.document.effectiveTo ? formatDate(detailData.document.effectiveTo) : "Vô thời hạn"})
                </strong>
              </div>
              <div className="kb-detail-meta-item">
                <span>Người duyệt / Đồng bộ gần nhất</span>
                <strong>
                  {detailData.document.approvedBy || "Chưa duyệt"} ·{" "}
                  {detailData.document.aiSyncedAt ? formatDateTime(detailData.document.aiSyncedAt) : "Chưa đồng bộ"}
                </strong>
              </div>
              <div className="kb-detail-meta-item">
                <span>SHA-256 tệp</span>
                <code>{String(detailData.document.contentSha256 || "").slice(0, 16)}…</code>
              </div>
            </div>

            {detailData.document.description && (
              <p style={{ fontSize: 13, color: "#475569", marginBottom: 14 }}>
                <strong>Mô tả:</strong> {detailData.document.description}
              </p>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 14 }}>
                Xem trước các đoạn tri thức đã tách ({(detailData.chunks || []).length} đoạn ·{" "}
                {detailData.document.totalChars ?? 0} ký tự)
              </strong>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="hc-btn hc-btn-outline hc-btn-sm"
                  onClick={() => handleDownload(detailData.document)}
                >
                  <i className="bi bi-download"></i> Tải .docx
                </button>
                <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={startEdit}>
                  <i className="bi bi-pencil"></i> Sửa / Thay tệp
                </button>
                {detailData.document.status === "PUBLISHED" ? (
                  <button
                    type="button"
                    className="hc-btn hc-btn-outline hc-btn-sm"
                    onClick={() => handleArchive(detailData.document)}
                  >
                    <i className="bi bi-pause-circle"></i> Ngưng áp dụng
                  </button>
                ) : (
                  <button
                    type="button"
                    className="hc-btn hc-btn-primary hc-btn-sm"
                    onClick={() => handlePublish(detailData.document)}
                  >
                    <i className="bi bi-rocket-takeoff"></i> Xuất bản vào RAG
                  </button>
                )}
              </div>
            </div>

            {(detailData.chunks || []).length === 0 ? (
              <div className="hc-empty-state" style={{ padding: "24px 12px" }}>
                <i className="bi bi-file-earmark-text"></i>
                <p>
                  Chưa có dữ liệu tách đoạn (hãy bật AI Service và nhấn <strong>Xuất bản vào RAG</strong> hoặc{" "}
                  <strong>Đồng bộ AI</strong> để tách đoạn tự động).
                </p>
              </div>
            ) : (
              <div className="kb-chunk-list">
                {detailData.chunks.map((chunk, idx) => (
                  <div key={chunk.chunkId || idx} className="kb-chunk-card">
                    <div className="kb-chunk-header">
                      <div>
                        <span className="kb-code-chip" style={{ marginRight: 8 }}>
                          {chunk.sectionId}
                        </span>
                        <strong>{chunk.heading}</strong>
                      </div>
                      <span style={{ color: "#64748b" }}>{chunk.charCount} ký tự</span>
                    </div>
                    <pre className="kb-chunk-body">{chunk.excerpt}</pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {confirmModal}
    </div>
  );
}
