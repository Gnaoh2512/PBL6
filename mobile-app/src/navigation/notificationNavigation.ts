import { navigationRef } from './navigationRef';
import { useNotificationStore } from '../store/useNotificationStore';

type NotificationTarget = { type?: string | null; targetId?: string | number | null };
let pending: NotificationTarget | null = null;

export function openNotificationTarget(target: NotificationTarget) {
  if (!navigationRef.isReady()) { pending = target; return; }
  navigate(target);
}

export function flushPendingNotificationNavigation() {
  if (pending && navigationRef.isReady()) {
    const target = pending;
    pending = null;
    navigate(target);
  }
}

const TARGET_TYPES = ['MAINTENANCE', 'CLEANING', 'SERVICE_REQUEST', 'BOOKING'];
export const hasNotificationTarget = (type?: string | null) => TARGET_TYPES.includes(String(type || '').toUpperCase());

function navigate(target: NotificationTarget) {
  const type = String(target.type || '').toUpperCase();
  // notifications without a destination (and bare opens) just show the inbox modal
  if (!hasNotificationTarget(type)) { useNotificationStore.getState().openInbox(); return; }
  const route = type === 'MAINTENANCE' ? 'StaffMaintenance'
    : type === 'CLEANING' ? 'StaffRooms'
      : type === 'SERVICE_REQUEST' ? 'StaffRequests'
        : 'MyBookings';
  navigationRef.navigate('CustomerTabs', {
    screen: route,
    params: { targetId: target.targetId == null ? undefined : String(target.targetId), notificationType: type },
  } as never);
}
