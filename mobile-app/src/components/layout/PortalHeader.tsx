// Port of web portal-header on mobile (<=768px): 64px bar, brand mark + "AZURE BAY", round bell + ringed avatar.
// Logout lives in the bottom "Thêm" sheet (the header icon was removed on the web too).
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { PortalAvatar } from './RoleTabBar';
import NotificationBell from '../notifications/NotificationBell';
import { useAuthStore } from '../../store/useAuthStore';
import { COLORS, FONTS } from '../../utils/constants';

export default function PortalHeader() {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((st) => st.user);
  return (
    <View style={[s.bar, { height: 64 + insets.top, paddingTop: insets.top }]}>
      <View style={s.brand}>
        <Ionicons name="water" size={22} color={COLORS.primary} />
        <AppText style={s.brandText}>AZURE BAY</AppText>
      </View>
      {user && (
        <View style={s.user}>
          <NotificationBell size={40} tinted />
          <View style={s.ring}><PortalAvatar name={user.fullName || user.username} size={38} fontSize={12} /></View>
        </View>
      )}
    </View>
  );
}

/** Wrap an existing screen with the portal header (its own top safe-area padding is neutralised). */
export function withPortalHeader<P extends object>(Comp: React.ComponentType<P>) {
  return function WithPortalHeader(props: P) {
    const insets = useSafeAreaInsets();
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.background }}>
        <PortalHeader />
        <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
          <View style={{ flex: 1 }}><Comp {...props} /></View>
        </SafeAreaInsetsContext.Provider>
      </View>
    );
  };
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e3e9e7', zIndex: 5 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandText: { fontFamily: FONTS.family.heading, fontSize: 16, letterSpacing: 1.28, color: '#22383d' },
  user: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { padding: 3, borderRadius: 25, backgroundColor: 'rgba(41,108,122,0.12)' },
});
