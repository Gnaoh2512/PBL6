import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { addToast } from '../../components/common/Toast';
import { PortalPage } from '../../components/ui/PortalUI';
import { WButton, WCard } from '../../components/ui/WebUI';
import { NotificationItem, notificationService } from '../../services/notificationService';
import { useNotificationStore } from '../../store/useNotificationStore';
import { COLORS, FONTS } from '../../utils/constants';
import { formatDateTime } from '../../utils/dateUtils';
import { openNotificationTarget } from '../../navigation/notificationNavigation';

const PAGE_SIZE = 20;

export default function NotificationsScreen() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const refreshUnreadCount = useNotificationStore((s) => s.refreshUnreadCount);
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);

  const load = useCallback(async (pageNumber = 0, replace = true) => {
    try {
      const result = await notificationService.list(pageNumber, PAGE_SIZE);
      setItems((current) => replace ? result.content || [] : [...current, ...(result.content || [])]);
      setPage(result.page?.number ?? pageNumber);
      setTotalPages(result.page?.totalPages ?? 0);
      await refreshUnreadCount();
    } catch (error: any) {
      addToast(error?.message || 'Không thể tải thông báo.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => { load(); }, [load]);

  const refresh = () => { setRefreshing(true); load(0, true); };
  const loadMore = () => {
    if (!loadingMore && page + 1 < totalPages) { setLoadingMore(true); load(page + 1, false); }
  };

  const markAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch (error: any) { addToast(error?.message || 'Không thể cập nhật thông báo.', 'error'); }
  };

  const open = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await notificationService.markRead(item.id);
        setItems((current) => current.map((n) => n.id === item.id ? { ...n, isRead: true } : n));
        await refreshUnreadCount();
      } catch (error: any) { addToast(error?.message || 'Không thể đánh dấu đã đọc.', 'error'); }
    }
    openNotificationTarget({ type: item.type, targetId: item.targetId });
  };

  return (
    <PortalPage onRefresh={refresh} refreshing={refreshing}>
      {/* web .notification-inbox-card: one bordered card, title block on top, rows separated by hairlines */}
      <WCard style={{ overflow: 'hidden' }}>
        <View style={s.title}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText style={s.eyebrow}>CẬP NHẬT CỦA BẠN</AppText>
            <AppText style={s.h1}>Thông báo</AppText>
            <AppText style={s.sub}>{unreadCount ? `${unreadCount} thông báo chưa đọc` : 'Bạn đã xem hết thông báo.'}</AppText>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity style={s.markAll} onPress={markAllRead} activeOpacity={0.7} accessibilityRole="button">
              <Ionicons name="checkmark-done-outline" size={14} color={COLORS.primary} />
              <AppText style={s.markAllText}>Đọc tất cả</AppText>
            </TouchableOpacity>
          )}
        </View>

        {loading ? (
          <View style={s.state}><ActivityIndicator color={COLORS.primary} /></View>
        ) : items.length === 0 ? (
          <View style={s.state}>
            <Ionicons name="notifications-outline" size={44} color={COLORS.textMuted} style={{ opacity: 0.3, marginBottom: 12 }} />
            <AppText style={{ color: COLORS.textMuted, textAlign: 'center' }}>Bạn chưa có thông báo nào.</AppText>
          </View>
        ) : (
          <View>
            {items.map((item, index) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.7}
                onPress={() => open(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.isRead ? '' : 'Chưa đọc. '}${item.title}`}
                style={[s.item, !item.isRead && s.itemUnread, index === items.length - 1 && page + 1 >= totalPages && { borderBottomWidth: 0 }]}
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
            ))}
          </View>
        )}

        {!loading && page + 1 < totalPages && (
          <View style={s.more}>
            <WButton title={loadingMore ? 'Đang tải…' : 'Tải thêm'} variant="outline" size="sm" onPress={loadMore} disabled={loadingMore} />
          </View>
        )}
      </WCard>
    </PortalPage>
  );
}

// Values mirror NotificationInboxPage.css (<=560px overrides where they exist).
const s = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 21, paddingHorizontal: 17, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  eyebrow: { marginBottom: 5, color: COLORS.primary, fontSize: 10, letterSpacing: 1.4, fontFamily: FONTS.family.bodyBold },
  h1: { color: COLORS.primaryDark, fontFamily: FONTS.family.heading, fontSize: 24, lineHeight: 30 },
  sub: { marginTop: 5, color: COLORS.textMuted, fontSize: 13 },
  markAll: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 13, borderWidth: 1, borderColor: COLORS.border, borderRadius: 3, backgroundColor: '#fff' },
  markAllText: { color: COLORS.primary, fontSize: 12, fontFamily: FONTS.family.bodySemiBold },
  state: { alignItems: 'center', paddingVertical: 58, paddingHorizontal: 20 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight, backgroundColor: '#fff' },
  itemUnread: { backgroundColor: '#f4fbfc' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySubtle },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  itemTitle: { color: COLORS.text, fontSize: 14, fontFamily: FONTS.family.bodySemiBold },
  itemBody: { color: COLORS.textLight, fontSize: 13, lineHeight: 20 },
  time: { color: COLORS.textMuted, fontSize: 11 },
  dot: { width: 8, height: 8, marginTop: 6, borderRadius: 4, backgroundColor: COLORS.primary },
  more: { padding: 14, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
});
