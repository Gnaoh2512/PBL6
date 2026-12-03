import React from "react";
import Modal from "./Modal";

/**
 * Warning modal shown before any destructive / restrictive action.
 *
 * Props:
 *  - isOpen, onClose, onConfirm
 *  - title        modal title
 *  - message      main warning sentence
 *  - children     optional extra details (list of consequences, ...)
 *  - confirmLabel label of the confirm button (default "Xác nhận")
 *  - cancelLabel  label of the cancel button (default "Hủy")
 *  - busy         disables the buttons and shows "Đang xử lý…"
 */
export default function ConfirmModal({ isOpen, onClose, onConfirm, title = "Xác nhận thao tác", message, children, confirmLabel = "Xác nhận", cancelLabel = "Hủy", busy = false }) {
  return (
    <Modal isOpen={isOpen} onClose={busy ? () => {} : onClose} title={title} subtitle="Vui lòng kiểm tra kỹ trước khi tiếp tục" icon="bi-exclamation-triangle" accent="#dc2626" maxWidth="480px">
      <div className="u-col-16">
        <div className="hc-alert hc-alert-error" role="alert">
          {message}
          {children}
        </div>
        <div className="u-modal-actions">
          <button type="button" className="hc-btn hc-btn-outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className="hc-btn hc-btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? "Đang xử lý…" : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
