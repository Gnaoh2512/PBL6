import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import RoleTabBar from '../components/layout/RoleTabBar';
import { withPortalHeader } from '../components/layout/PortalHeader';
import { ALL_PORTAL_LINKS } from './portalConfig';

import HomeScreen from '../screens/customer/HomeScreen';
import RoomsScreen from '../screens/customer/RoomsScreen';
import ContactScreen from '../screens/customer/ContactScreen';
import GuestOverviewScreen from '../screens/guest/GuestOverviewScreen';
import GuestLoyaltyScreen from '../screens/guest/GuestLoyaltyScreen';
import StaffOverviewScreen from '../screens/portal/StaffOverviewScreen';
import AdminOverviewScreen from '../screens/portal/AdminOverviewScreen';
import StaffBookingsScreen from '../screens/staff/StaffBookingsScreen';
import StaffWalkInScreen from '../screens/staff/StaffWalkInScreen';
import StaffRequestsScreen from '../screens/staff/StaffRequestsScreen';
import StaffMaintenanceScreen from '../screens/staff/StaffMaintenanceScreen';
import StaffRoomsScreen from '../screens/staff/StaffRoomsScreen';
import StaffShiftsScreen from '../screens/staff/StaffShiftsScreen';
import StaffSchedulesScreen from '../screens/staff/StaffSchedulesScreen';
import AdminActivityLogScreen from '../screens/admin/AdminActivityLogScreen';
import AdminEquipmentScreen from '../screens/admin/AdminEquipmentScreen';
import AdminServicesScreen from '../screens/admin/AdminServicesScreen';
import AdminVouchersScreen from '../screens/admin/AdminVouchersScreen';
import AdminRoomsScreen from '../screens/admin/AdminRoomsScreen';
import AdminAccountsScreen from '../screens/admin/AdminAccountsScreen';
import AdminLoyaltyScreen from '../screens/admin/AdminLoyaltyScreen';
import AdminSchedulesScreen from '../screens/admin/AdminSchedulesScreen';
import GuestBookingsScreen from '../screens/guest/GuestBookingsScreen';
import GuestProfileScreen from '../screens/guest/GuestProfileScreen';
import GuestServicesScreen from '../screens/guest/GuestServicesScreen';
import PortalPlaceholderScreen from '../screens/portal/PortalPlaceholderScreen';
import NotificationsScreen from '../screens/portal/NotificationsScreen';

export type CustomerTabParamList = {
  Home: { section?: string; ts?: number } | undefined;
  Rooms: { checkIn?: string; checkOut?: string; guests?: string; roomTypeId?: string; roomId?: string; ts?: number } | undefined;
  MyBookings: { targetId?: string; notificationType?: string } | undefined;
  Notifications: { targetId?: string; notificationType?: string } | undefined;
  Contact: undefined;
  Profile: undefined;
  [portalRoute: string]: object | undefined;
};

const Tab = createBottomTabNavigator<CustomerTabParamList>();

// Portal pages that already exist in the app (wrapped with the web-style portal header)
const MyBookingsTab = GuestBookingsScreen;
const ProfileTab = GuestProfileScreen;
const GuestServicesTab = GuestServicesScreen;

const IMPLEMENTED: Record<string, React.ComponentType<any>> = {
  MyBookings: MyBookingsTab,
  Notifications: NotificationsScreen,
  Profile: ProfileTab,
  GuestServices: GuestServicesTab,
  GuestOverview: GuestOverviewScreen,
  GuestLoyalty: GuestLoyaltyScreen,
  StaffOverview: StaffOverviewScreen,
  AdminOverview: AdminOverviewScreen,
  StaffBookings: StaffBookingsScreen,
  StaffWalkin: StaffWalkInScreen,
  StaffRequests: StaffRequestsScreen,
  StaffMaintenance: StaffMaintenanceScreen,
  StaffRooms: StaffRoomsScreen,
  StaffShifts: StaffShiftsScreen,
  StaffSchedules: StaffSchedulesScreen,
  AdminHistory: AdminActivityLogScreen,
  AdminServices: AdminServicesScreen,
  AdminSchedules: AdminSchedulesScreen,
  AdminLoyalty: AdminLoyaltyScreen,
  AdminAccounts: AdminAccountsScreen,
  AdminRooms: AdminRoomsScreen,
  AdminVouchers: AdminVouchersScreen,
  AdminEquipment: AdminEquipmentScreen,
  StaffEquipment: AdminEquipmentScreen,
  StaffProfile: ProfileTab,
  AdminProfile: ProfileTab,
};

// Every portal route that is not implemented yet renders the placeholder
const PLACEHOLDER_ROUTES = ALL_PORTAL_LINKS.filter((l) => !IMPLEMENTED[l.route]);

export default function CustomerTabNavigator() {
  return (
    <Tab.Navigator
      backBehavior="history"
      initialRouteName="Home"
      tabBar={(props) => <RoleTabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'none' }}
    >
      {/* public pages */}
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Rooms" component={RoomsScreen} />
      <Tab.Screen name="Contact" component={ContactScreen} />
      {/* portal pages (guest / staff / admin) — same bar for every role */}
      <Tab.Screen name="MyBookings" component={MyBookingsTab} />
      <Tab.Screen name="Notifications" component={NotificationsScreen} />
      <Tab.Screen name="Profile" component={ProfileTab} />
      <Tab.Screen name="GuestServices" component={GuestServicesTab} />
      <Tab.Screen name="GuestOverview" component={GuestOverviewScreen} />
      <Tab.Screen name="GuestLoyalty" component={GuestLoyaltyScreen} />
      <Tab.Screen name="StaffOverview" component={StaffOverviewScreen} />
      <Tab.Screen name="AdminOverview" component={AdminOverviewScreen} />
      <Tab.Screen name="StaffBookings" component={StaffBookingsScreen} />
      <Tab.Screen name="StaffWalkin" component={StaffWalkInScreen} />
      <Tab.Screen name="StaffRequests" component={StaffRequestsScreen} />
      <Tab.Screen name="StaffMaintenance" component={StaffMaintenanceScreen} />
      <Tab.Screen name="StaffRooms" component={StaffRoomsScreen} />
      <Tab.Screen name="StaffShifts" component={StaffShiftsScreen} />
      <Tab.Screen name="StaffSchedules" component={StaffSchedulesScreen} />
      <Tab.Screen name="AdminHistory" component={AdminActivityLogScreen} />
      <Tab.Screen name="AdminServices" component={AdminServicesScreen} />
      <Tab.Screen name="AdminSchedules" component={AdminSchedulesScreen} />
      <Tab.Screen name="AdminLoyalty" component={AdminLoyaltyScreen} />
      <Tab.Screen name="AdminAccounts" component={AdminAccountsScreen} />
      <Tab.Screen name="AdminRooms" component={AdminRoomsScreen} />
      <Tab.Screen name="AdminVouchers" component={AdminVouchersScreen} />
      <Tab.Screen name="AdminEquipment" component={AdminEquipmentScreen} />
      <Tab.Screen name="StaffEquipment" component={AdminEquipmentScreen} />
      <Tab.Screen name="StaffProfile" component={ProfileTab} />
      <Tab.Screen name="AdminProfile" component={ProfileTab} />
      {PLACEHOLDER_ROUTES.map((l) => (
        <Tab.Screen key={l.route} name={l.route} component={PortalPlaceholderScreen} />
      ))}
    </Tab.Navigator>
  );
}
