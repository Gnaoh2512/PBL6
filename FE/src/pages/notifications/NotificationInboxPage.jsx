import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../contexts/useNotifications';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime } from '../../services/api';
import { notificationVisual } from '../../components/notifications/notificationVisual';
import './NotificationInboxPage.css';

const PAGE_SIZE = 20;

function destinationFor(item) {
  const query = item.targetId == null ? '' : `?targetId=${encodeURIComponent(item.targetId)}`;
  switch (item.type) {
    case 'MAINTENANCE': return `/staff/maintenance${query}`;
    case 'CLEANING': return `/staff/rooms?status=CLEANING${item.targetId == null ? '' : `&targetId=${encodeURIComponent(item.targetId)}`}`;
    case 'SERVICE_REQUEST': return `/staff/requests${query}`;
    case 'BOOKING': return `/guest/bookings${query}`;
    default: return null;
  }
}

export default function NotificationInboxPage() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const { unreadCount, notificationRevision, getInbox, markRead, markAllRead } = useNotifications();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (pageNumber) => {
    try {
      const data = await getInbox(pageNumber, PAGE_SIZE);
      setItems(data?.content || []);
      setPage(data?.page?.number ?? pageNumber);
      setTotalPages(data?.page?.totalPages ?? 0);
    } catch (error) {
      addToast(error.message || 'Could not load notifications.', 'error');
    } finally {
      // Async request completion synchronizes the loading indicator with REST state.
      // oxlint-disable-next-line react(set-state-in-effect)
      setLoading(false);
    }
  }, [getInbox, addToast]);

  // Let the effect start its asynchronous fetch after React finishes this render.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) load(page); });
    return () => { active = false; };
  }, [load, page, notificationRevision]);

  const open = async (item) => {
    if (!item.isRead) {
      try { await markRead(item.id); }
      catch (error) { addToast(error.message || 'Could not mark notification as read.', 'error'); }
    }
    const destination = destinationFor(item);
    if (destination) navigate(destination);
  };

  const markEverythingRead = async () => {
    try { await markAllRead(); }
    catch (error) { addToast(error.message || 'Could not mark notifications as read.', 'error'); }
  };

  return (
    <main className="notification-inbox-page">
      <header className="notification-inbox-header">
        <Link to="/" aria-label="Back to hotel home"><i className="bi bi-arrow-left" /> Hotel home</Link>
        <span><i className="bi bi-bell" /> Notification inbox</span>
      </header>
      <section className="notification-inbox-card">
        <div className="notification-inbox-title">
          <div>
            <p className="notification-inbox-eyebrow">YOUR UPDATES</p>
            <h1>Notifications</h1>
            <p>{unreadCount ? `${unreadCount} unread` : 'You are all caught up.'}</p>
          </div>
          {unreadCount > 0 && <button type="button" className="notification-mark-all" onClick={markEverythingRead}>Mark all as read</button>}
        </div>

        {loading ? <div className="notification-inbox-state" role="status">Loading notifications…</div>
          : items.length === 0 ? <div className="notification-inbox-state">No notifications yet.</div>
            : <div className="notification-inbox-list">
              {items.map((item) => {
                const visual = notificationVisual(item);
                return (
                <button type="button" key={item.id} className={`notification-inbox-item ${item.isRead ? 'is-read' : 'is-unread'}`} onClick={() => open(item)}>
                  <span className={`notification-inbox-icon is-${visual.tone}`}><i className={`bi ${visual.icon}`} /></span>
                  <span className="notification-inbox-copy">
                    <strong>{item.title}</strong>
                    {item.body && <span>{item.body}</span>}
                    <time>{formatDateTime(item.createdAt)}</time>
                  </span>
                  {!item.isRead && <span className="notification-unread-dot" aria-label="Unread" />}
                </button>
                );
              })}
            </div>}

        {totalPages > 1 && (
          <div className="notification-inbox-pagination">
            <button type="button" disabled={page <= 0 || loading} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</button>
            <span>Page {page + 1} of {totalPages}</span>
            <button type="button" disabled={page + 1 >= totalPages || loading} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</button>
          </div>
        )}
      </section>
    </main>
  );
}
