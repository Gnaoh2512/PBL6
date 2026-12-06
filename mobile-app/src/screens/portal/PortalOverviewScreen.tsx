// Port of web PortalOverviewPage.jsx: one entry point, three audiences.
//  - admin portal                          -> ManagerOverview (tabbed analytics)
//  - staff portal, reception/manager/admin -> ReceptionOverview (today's front-desk work)
//  - staff portal, field roles             -> FieldStaffOverview (only "what do I do now")
import React from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { hasRole } from '../../utils/roles';
import ManagerOverviewScreen from './ManagerOverviewScreen';
import ReceptionOverviewScreen from './ReceptionOverviewScreen';
import FieldStaffOverviewScreen from './FieldStaffOverviewScreen';

export default function PortalOverviewScreen({ type }: { type: 'staff' | 'admin' }) {
  const role = useAuthStore((st) => st.user?.role);
  if (type === 'admin') return <ManagerOverviewScreen />;
  if (hasRole(role, ['RECEPTIONIST', 'MANAGER', 'ADMIN'])) return <ReceptionOverviewScreen />;
  return <FieldStaffOverviewScreen />;
}
