import apiClient, { ApiResponse } from './apiClient';

export interface NotificationItem {
  id: number;
  title: string;
  body: string | null;
  type: string | null;
  targetId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPage {
  content: NotificationItem[];
  page: { number: number; size: number; totalElements: number; totalPages: number };
}

export const notificationService = {
  async list(page = 0, size = 20): Promise<NotificationPage> {
    const response = await apiClient.get<ApiResponse<NotificationPage>>('/api/notifications', { params: { page, size } });
    return response.data.data;
  },
  async unreadCount(): Promise<number> {
    const response = await apiClient.get<ApiResponse<number>>('/api/notifications/unread-count');
    return Number(response.data.data ?? 0);
  },
  async markRead(id: number): Promise<void> {
    await apiClient.patch(`/api/notifications/${id}/read`);
  },
  async markAllRead(): Promise<void> {
    await apiClient.patch('/api/notifications/read-all');
  },
  async registerDevice(token: string): Promise<void> {
    await apiClient.post('/api/devices', { token, platform: 'android' });
  },
  async unregisterDevice(token: string): Promise<void> {
    await apiClient.delete('/api/devices', {
      params: { token },
      headers: { 'X-Skip-Auth-Logout': 'true' },
    });
  },
};
