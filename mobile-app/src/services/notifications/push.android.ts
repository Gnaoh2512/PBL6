import {
  deleteToken,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { notificationService } from '../notificationService';

let currentToken: string | null = null;
let stopTokenRefresh: (() => void) | null = null;
const messaging = getMessaging();

export async function registerForPush(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (Number(Platform.Version) >= 33) {
    const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) return;
  }

  const token = await getToken(messaging);
  currentToken = token;
  await notificationService.registerDevice(token);
  stopTokenRefresh?.();
  stopTokenRefresh = onTokenRefresh(messaging, async (refreshed: string) => {
    currentToken = refreshed;
    try { await notificationService.registerDevice(refreshed); }
    catch (error) { console.warn('Could not update notification device token', error); }
  });
}

export async function unregisterPush(): Promise<void> {
  let token = currentToken;
  if (!token) {
    try { token = await getToken(messaging); } catch { /* token may be unavailable before first registration */ }
  }
  if (token) {
    try { await notificationService.unregisterDevice(token); } catch { /* logout must continue */ }
  }
  await clearPushTokenLocally();
}

export async function clearPushTokenLocally(): Promise<void> {
  stopTokenRefresh?.();
  stopTokenRefresh = null;
  currentToken = null;
  try { await deleteToken(messaging); } catch { /* best effort on expired sessions */ }
}

export function subscribeToPushMessages(handlers: {
  onForeground: (message: RemoteMessage) => void;
  onOpen: (message: RemoteMessage) => void;
}): () => void {
  const foreground = onMessage(messaging, handlers.onForeground);
  const opened = onNotificationOpenedApp(messaging, handlers.onOpen);
  getInitialNotification(messaging).then((message) => { if (message) handlers.onOpen(message); }).catch(() => {});
  return () => { foreground(); opened(); };
}
