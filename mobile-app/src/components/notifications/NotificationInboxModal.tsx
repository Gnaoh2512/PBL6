// Notification inbox as a bottom-sheet modal (replaces the old full-page Notifications screen).
// Visibility lives in useNotificationStore so the bell, the "Thêm" sheet and push taps can all open it.
// Row styling mirrors the web inbox (NotificationInboxPage.css / NotificationInboxModal.css).
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { addToast } from '../common/Toast';
import { NotificationItem, notificationService } from '../../services/notificationService';
import { useNotificationStore } from '../../store/useNotificationStore';
import { hasNotificationTarget, openNotificationTarget } from '../../navigation/notificationNavigation';
import { COLORS, FONTS } from '../../utils/constants';
import { formatDateTime } from '../../utils/dateUtils';

const PAGE_SIZE = 20;

export default function NotificationInboxModal() {
  const insets = useSafeAreaInsets();
  const visible = useNotificationStore((st) => st.inboxOpen);
  const close = useNotificationStore((st) => st.closeInbox);
  const unreadCount = useNotificationStore((st) => st.unreadCount);
  const refreshUnreadCount = useNotificationStore((st) => st.refreshUnreadCount);
  const setUnreadCount = useNotificationStore((st) => st.setUnreadCount);

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async (pageNumber = 0, append = false) => {
    try {
      const result = await notificationService.list(pageNumber, PAGE_SIZE);
      setItems((cur) => (append ? [...cur, ...(result.content || [])] : result.content || []));
      setPage(result.page?.number ?? pageNumber);
      setTotalPages(result.page?.totalPages ?? 0);
      await refreshUnreadCount();
    } catch (error: any) {
      addToast(error?.message || 'Không thể tải thông báo.', 'error');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [refreshUnreadCount]);

  // fresh first page every time the modal opens
  useEffect(() => {
    if (visible) { setLoading(true); setItems([]); load(0, false); }
  }, [visible, load]);

  const loadMore = () => {
    if (!loadingMore && page + 1 < totalPages) { setLoadingMore(true); load(page + 1, true); }
  };

  const markAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setItems((cur) => cur.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (error: any) { addToast(error?.message || 'Không thể cập nhật thông báo.', 'error'); }
  };

  const open = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await notificationService.markRead(item.id);
        setItems((cur) => cur.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
        await refreshUnreadCount();
      } catch (error: any) { addToast(error?.message || 'Không thể đánh dấu đã đọc.', 'error'); }
    }
    if (hasNotificationTarget(item.type)) {
      close();
      openNotificationTarget({ type: item.type, targetId: item.targetId });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Đóng thông báo" />
      </View>
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={s.handle} />

        <View style={s.header}>
          <View style={s.headIcon}><Ionicons name="notifications" size={20} color={COLORS.primary} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText style={s.title}>Thông báo</AppText>
            <AppText style={s.sub}>{unreadCount ? `${unreadCount} thông báo chưa đọc` : 'Bạn đã xem hết thông báo.'}</AppText>
          </View>
          <TouchableOpacity style={s.close} onPress={close} accessibilityRole="button" accessibilityLabel="Đóng" activeOpacity={0.6}>
            <Ionicons name="close" size={22} color={COLORS.textLight} />
          </TouchableOpacity>
        </View>

        <ScrollView style={s.list} contentContainerStyle={s.listContent} showsVerticalScrollIndicator={false} onScroll={({ nativeEvent: e }) => {
          if (e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - 80) loadMore();
        }} scrollEventThrottle={200}>
          {loading ? (
            <View style={s.state}><ActivityIndicator color={COLORS.primary} /></View>
          ) : items.length === 0 ? (
            <View style={s.state}>
              <View style={s.emptyIcon}><Ionicons name="notifications-outline" size={34} color={COLORS.primary} /></View>
              <AppText style={s.emptyTitle}>Chưa có thông báo nào</AppText>
              <AppText style={s.emptyHint}>Cập nhật về đặt phòng và dịch vụ của bạn sẽ xuất hiện tại đây.</AppText>
            </View>
          ) : (
            items.map((item) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.7}
                onPress={() => open(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.isRead ? '' : 'Chưa đọc. '}${item.title}`}
                style={[s.item, !item.isRead && s.itemUnread]}
              >
                <View style={s.icon}>
                  <Ionicons name={item.isRead ? 'notifications-outline' : 'notifications'} size={17} color={COLORS.primary} />
                </View>
                <View style={s.copy}>
                  <AppText style={s.itemTitle}>{item.title}</AppText>
                  {!!item.body && <AppText style={s.itemBody}>{item.body}</AppText>}
                  <AppText style={s.time}>{formatDateTime(item.createdAt)}</AppText>
                </View>
                {!item.isRead && <View style={s.dot} />}
              </TouchableOpacity>
            ))
          )}
          {loadingMore && <View style={{ paddingVertical: 14 }}><ActivityIndicator color={COLORS.primary} /></View>}
        </ScrollView>

        {unreadCount > 0 && (
          <View style={s.footer}>
            <TouchableOpacity style={s.markAll} onPress={markAllRead} activeOpacity={0.7} accessibilityRole="button">
              <Ionicons name="checkmark-done-outline" size={16} color={COLORS.primary} />
              <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.markAllText}>Đánh dấu tất cả đã đọc</AppText>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(15,38,45,0.5)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: '60%', maxHeight: '90%', paddingTop: 8, backgroundColor: '#fff', borderTopLeftRadius: 2, borderTopRightRadius: 2, shadowColor: 'rgb(15,38,45)', shadowOpacity: 0.2, shadowRadius: 40, shadowOffset: { width: 0, height: -12 }, elevation: 24 },
  handle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 10, borderRadius: 2, backgroundColor: '#d5dedd' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 6, paddingBottom: 14, paddingLeft: 18, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  headIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySubtle },
  title: { color: COLORS.primaryDark, fontFamily: FONTS.family.headingSemiBold, fontSize: FONTS.sizes.xl },
  sub: { marginTop: 1, color: COLORS.textMuted, fontSize: 12 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  list: { flexGrow: 1, flexShrink: 1 },
  listContent: { flexGrow: 1 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 32 },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 6, backgroundColor: COLORS.primarySubtle },
  emptyTitle: { color: COLORS.text, fontSize: 16, fontFamily: FONTS.family.bodySemiBold },
  emptyHint: { maxWidth: 270, color: COLORS.textMuted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 16, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight, backgroundColor: '#fff' },
  itemUnread: { backgroundColor: '#f4fbfc' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySubtle },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  itemTitle: { color: COLORS.text, fontSize: 14, fontFamily: FONTS.family.bodySemiBold },
  itemBody: { color: COLORS.textLight, fontSize: 13, lineHeight: 20 },
  time: { color: COLORS.textMuted, fontSize: 11 },
  dot: { width: 8, height: 8, marginTop: 6, borderRadius: 4, backgroundColor: COLORS.primary },
  footer: { paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  markAll: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(41,108,122,0.45)', borderRadius: 2 },
  markAllText: { color: COLORS.primary, fontSize: 14, fontFamily: FONTS.family.bodySemiBold },
});
