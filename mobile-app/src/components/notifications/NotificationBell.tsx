// Port of web NotificationLink.jsx (.notification-link): 36px circular outlined bell with a red unread badge.
// Also owns keeping the unread count fresh (on sign-in and whenever the app returns to the foreground),
// so the badge is right before the inbox is ever opened.
import React, { useEffect } from 'react';
import { AppState, TouchableOpacity, View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { useAuthStore } from '../../store/useAuthStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { COLORS, FONTS } from '../../utils/constants';

export function useUnreadCountSync() {
  const userId = useAuthStore((st) => st.user?.id ?? st.user?.username);
  const refresh = useNotificationStore((st) => st.refreshUnreadCount);
  const reset = useNotificationStore((st) => st.setUnreadCount);

  useEffect(() => {
    if (userId == null) { reset(0); return; }
    refresh();
    const sub = AppState.addEventListener('change', (status) => { if (status === 'active') refresh(); });
    return () => sub.remove();
  }, [userId, refresh, reset]);
}

export default function NotificationBell({ size = 36 }: { size?: number }) {
  const nav = useNavigation<any>();
  const unread = useNotificationStore((st) => st.unreadCount);
  useUnreadCountSync();

  const label = unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo';
  return (
    <TouchableOpacity
      style={[s.btn, { width: size, height: size, borderRadius: size / 2 }]}
      onPress={() => nav.navigate('CustomerTabs', { screen: 'Notifications' })}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={unread > 0 ? 'notifications' : 'notifications-outline'} size={18} color={COLORS.primary} />
      {unread > 0 && (
        <View style={s.count}>
          <AppText style={s.countText}>{unread > 99 ? '99+' : unread}</AppText>
        </View>
      )}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  btn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  count: { position: 'absolute', top: -6, right: -8, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: COLORS.error, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#fff', fontSize: 9, lineHeight: 12, fontFamily: FONTS.family.bodySemiBold },
});
