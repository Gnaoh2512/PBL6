import { create } from 'zustand';
import { notificationService } from '../services/notificationService';

interface NotificationState {
  unreadCount: number;
  inboxOpen: boolean;
  openInbox: () => void;
  closeInbox: () => void;
  setUnreadCount: (count: number) => void;
  refreshUnreadCount: () => Promise<void>;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  unreadCount: 0,
  inboxOpen: false,
  openInbox: () => set({ inboxOpen: true }),
  closeInbox: () => set({ inboxOpen: false }),
  setUnreadCount: (unreadCount) => set({ unreadCount }),
  refreshUnreadCount: async () => {
    try { set({ unreadCount: await notificationService.unreadCount() }); }
    catch { /* Keep the last count when offline; the inbox will surface request errors. */ }
  },
}));
