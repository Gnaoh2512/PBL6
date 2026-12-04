import { useState } from "react";
import { useNotifications } from "../../contexts/useNotifications";
import NotificationInboxModal from "./NotificationInboxModal";
import "../../pages/notifications/NotificationInboxPage.css";

export default function NotificationLink({ className = "" }) {
  const { unreadCount } = useNotifications();
  const [open, setOpen] = useState(false);
  const label = unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo";
  return (
    <>
      <button type="button" className={`notification-link ${className}`} onClick={() => setOpen(true)} aria-label={label} title={label} aria-haspopup="dialog">
        <i className="bi bi-bell" aria-hidden="true" />
        {unreadCount > 0 && <span className="notification-link-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
      {open && <NotificationInboxModal onClose={() => setOpen(false)} />}
    </>
  );
}
