// Port of web PortalLayout.jsx mobile bottom bar (.portal-tabbar) + "Thêm" bottom sheet (.portal-sheet).
// Same bar for every role: first 4 portal links + "Thêm". Signed-out visitors get Home / Rooms / Profile.
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, Modal, Pressable, ScrollView, StyleSheet, Animated, Easing, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BootstrapIcon, BiName } from '../ui/BootstrapIcon';
import { AppText } from '../common/AppText';
import { addToast } from '../common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';
import { PORTAL_LINKS, PORTAL_TITLES, PORTAL_HOME, PUBLIC_ROUTES, PortalLink, portalTypeOfRoute } from '../../navigation/portalConfig';
import { PortalType, hasRole, normalizeRole, portalTypeForRole } from '../../utils/roles';
import { FONTS, RADIUS } from '../../utils/constants';

const OCEAN = '#296c7a';
const DARK = '#174751';
const LINE = '#e3e9e7';

// Visitors (signed out): only Home / Rooms / Profile — "Lịch sử" and "Liên hệ" removed
const VISITOR_TABS: PortalLink[] = [
  { route: 'Home', label: 'Trang chủ', icon: 'house' },
  { route: 'Rooms', label: 'Phòng', icon: 'door-closed' },
  { route: 'Profile', label: 'Cá nhân', icon: 'person' },
];

const initialsOf = (name?: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'AB';
  // web: first letter of the first two words
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase();
};

export function PortalAvatar({ name, size = 34, fontSize = 10 }: { name?: string; size?: number; fontSize?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: OCEAN, alignItems: 'center', justifyContent: 'center' }}>
      <AppText style={{ color: '#fff', fontSize, fontFamily: FONTS.family.bodySemiBold }}>{initialsOf(name)}</AppText>
    </View>
  );
}

export default function RoleTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((st) => st.user);
  const { width } = useWindowDimensions();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(0)).current;

  // web keyframes portalFade (0.2s) and portalSheetUp (0.26s)
  useEffect(() => {
    if (!sheetOpen) { fade.setValue(0); slide.setValue(0); return; }
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 200, easing: Easing.ease, useNativeDriver: true }),
      Animated.timing(slide, { toValue: 1, duration: 260, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }),
    ]).start();
  }, [sheetOpen]);

  const activeRoute: string = state.routes[state.index]?.name;
  const isPublicRoute = PUBLIC_ROUTES.includes(activeRoute);

  // leaving the portal when signed out
  useEffect(() => {
    if (!user && portalTypeOfRoute(activeRoute) && activeRoute !== 'Profile') navigation.navigate('Home');
  }, [user, activeRoute]);

  useEffect(() => { setSheetOpen(false); }, [activeRoute]);

  const role = normalizeRole(user?.role);
  const ownType: PortalType = portalTypeForRole(user?.role);
  const routeType = portalTypeOfRoute(activeRoute);
  const type: PortalType = routeType && activeRoute !== 'Profile' ? routeType : ownType;

  // signed-in users: public pages have no portal bar (same as the web, where only the navbar is shown)
  if (user && isPublicRoute) return null;

  const links = user
    ? PORTAL_LINKS[type].filter((l) => !l.roles || hasRole(user.role, l.roles))
    : [];
  const tabs: PortalLink[] = user ? links.slice(0, 4) : VISITOR_TABS;
  const moreLinks = user ? links.slice(4) : [];
  const moreActive = moreLinks.some((l) => l.route === activeRoute) || sheetOpen;

  const go = (route: string) => { setSheetOpen(false); navigation.navigate(route); };

  const switchTarget =
    type === 'admin' && role === 'MANAGER' ? { label: 'Mở cổng nhân viên', route: PORTAL_HOME.staff, icon: 'grid-3x3-gap' as BiName }
      : type === 'staff' && role === 'MANAGER' ? { label: 'Mở cổng quản lý', route: PORTAL_HOME.admin, icon: 'shield-check' as BiName }
        : null;

  const logout = async () => {
    setSheetOpen(false);
    await authService.logout();
    addToast('Đã đăng xuất thành công', 'info');
    navigation.getParent()?.navigate('Auth');
  };

  // .portal-sheet-grid: exactly 3 columns (16px side padding, 8px gaps)
  const itemWidth = Math.floor((width - 32 - 16) / 3);

  const renderTab = (key: string, icon: BiName, label: string, active: boolean, onPress: () => void) => (
    <Pressable key={key} style={s.tab} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}>
      {({ pressed }) => (
        <>
          <View style={[s.tabIcon, pressed && { backgroundColor: 'rgba(41,108,122,0.1)' }, active && { backgroundColor: 'rgba(41,108,122,0.14)' }]}>
            <BootstrapIcon name={icon} size={19} color={active ? OCEAN : '#6b7f84'} />
          </View>
          <AppText numberOfLines={1} style={[s.tabLabel, active && { color: OCEAN }]}>{label}</AppText>
        </>
      )}
    </Pressable>
  );

  return (
    <>
      <View style={[s.bar, { height: 60 + insets.bottom, paddingBottom: insets.bottom }]}>
        {tabs.map((l) => renderTab(l.route, l.icon, l.short || l.label, activeRoute === l.route, () => go(l.route)))}
        {user && renderTab('more', 'grid-3x3-gap-fill', 'Thêm', moreActive, () => setSheetOpen((v) => !v))}
      </View>

      <Modal visible={sheetOpen} transparent statusBarTranslucent animationType="none" onRequestClose={() => setSheetOpen(false)}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,38,45,0.45)', opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} accessibilityLabel="Đóng menu" />
        </Animated.View>
        <Animated.View
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
          style={[s.sheet, { paddingBottom: 16 + insets.bottom, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight || 600, 0] }) }] }]}
        >
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View style={s.handle} />
            <View style={s.sheetUser}>
              <PortalAvatar name={user?.fullName || user?.username} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText numberOfLines={1} style={s.sheetName}>{user?.fullName || user?.username || 'Thành viên'}</AppText>
                <AppText style={s.sheetSmall}>{PORTAL_TITLES[type]}</AppText>
              </View>
            </View>

            {moreLinks.length > 0 && (
              <View style={s.grid}>
                {moreLinks.map((l) => {
                  const active = activeRoute === l.route;
                  return (
                    <TouchableOpacity key={l.route} style={[s.item, { width: itemWidth }]} onPress={() => go(l.route)} activeOpacity={0.7}>
                      <View style={[s.itemIcon, active && { backgroundColor: OCEAN }]}>
                        <BootstrapIcon name={l.icon} size={20} color={active ? '#fff' : OCEAN} />
                      </View>
                      <AppText numberOfLines={2} style={[s.itemText, active && { color: OCEAN }]}>{l.short || l.label}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <View style={{ paddingTop: 6 }}>
              {switchTarget && (
                <Row icon={switchTarget.icon} label={switchTarget.label} onPress={() => go(switchTarget.route)} />
              )}
              <Row icon="arrow-left" label="Về trang khách sạn" onPress={() => go('Home')} />
              <Row icon="box-arrow-right" label="Đăng xuất" danger onPress={logout} />
            </View>
          </ScrollView>
        </Animated.View>
      </Modal>
    </>
  );
}

function Row({ icon, label, onPress, danger }: { icon: BiName; label: string; onPress: () => void; danger?: boolean }) {
  const color = danger ? '#c0392b' : '#3b5258';
  return (
    <TouchableOpacity style={s.row} onPress={onPress} activeOpacity={0.6}>
      <View style={{ width: 22, alignItems: 'center' }}><BootstrapIcon name={icon} size={17} color={danger ? '#c0392b' : '#6b7f84'} /></View>
      <AppText style={{ color, fontSize: 14, fontFamily: FONTS.family.bodyMedium }}>{label}</AppText>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 6, paddingHorizontal: 6, backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: LINE, shadowColor: 'rgb(23,71,81)', shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: -6 }, elevation: 12 },
  tab: { width: '20%', minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabIcon: { width: 48, height: 28, borderRadius: RADIUS.lg, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { maxWidth: '100%', paddingHorizontal: 2, color: '#6b7f84', fontSize: 10.5, lineHeight: 12, fontFamily: FONTS.family.bodySemiBold },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '82%', paddingTop: 8, paddingHorizontal: 16, backgroundColor: '#fff', borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, shadowColor: 'rgb(15,38,45)', shadowOpacity: 0.2, shadowRadius: 40, shadowOffset: { width: 0, height: -12 }, elevation: 24 },
  handle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 14, borderRadius: RADIUS.sm, backgroundColor: '#d5dedd' },
  sheetUser: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingTop: 2, paddingBottom: 14 },
  sheetName: { color: DARK, fontSize: 14, fontFamily: FONTS.family.bodyBold },
  sheetSmall: { color: '#6b7f84', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  item: { alignItems: 'center', gap: 7, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 6, borderRadius: RADIUS.lg },
  itemIcon: { width: 44, height: 44, borderRadius: RADIUS.lg, backgroundColor: '#eef6f6', alignItems: 'center', justifyContent: 'center' },
  itemText: { color: '#3b5258', fontSize: 12, lineHeight: 15, textAlign: 'center', fontFamily: FONTS.family.bodySemiBold },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6 },
});
