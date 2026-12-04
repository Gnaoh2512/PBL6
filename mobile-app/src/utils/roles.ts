// Role helpers (web: services/api.js getPrimaryRole + AuthContext.hasRole + utils/labels.js roleLabel)
export type PortalType = 'guest' | 'staff' | 'admin';

export const normalizeRole = (role?: any): string => {
  const raw = typeof role === 'object' && role ? role.roleCode || role.roleName || role.code || role.name : role;
  return String(raw || '').trim().toUpperCase().replace(/^ROLE_/, '').replace(/[\s-]+/g, '_');
};

export const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  RECEPTIONIST: 'Lễ tân',
  HOUSEKEEPING: 'Buồng phòng',
  MAINTENANCE: 'Kỹ thuật & Bảo trì',
  SERVICE_STAFF: 'Nhân viên dịch vụ',
  CUSTOMER: 'Khách hàng',
};
export const roleLabel = (role: any, fallback = '') => ROLE_LABEL[normalizeRole(role)] || fallback;

/** Navbar.handlePortalNavigation / LoginPage redirect: CUSTOMER -> guest, ADMIN|MANAGER -> admin, everyone else -> staff */
export const portalTypeForRole = (role?: any): PortalType => {
  const r = normalizeRole(role);
  if (r === 'ADMIN' || r === 'MANAGER') return 'admin';
  if (!r || r === 'CUSTOMER') return 'guest';
  return 'staff';
};

export const hasRole = (userRole: any, roles: string[]) => roles.includes(normalizeRole(userRole));
