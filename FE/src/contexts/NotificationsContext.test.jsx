import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  auth: { token: 'first-token', authReady: true, logout: vi.fn() },
  addToast: vi.fn(),
  apiCall: vi.fn(),
  getApiBaseUrl: vi.fn(() => 'https://api.example.test'),
  startNotificationStream: vi.fn(() => vi.fn()),
}));

vi.mock('./AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('./ToastContext', () => ({ useToast: () => ({ addToast: mocks.addToast }) }));
vi.mock('../services/api', () => ({ apiCall: mocks.apiCall, getApiBaseUrl: mocks.getApiBaseUrl }));
vi.mock('../services/notificationStream', () => ({ startNotificationStream: mocks.startNotificationStream }));

import { NotificationsProvider } from './NotificationsContext';
import { useNotifications } from './useNotifications';

function UnreadCount() {
  const { unreadCount } = useNotifications();
  return <span>{unreadCount}</span>;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.auth = { token: 'first-token', authReady: true, logout: vi.fn() };
});

it('starts the stream after auth is ready and replaces it when the access token changes', () => {
  const view = render(<NotificationsProvider><UnreadCount /></NotificationsProvider>);
  expect(mocks.startNotificationStream).toHaveBeenCalledWith(expect.objectContaining({
    baseUrl: 'https://api.example.test',
    token: 'first-token',
  }));
  const stopFirst = mocks.startNotificationStream.mock.results[0].value;

  mocks.auth = { ...mocks.auth, token: 'refreshed-token' };
  view.rerender(<NotificationsProvider><UnreadCount /></NotificationsProvider>);

  expect(stopFirst).toHaveBeenCalledOnce();
  expect(mocks.startNotificationStream).toHaveBeenLastCalledWith(expect.objectContaining({ token: 'refreshed-token' }));
});

it('aborts the stream when the user logs out', () => {
  const view = render(<NotificationsProvider><UnreadCount /></NotificationsProvider>);
  const stop = mocks.startNotificationStream.mock.results[0].value;

  mocks.auth = { ...mocks.auth, token: '' };
  view.rerender(<NotificationsProvider><UnreadCount /></NotificationsProvider>);

  expect(stop).toHaveBeenCalledOnce();
  expect(screen.getByText('0')).toBeTruthy();
});
