// Port of web PortalLayout.jsx mobile bottom bar (.portal-tabbar) + "Thêm" bottom sheet (.portal-sheet).
// Same bar for every role: first 4 portal links + "Thêm". Signed-out visitors get Home / Rooms / Profile.
import React, { useEffect, useState } from 'react';
import { View, TouchableOpacity, Modal, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { addToast } from '../common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';
import { PORTAL_LINKS, PORTAL_TITLES, PORTAL_HOME, PUBLIC_ROUTES, PortalLink, portalTypeOfRoute } from '../../navigation/portalConfig';
import { PortalType, hasRole, normalizeRole, portalTypeForRole, roleLabel } from '../../utils/roles';
import { FONTS, RADIUS } from '../../utils/constants';
import { useNotificationStore } from '../../store/useNotificationStore';

const OCEAN = '#296c7a';
const DARK = '#174751';
const LINE = '#e3e9e7';

// Visitors (signed out): only Home / Rooms / Profile — "Lịch sử" and "Liên hệ" removed
const VISITOR_TABS: PortalLink[] = [
  { route: 'Home', label: 'Trang chủ', icon: 'home-outline' },
  { route: 'Rooms', label: 'Phòng', icon: 'bed-outline' },
  { route: 'Profile', label: 'Cá nhân', icon: 'person-outline' },
];

const initialsOf = (name?: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'AB';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export function PortalAvatar({ name, size = 34 }: { name?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: OCEAN, alignItems: 'center', justifyContent: 'center' }}>
      <AppText style={{ color: '#fff', fontSize: 10, fontFamily: FONTS.family.bodySemiBold }}>{initialsOf(name)}</AppText>
    </View>
  );
}

export default function RoleTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((st) => st.user);
  const unreadCount = useNotificationStore((st) => st.unreadCount);
  const openInbox = useNotificationStore((st) => st.openInbox);
  const [sheetOpen, setSheetOpen] = useState(false);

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
  // wait for the sheet to finish dismissing before presenting the inbox modal (iOS can't stack two)
  const showInbox = () => { setSheetOpen(false); setTimeout(openInbox, 300); };

  const switchTarget =
    type === 'admin' ? { label: 'Mở cổng nhân viên', route: PORTAL_HOME.staff, icon: 'people-outline' }
      : type === 'staff' && (role === 'ADMIN' || role === 'MANAGER') ? { label: 'Mở cổng quản trị', route: PORTAL_HOME.admin, icon: 'shield-checkmark-outline' }
        : null;

  const logout = async () => {
    setSheetOpen(false);
    await authService.logout();
    addToast('Đã đăng xuất thành công', 'info');
    navigation.getParent()?.navigate('Auth');
  };

  const Tab = ({ link, active, onPress, label }: { link: { icon: string }; active: boolean; onPress: () => void; label: string }) => (
    <TouchableOpacity style={s.tab} onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <View style={[s.tabIcon, active && { backgroundColor: 'rgba(41,108,122,0.14)' }]}>
        <Ionicons name={(active ? String(link.icon).replace('-outline', '') : link.icon) as any} size={19} color={active ? OCEAN : '#6b7f84'} />
      </View>
      <AppText numberOfLines={1} style={[s.tabLabel, active && { color: OCEAN }]}>{label}</AppText>
    </TouchableOpacity>
  );

  return (
    <>
      <View style={[s.bar, { height: 60 + insets.bottom, paddingBottom: insets.bottom }]}>
        {tabs.map((l) => (
          <Tab key={l.route} link={l} active={activeRoute === l.route} onPress={() => go(l.route)} label={l.short || l.label} />
        ))}
        {user && moreLinks.length >= 0 && (
          <Tab link={{ icon: moreActive ? 'apps' : 'apps-outline' }} active={moreActive} onPress={() => setSheetOpen((v) => !v)} label="Thêm" />
        )}
      </View>

      <Modal visible={sheetOpen} transparent animationType="none" onRequestClose={() => setSheetOpen(false)}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,38,45,0.45)' }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
        </View>
        <View style={[s.sheet, { paddingBottom: 16 + insets.bottom }]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View style={s.handle} />
            <View style={s.sheetUser}>
              <PortalAvatar name={user?.fullName || user?.username} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText numberOfLines={1} style={s.sheetName}>{user?.fullName || user?.username}</AppText>
                <AppText style={s.sheetSmall}>{roleLabel(user?.role, PORTAL_TITLES[type])}</AppText>
              </View>
            </View>

            {user && (
              <View style={s.grid}>
                {[...moreLinks, { route: 'Notifications', label: 'Thông báo', icon: 'notifications-outline' }].map((l) => {
                  const active = activeRoute === l.route;
                  return (
                    <TouchableOpacity key={l.route} style={[s.item, active && { backgroundColor: 'rgba(41,108,122,0.08)' }]} onPress={() => (l.route === 'Notifications' ? showInbox() : go(l.route))} activeOpacity={0.7}>
                      <View style={[s.itemIcon, active && { backgroundColor: OCEAN }]}>
                        <Ionicons name={l.icon as any} size={20} color={active ? '#fff' : OCEAN} />
                        {l.route === 'Notifications' && unreadCount > 0 && <View style={s.badge}><AppText style={s.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</AppText></View>}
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
              <Row icon="arrow-back" label="Về trang khách sạn" onPress={() => go('Home')} />
              <Row icon="log-out-outline" label="Đăng xuất" danger onPress={logout} />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

function Row({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  const color = danger ? '#c0392b' : '#3b5258';
  return (
    <TouchableOpacity style={s.row} onPress={onPress} activeOpacity={0.6}>
      <View style={{ width: 22, alignItems: 'center' }}><Ionicons name={icon as any} size={17} color={danger ? '#c0392b' : '#6b7f84'} /></View>
      <AppText style={{ color, fontSize: 14, fontFamily: FONTS.family.bodyMedium }}>{label}</AppText>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 6, paddingHorizontal: 6, backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: LINE, shadowColor: 'rgb(23,71,81)', shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: -6 }, elevation: 12 },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabIcon: { width: 48, height: 28, borderRadius: RADIUS.lg, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { maxWidth: '100%', paddingHorizontal: 2, color: '#6b7f84', fontSize: 10.5, lineHeight: 12, fontFamily: FONTS.family.bodySemiBold },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '82%', paddingTop: 8, paddingHorizontal: 16, backgroundColor: '#fff', borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, shadowColor: 'rgb(15,38,45)', shadowOpacity: 0.2, shadowRadius: 40, shadowOffset: { width: 0, height: -12 }, elevation: 24 },
  handle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 14, borderRadius: RADIUS.sm, backgroundColor: '#d5dedd' },
  sheetUser: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingTop: 2, paddingBottom: 14 },
  sheetName: { color: DARK, fontSize: 14, fontFamily: FONTS.family.bodySemiBold },
  sheetSmall: { color: '#6b7f84', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  item: { width: '31.8%', alignItems: 'center', gap: 7, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 6, borderRadius: RADIUS.lg },
  itemIcon: { width: 44, height: 44, borderRadius: RADIUS.lg, backgroundColor: '#eef6f6', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -5, right: -9, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#c0392b', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 9, lineHeight: 12, fontFamily: FONTS.family.bodySemiBold },
  itemText: { color: '#3b5258', fontSize: 12, lineHeight: 15, textAlign: 'center', fontFamily: FONTS.family.bodySemiBold },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6 },
});
