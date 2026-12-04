import { Link } from 'react-router-dom';
import { useNotifications } from '../../contexts/useNotifications';
import '../../pages/notifications/NotificationInboxPage.css';

export default function NotificationLink({ className = '' }) {
  const { unreadCount } = useNotifications();
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
  return (
    <Link to="/notifications" className={`notification-link ${className}`} aria-label={label} title={label}>
      <i className="bi bi-bell" aria-hidden="true" />
      {unreadCount > 0 && <span className="notification-link-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </Link>
  );
}
