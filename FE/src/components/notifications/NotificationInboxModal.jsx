import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../../contexts/useNotifications";
import { useToast } from "../../contexts/ToastContext";
import { formatDateTime } from "../../services/api";
import "../../pages/notifications/NotificationInboxPage.css";
import "./NotificationInboxModal.css";

const PAGE_SIZE = 6; // latest 6 first, "Tải thêm" loads 6 more each time

function destinationFor(item) {
  const query = item.targetId == null ? "" : `?targetId=${encodeURIComponent(item.targetId)}`;
  switch (item.type) {
    case "MAINTENANCE":
      return `/staff/maintenance${query}`;
    case "CLEANING":
      return `/staff/rooms?status=CLEANING${item.targetId == null ? "" : `&targetId=${encodeURIComponent(item.targetId)}`}`;
    case "SERVICE_REQUEST":
      return `/staff/requests${query}`;
    case "BOOKING":
      return `/guest/bookings${query}`;
    default:
      return null;
  }
}

/**
 * Notification inbox as a modal (bottom sheet on phones). Mount it only while open.
 * Rendered into document.body: the navbars use backdrop-filter, which would otherwise become the
 * containing block of the fixed overlay and clip the modal to the header bar.
 */
export default function NotificationInboxModal({ onClose }) {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const { unreadCount, notificationRevision, getInbox, markRead, markAllRead } = useNotifications();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (pageNumber, append) => {
      try {
        const data = await getInbox(pageNumber, PAGE_SIZE);
        const rows = data?.content || [];
        setItems((current) => (append ? [...current, ...rows] : rows));
        setPage(data?.page?.number ?? pageNumber);
        setTotalPages(data?.page?.totalPages ?? 0);
      } catch (error) {
        addToast(error.message || "Không thể tải thông báo.", "error");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [getInbox, addToast],
  );

  // first page on open, and again whenever a new notification arrives
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) load(0, false);
    });
    return () => {
      active = false;
    };
  }, [load, notificationRevision]);

  const open = async (item) => {
    if (!item.isRead) {
      try {
        await markRead(item.id);
      } catch (error) {
        addToast(error.message || "Không thể đánh dấu đã đọc.", "error");
      }
    }
    const destination = destinationFor(item);
    if (destination) {
      onClose();
      navigate(destination);
    }
  };

  const markEverythingRead = async () => {
    try {
      await markAllRead();
    } catch (error) {
      addToast(error.message || "Không thể cập nhật thông báo.", "error");
    }
  };

  const loadMore = () => {
    setLoadingMore(true);
    load(page + 1, true);
  };

  // Esc closes, page behind stops scrolling, focus lands on the close button
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return createPortal(
    <div
      className="hc-modal-overlay nim-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="hc-modal nim-panel" role="dialog" aria-modal="true" aria-labelledby="nim-title">
        <span className="nim-handle" aria-hidden="true" />
        <header className="nim-head">
          <span className="nim-head-icon">
            <i className="bi bi-bell-fill" aria-hidden="true" />
          </span>
          <div className="nim-head-copy">
            <h2 id="nim-title">Thông báo</h2>
            <p>{unreadCount ? `${unreadCount} thông báo chưa đọc` : "Bạn đã xem hết thông báo."}</p>
          </div>
          <button type="button" ref={closeRef} className="nim-close" onClick={onClose} aria-label="Đóng">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </header>

        <div className="nim-body">
          {loading ? (
            <div className="nim-state" role="status">
              <span className="nim-spinner" aria-hidden="true" />
              Đang tải thông báo…
            </div>
          ) : items.length === 0 ? (
            <div className="nim-state">
              <span className="nim-empty-icon">
                <i className="bi bi-bell" aria-hidden="true" />
              </span>
              <strong>Chưa có thông báo nào</strong>
              <span>Cập nhật về đặt phòng và dịch vụ của bạn sẽ xuất hiện tại đây.</span>
            </div>
          ) : (
            <>
              <div className="notification-inbox-list">
                {items.map((item) => {
                  const visual = visualFor(item);
                  return (
                    <button type="button" key={item.id} className={`notification-inbox-item ${item.isRead ? "is-read" : "is-unread"}`} onClick={() => open(item)}>
                      <span className={`notification-inbox-icon is-${visual.tone}`}>
                        <i className={`bi ${visual.icon}`} aria-hidden="true" />
                      </span>

                      <span className="notification-inbox-copy">
                        <span className="notification-inbox-top">
                          <strong className="notification-inbox-title">{item.title}</strong>
                          <span className="notification-inbox-meta">
                            <time>{formatDateTime(item.createdAt)}</time>
                            {!item.isRead && <span className="notification-unread-dot" aria-label="Chưa đọc" />}
                          </span>
                        </span>

                        {item.body && <span className="notification-inbox-body">{item.body}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
              {page + 1 < totalPages && (
                <div className="nim-more">
                  <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? "Đang tải…" : "Tải thêm"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {unreadCount > 0 && (
          <footer className="nim-foot">
            <button type="button" className="hc-btn hc-btn-outline" onClick={markEverythingRead}>
              <i className="bi bi-check2-all" aria-hidden="true" /> Đánh dấu tất cả đã đọc
            </button>
          </footer>
        )}
      </section>
    </div>,
    document.body,
  );
}

// Add this helper near destinationFor(item)
function visualFor(item) {
  switch (item.type) {
    case "CLEANING":
      return { icon: "bi-stars", tone: "cleaning" };
    case "MAINTENANCE":
      return { icon: "bi-tools", tone: "maintenance" };
    case "SERVICE_REQUEST":
      return { icon: "bi-concierge-bell", tone: "service" };
    case "BOOKING":
      return { icon: "bi-calendar-check", tone: "booking" };
    default:
      return {
        icon: item.isRead ? "bi-bell" : "bi-bell-fill",
        tone: "default",
      };
  }
}
