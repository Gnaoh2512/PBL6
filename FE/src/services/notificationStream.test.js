import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ fetchEventSource: vi.fn() }));
vi.mock('@microsoft/fetch-event-source', () => ({ fetchEventSource: mocked.fetchEventSource }));

import { startNotificationStream } from './notificationStream';

beforeEach(() => mocked.fetchEventSource.mockResolvedValue(undefined));
afterEach(() => vi.clearAllMocks());

it('connects to the configured backend directly with the bearer token and keeps the stream while hidden', () => {
  const stop = startNotificationStream({ baseUrl: 'https://api.example.test/', token: 'jwt-123' });
  const [url, options] = mocked.fetchEventSource.mock.calls[0];

  expect(url).toBe('https://api.example.test/api/notifications/stream');
  expect(options).toMatchObject({ headers: { Authorization: 'Bearer jwt-123' }, openWhenHidden: true });
  expect(options.signal.aborted).toBe(false);
  stop();
  expect(options.signal.aborted).toBe(true);
});

it('delivers notification events and ignores connection events', () => {
  const onNotification = vi.fn();
  startNotificationStream({ baseUrl: 'https://api.example.test', token: 'jwt', onNotification });
  const options = mocked.fetchEventSource.mock.calls[0][1];

  options.onmessage({ event: 'connected', data: 'ok' });
  options.onmessage({ event: 'notification', data: '{"id":42,"title":"Assigned"}' });
  expect(onNotification).toHaveBeenCalledOnce();
  expect(onNotification).toHaveBeenCalledWith({ id: 42, title: 'Assigned' });
});

it('requires an absolute configured backend URL instead of using a same-origin proxy', () => {
  expect(() => startNotificationStream({ baseUrl: '', token: 'jwt' })).toThrow(/VITE_API_BASE_URL/);
  expect(mocked.fetchEventSource).not.toHaveBeenCalled();
});
