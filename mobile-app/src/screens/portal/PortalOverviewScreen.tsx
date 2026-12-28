// Port of web PortalOverviewPage.jsx: one entry point, three audiences.
//  - admin portal, ADMIN                   -> AdminSystemOverview (accounts, audit log)
//  - admin portal, MANAGER                 -> ManagerOverview (tabbed analytics)
//  - staff portal, reception/manager       -> ReceptionOverview (today's front-desk work)
//  - staff portal, field roles             -> FieldStaffOverview (only "what do I do now")
import React from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { hasRole } from '../../utils/roles';
import AdminSystemOverviewScreen from './AdminSystemOverviewScreen';
import ManagerOverviewScreen from './ManagerOverviewScreen';
import ReceptionOverviewScreen from './ReceptionOverviewScreen';
import FieldStaffOverviewScreen from './FieldStaffOverviewScreen';

export default function PortalOverviewScreen({ type }: { type: 'staff' | 'admin' }) {
  const role = useAuthStore((st) => st.user?.role);
  if (type === 'admin') return hasRole(role, ['ADMIN']) ? <AdminSystemOverviewScreen /> : <ManagerOverviewScreen />;
  if (hasRole(role, ['RECEPTIONIST', 'MANAGER'])) return <ReceptionOverviewScreen />;
  return <FieldStaffOverviewScreen />;
}
