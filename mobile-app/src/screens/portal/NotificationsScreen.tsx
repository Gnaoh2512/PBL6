import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { addToast } from '../../components/common/Toast';
import { EmptyState, PageTitle, PortalPage } from '../../components/ui/PortalUI';
import { WButton, WCard } from '../../components/ui/WebUI';
import { NotificationItem, notificationService } from '../../services/notificationService';
import { useNotificationStore } from '../../store/useNotificationStore';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';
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
      <PageTitle title="Thông báo" subtitle={unreadCount ? `${unreadCount} thông báo chưa đọc` : 'Hộp thư thông báo của bạn'}>
        {unreadCount > 0 && <WButton title="Đánh dấu tất cả đã đọc" icon="checkmark-done-outline" variant="outline" onPress={markAllRead} />}
      </PageTitle>
      {loading ? <WCard style={{ padding: 30, alignItems: 'center' }}><ActivityIndicator color={COLORS.primary} /></WCard>
        : items.length === 0 ? <WCard><EmptyState icon="notifications-outline">Bạn chưa có thông báo nào.</EmptyState></WCard>
          : <View style={{ gap: 10 }}>
            {items.map((item) => (
              <TouchableOpacity key={item.id} activeOpacity={0.75} onPress={() => open(item)}>
                <WCard style={{ padding: 15, borderLeftWidth: 4, borderLeftColor: item.isRead ? COLORS.border : COLORS.primary }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                    <Ionicons name={item.isRead ? 'notifications-outline' : 'notifications'} size={20} color={item.isRead ? COLORS.textMuted : COLORS.primary} style={{ marginTop: 2 }} />
                    <View style={{ flex: 1, gap: 5 }}>
                      <AppText style={{ fontFamily: FONTS.family.bodySemiBold, color: COLORS.text }}>{item.title}</AppText>
                      {!!item.body && <AppText style={{ color: COLORS.textLight, lineHeight: 20 }}>{item.body}</AppText>}
                      <AppText style={{ color: COLORS.textMuted, fontSize: 12 }}>{new Date(item.createdAt).toLocaleString()}</AppText>
                    </View>
                    {!item.isRead && <View style={{ width: 8, height: 8, borderRadius: RADIUS.md, backgroundColor: COLORS.primary, marginTop: 6 }} />}
                  </View>
                </WCard>
              </TouchableOpacity>
            ))}
            {page + 1 < totalPages && <WButton title={loadingMore ? 'Đang tải…' : 'Tải thêm'} variant="outline" onPress={loadMore} disabled={loadingMore} />}
          </View>}
    </PortalPage>
  );
}
