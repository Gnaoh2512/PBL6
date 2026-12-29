import { navigationRef } from './navigationRef';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { normalizeRole } from '../utils/roles';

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

const TARGET_TYPES = ['MAINTENANCE', 'CLEANING', 'SERVICE_REQUEST', 'SERVICE', 'BOOKING', 'PAYMENT', 'CASHIER', 'SCHEDULE'];
export const hasNotificationTarget = (type?: string | null) => TARGET_TYPES.includes(String(type || '').toUpperCase());

function navigate(target: NotificationTarget) {
  const type = String(target.type || '').toUpperCase();
  // notifications without a destination (and bare opens) just show the inbox modal
  if (!hasNotificationTarget(type)) { useNotificationStore.getState().openInbox(); return; }
  const role = normalizeRole(useAuthStore.getState().user?.role);
  const isGuest = !role || role === 'CUSTOMER';

  let route = 'MyBookings';
  if (type === 'MAINTENANCE') route = 'StaffMaintenance';
  else if (type === 'CLEANING') route = 'StaffRooms';
  else if (type === 'SERVICE_REQUEST' || type === 'SERVICE') route = isGuest ? 'GuestServices' : 'StaffRequests';
  else if (type === 'BOOKING') route = isGuest ? 'MyBookings' : 'StaffBookings';
  else if (type === 'PAYMENT') route = isGuest ? 'MyBookings' : 'StaffBookings';
  else if (type === 'CASHIER') route = 'StaffShifts';
  else if (type === 'SCHEDULE') route = 'StaffSchedules';

  navigationRef.navigate('CustomerTabs', {
    screen: route,
    params: { targetId: target.targetId == null ? undefined : String(target.targetId), notificationType: type },
  } as never);
}
