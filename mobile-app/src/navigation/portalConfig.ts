// Port of PortalLayout.jsx portalLinks / portalTitles. `route` = tab route name in CustomerTabNavigator.
// Icons are the Ionicons equivalents of the Bootstrap icons used on the web.
import { PortalType, normalizeRole, portalTypeForRole } from '../utils/roles';

export interface PortalLink {
  route: string;
  label: string;
  short?: string;
  icon: string;
  roles?: string[];
}

export const PORTAL_TITLES: Record<PortalType, string> = {
  guest: 'Kỳ nghỉ của bạn',
  staff: 'Vận hành khách sạn',
  admin: 'Quản trị Azure Bay',
};

export const PORTAL_LINKS: Record<PortalType, PortalLink[]> = {
  guest: [
    { route: 'GuestOverview', label: 'Tổng quan', icon: 'grid-outline' },
    { route: 'MyBookings', label: 'Lịch sử đặt phòng', short: 'Đặt phòng', icon: 'calendar-outline' },
    { route: 'GuestServices', label: 'Dịch vụ & hóa đơn', short: 'Dịch vụ', icon: 'sparkles-outline' },
    { route: 'GuestLoyalty', label: 'Đặc quyền hội viên', short: 'Hội viên', icon: 'diamond-outline' },
    { route: 'Profile', label: 'Hồ sơ', icon: 'person-circle-outline' },
  ],
  staff: [
    { route: 'StaffOverview', label: 'Hôm nay', icon: 'grid-outline', roles: ['MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF'] },
    { route: 'StaffRooms', label: 'Sơ đồ phòng', short: 'Phòng', icon: 'enter-outline', roles: ['RECEPTIONIST', 'HOUSEKEEPING', 'MANAGER'] },
    { route: 'StaffBookings', label: 'Đặt phòng', icon: 'calendar-outline', roles: ['RECEPTIONIST', 'MANAGER'] },
    { route: 'StaffWalkin', label: 'Khách vãng lai', short: 'Vãng lai', icon: 'person-add-outline', roles: ['RECEPTIONIST', 'MANAGER'] },
    { route: 'StaffShifts', label: 'Ca thu ngân', short: 'Thu ngân', icon: 'cash-outline', roles: ['RECEPTIONIST', 'MANAGER'] },
    { route: 'StaffSchedules', label: 'Lịch làm việc của tôi', short: 'Lịch làm', icon: 'calendar-number-outline', roles: ['MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'SERVICE_STAFF', 'MAINTENANCE'] },
    { route: 'StaffRequests', label: 'Yêu cầu dịch vụ', short: 'Yêu cầu', icon: 'notifications-outline', roles: ['SERVICE_STAFF', 'RECEPTIONIST', 'MANAGER'] },
    { route: 'StaffMaintenance', label: 'Bảo trì', icon: 'construct-outline', roles: ['MAINTENANCE', 'HOUSEKEEPING', 'RECEPTIONIST', 'MANAGER'] },
    { route: 'StaffEquipment', label: 'Thiết bị & tài sản', short: 'Thiết bị', icon: 'hardware-chip-outline', roles: ['RECEPTIONIST', 'MAINTENANCE'] },
    { route: 'StaffProfile', label: 'Hồ sơ', icon: 'person-circle-outline', roles: ['MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'SERVICE_STAFF', 'MAINTENANCE'] },
  ],
  admin: [
    { route: 'AdminOverview', label: 'Tổng quan', icon: 'grid-outline', roles: ['MANAGER'] },
    { route: 'AdminReports', label: 'Báo cáo', icon: 'stats-chart-outline', roles: ['MANAGER'] },
    { route: 'AdminAccounts', label: 'Tài khoản', short: 'Tài khoản', icon: 'people-outline', roles: ['ADMIN'] },
    { route: 'AdminHistory', label: 'Lịch sử hoạt động', short: 'Lịch sử', icon: 'time-outline', roles: ['ADMIN'] },
    { route: 'AdminRooms', label: 'Phòng & hạng phòng', short: 'Phòng', icon: 'bed-outline', roles: ['MANAGER'] },
    { route: 'AdminServices', label: 'Dịch vụ', icon: 'cafe-outline', roles: ['MANAGER'] },
    { route: 'AdminSchedules', label: 'Ca & lịch làm việc', short: 'Ca & lịch', icon: 'calendar-number-outline', roles: ['MANAGER'] },
    { route: 'AdminVouchers', label: 'Ưu đãi', icon: 'ticket-outline', roles: ['MANAGER'] },
    { route: 'AdminEquipment', label: 'Thiết bị & tài sản', short: 'Thiết bị', icon: 'hardware-chip-outline', roles: ['MANAGER'] },
    { route: 'AdminLoyalty', label: 'Hội viên & Loyalty', short: 'Hội viên', icon: 'diamond-outline', roles: ['MANAGER'] },
    { route: 'AdminProfile', label: 'Hồ sơ', icon: 'person-circle-outline', roles: ['MANAGER'] },
  ],
};

/** Every portal route, used to register the tab screens */
export const ALL_PORTAL_LINKS: (PortalLink & { type: PortalType })[] = (Object.keys(PORTAL_LINKS) as PortalType[]).flatMap(
  (type) => PORTAL_LINKS[type].map((l) => ({ ...l, type })),
);

export const portalTypeOfRoute = (route: string): PortalType | null =>
  ALL_PORTAL_LINKS.find((l) => l.route === route)?.type ?? null;

export const linkForRoute = (route: string) => ALL_PORTAL_LINKS.find((l) => l.route === route);

/** First screen of each portal (web: /guest, /staff -> /staff/overview, /admin/overview) */
export const PORTAL_HOME: Record<PortalType, string> = { guest: 'GuestOverview', staff: 'StaffOverview', admin: 'AdminOverview' };

/** Landing screen per role (ADMIN lands on AdminAccounts; MANAGER lands on AdminOverview) */
export const portalHomeForRole = (role?: any): string =>
  normalizeRole(role) === 'ADMIN' ? 'AdminAccounts' : PORTAL_HOME[portalTypeForRole(role)];

/** Public pages (no portal tab bar when signed in — same as the web, where Home/Booking only have the navbar) */
export const PUBLIC_ROUTES = ['Home', 'Rooms', 'Contact'];
