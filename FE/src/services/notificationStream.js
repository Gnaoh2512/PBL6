import { fetchEventSource } from '@microsoft/fetch-event-source';

export function startNotificationStream({ baseUrl, token, onNotification, onUnauthorized, onError }) {
  const apiUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(apiUrl)) {
    throw new Error('VITE_API_BASE_URL must be an absolute backend URL for notifications.');
  }

  const controller = new AbortController();
  const stop = () => controller.abort();

  fetchEventSource(`${apiUrl}/api/notifications/stream`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
    openWhenHidden: true,
    async onopen(response) {
      if (response.status === 401) {
        onUnauthorized?.();
        stop();
        throw Object.assign(new Error('Notification stream authorization expired.'), { fatal: true });
      }
      if (response.status >= 400 && response.status < 500) {
        stop();
        throw Object.assign(new Error(`Notification stream rejected (${response.status}).`), { fatal: true });
      }
      if (!response.ok) throw new Error(`Notification stream unavailable (${response.status}).`);
      if (!response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) {
        throw new Error('Backend did not return an event stream.');
      }
    },
    onmessage(event) {
      if (event.event !== 'notification') return;
      try { onNotification?.(JSON.parse(event.data)); }
      catch (error) { onError?.(error); }
    },
    onerror(error) {
      if (error?.fatal) throw error;
      onError?.(error);
      // fetch-event-source retries transient network and server errors with backoff.
    },
  }).catch((error) => {
    if (!controller.signal.aborted) onError?.(error);
  });

  return stop;
}
