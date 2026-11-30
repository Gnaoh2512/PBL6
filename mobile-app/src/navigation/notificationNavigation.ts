import { navigationRef } from './navigationRef';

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

function navigate(target: NotificationTarget) {
  const type = String(target.type || '').toUpperCase();
  const route = type === 'MAINTENANCE' ? 'StaffMaintenance'
    : type === 'CLEANING' ? 'StaffRooms'
      : type === 'SERVICE_REQUEST' ? 'StaffRequests'
        : type === 'BOOKING' ? 'MyBookings' : 'Notifications';
  navigationRef.navigate('CustomerTabs', {
    screen: route,
    params: { targetId: target.targetId == null ? undefined : String(target.targetId), notificationType: type },
  } as never);
}
