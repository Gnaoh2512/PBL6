import React from 'react';
import ToastHost from '../components/common/Toast';
import NotificationInboxModal from '../components/notifications/NotificationInboxModal';
import { NavigationContainer, NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { COLORS, FONTS } from '../utils/constants';
import { Room } from '../models/Room';
import { QRInfo } from '../models/Booking';

import CustomerTabNavigator, { CustomerTabParamList } from './CustomerTabNavigator';
import AuthScreen from '../screens/customer/AuthScreen';
import RoomDetailScreen from '../screens/customer/RoomDetailScreen';
import BookingFormScreen from '../screens/customer/BookingFormScreen';
import BookingSuccessScreen from '../screens/customer/BookingSuccessScreen';
import ChatScreen from '../screens/customer/ChatScreen';
import ServicesScreen from '../screens/guest/GuestServicesScreen';
import PaymentScreen from '../screens/customer/PaymentScreen';
import InvoiceScreen from '../screens/customer/InvoiceScreen';
import { navigationRef } from './navigationRef';
import { flushPendingNotificationNavigation } from './notificationNavigation';

export type BookingDataParam = {
  roomId: string;
  roomName: string;
  roomType: string;
  checkInDate: Date;
  checkOutDate: Date;
  nights: number;
  guests: number;
  pricePerNight: number;
  specialRequests?: string;
  voucherCode?: string;
  guestInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    nationality: string;
    idNumber?: string;
    idType?: string;
  };
};

export type RootStackParamList = {
  Auth: { mode?: 'login' | 'register' } | undefined;
  CustomerTabs: NavigatorScreenParams<CustomerTabParamList> | undefined;
  RoomDetail: { room: Room };
  BookingForm: undefined;
  Services: { bookingCode?: string } | undefined;
  Payment: {
    bookingCode: string;
    qrInfo?: QRInfo;
    depositRequired?: number;
  };
  BookingSuccess: { bookingId: string };
  Chat: undefined;
  Invoice: { bookingId: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
  return (
    <NavigationContainer ref={navigationRef} onReady={flushPendingNotificationNavigation}>
      <>
      <Stack.Navigator
        screenOptions={{
          animation: 'none',
          headerStyle: { backgroundColor: COLORS.primary },
          headerTintColor: COLORS.surface,
          headerTitleStyle: { fontWeight: '600', fontFamily: FONTS.family.headingSemiBold },
          contentStyle: { backgroundColor: COLORS.background },
        }}
      >
        <Stack.Screen name="CustomerTabs" component={CustomerTabNavigator} options={{ headerShown: false }} />
        <Stack.Screen name="Auth" component={AuthScreen} options={{ headerShown: false }} />
        <Stack.Screen name="RoomDetail" component={RoomDetailScreen} options={{ title: 'Chi tiết phòng' }} />
        <Stack.Screen name="BookingForm" component={BookingFormScreen} options={{ title: 'Thông tin đặt phòng' }} />
        <Stack.Screen name="Services" component={ServicesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Payment" component={PaymentScreen} options={{ headerShown: false }} />
        <Stack.Screen name="BookingSuccess" component={BookingSuccessScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ title: 'Trợ lý ảo hỗ trợ' }} />
        <Stack.Screen name="Invoice" component={InvoiceScreen} options={{ title: 'Chi tiết hóa đơn' }} />
      </Stack.Navigator>
      <NotificationInboxModal />
      <ToastHost />
      </>
    </NavigationContainer>
  );
}
