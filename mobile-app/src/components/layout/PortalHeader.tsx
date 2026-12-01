// Port of web portal-header on mobile (<=768px): 56px bar, brand mark + "AZURE BAY", avatar + logout.
import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { PortalAvatar } from './RoleTabBar';
import NotificationBell from '../notifications/NotificationBell';
import { addToast } from '../common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';
import { COLORS, FONTS } from '../../utils/constants';

export default function PortalHeader() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  const logout = async () => {
    await authService.logout();
    addToast('Đã đăng xuất thành công', 'info');
    nav.navigate('Auth');
  };
  return (
    <View style={[s.bar, { height: 56 + insets.top, paddingTop: insets.top }]}>
      <View style={s.brand}>
        <Ionicons name="water" size={22} color={COLORS.primary} />
        <AppText style={s.brandText}>AZURE BAY</AppText>
      </View>
      {user && (
        <View style={s.user}>
          <NotificationBell />
          <PortalAvatar name={user.fullName || user.username} />
          <TouchableOpacity style={s.logout} onPress={logout} accessibilityLabel="Đăng xuất">
            <Ionicons name="log-out-outline" size={18} color="#52666c" />
          </TouchableOpacity>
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
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e3e9e7', zIndex: 5 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandText: { fontFamily: FONTS.family.heading, fontSize: 16, letterSpacing: 1.28, color: COLORS.text },
  user: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logout: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
