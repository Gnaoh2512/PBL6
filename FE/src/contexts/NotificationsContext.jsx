import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiCall, getApiBaseUrl, getAuthToken } from '../services/api';
import { startNotificationStream } from '../services/notificationStream';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { NotificationsContext } from './notificationContext';

export function NotificationsProvider({ children }) {
  const { token, authReady, logout } = useAuth();
  const { addToast } = useToast();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationRevision, setNotificationRevision] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    const requestedToken = getAuthToken();
    const response = await apiCall('/api/notifications/unread-count', { silentError: true });
    const count = Number(response?.data ?? 0);
    if (requestedToken && getAuthToken() === requestedToken) setUnreadCount(Number.isFinite(count) ? count : 0);
    return count;
  }, []);

  const getInbox = useCallback(async (page = 0, size = 20) => {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    const response = await apiCall(`/api/notifications?${query}`, { silentError: true });
    return response?.data;
  }, []);

  const markRead = useCallback(async (id) => {
    await apiCall(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', silentError: true });
    await refreshUnreadCount();
    setNotificationRevision((revision) => revision + 1);
  }, [refreshUnreadCount]);

  const markAllRead = useCallback(async () => {
    await apiCall('/api/notifications/read-all', { method: 'PATCH', silentError: true });
    setUnreadCount(0);
    setNotificationRevision((revision) => revision + 1);
  }, []);

  useEffect(() => {
    if (!token || !authReady) {
      return undefined;
    }

    let stopStream;
    Promise.resolve().then(() => refreshUnreadCount()).catch((error) => console.warn('Could not load notification count', error));
    try {
      stopStream = startNotificationStream({
        baseUrl: getApiBaseUrl(),
        token,
        onUnauthorized: logout,
        onNotification: (notification) => {
          setNotificationRevision((revision) => revision + 1);
          refreshUnreadCount().catch((error) => console.warn('Could not refresh notification count', error));
          const message = [notification?.title, notification?.body].filter(Boolean).join(': ');
          if (message) addToast(message, 'info');
          if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
            new window.Notification(notification.title || 'Hotel notification', { body: notification.body || '' });
          }
        },
        onError: (error) => console.warn('Notification stream error', error),
      });
    } catch (error) {
      console.error('Could not start the notification stream', error);
      addToast(error.message || 'Could not connect to notifications.', 'error');
    }

    return () => stopStream?.();
  }, [token, authReady, logout, refreshUnreadCount, addToast]);

  const value = useMemo(() => ({
    unreadCount: token && authReady ? unreadCount : 0,
    notificationRevision,
    refreshUnreadCount,
    getInbox,
    markRead,
    markAllRead,
  }), [token, authReady, unreadCount, notificationRevision, refreshUnreadCount, getInbox, markRead, markAllRead]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
