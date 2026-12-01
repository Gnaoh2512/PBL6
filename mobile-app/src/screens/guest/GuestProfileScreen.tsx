// Port of web ProfilePage.jsx (shared by every role, mobile view). Signed-out visitors get a login prompt.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, StackGap, StatIcon, ToolbarTitle, TitleAction } from '../../components/ui/PortalUI';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall } from '../../services/portalApi';
import { PORTAL_HOME } from '../../navigation/portalConfig';
import { normalizeRole, portalTypeForRole } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Quản trị viên', MANAGER: 'Quản lý khách sạn', RECEPTIONIST: 'Nhân viên Lễ tân', HOUSEKEEPING: 'Nhân viên Buồng phòng',
  MAINTENANCE: 'Kỹ thuật & Bảo trì', SERVICE_STAFF: 'Nhân viên Phục vụ', CUSTOMER: 'Khách hàng thành viên',
};

export default function GuestProfileScreen() {
  const nav = useNavigation<any>();
  const cachedUser = useAuthStore((st) => st.user);
  const [user, setUser] = useState<any>(cachedUser);
  const [loading, setLoading] = useState(!!cachedUser);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cachedUser) { setLoading(false); return; }
    let active = true;
    setUser(cachedUser);
    apiCall('/api/auth/me', { silentError: true })
      .then((r) => { if (!active) return; if (r?.success && r.data) setUser(r.data); else setError('Không thể làm mới thông tin tài khoản.'); })
      .catch((e) => { if (active) setError(e.message || 'Không thể tải thông tin tài khoản.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cachedUser]);

  if (!cachedUser) {
    return (
      <PortalPage>
        <PageTitle title="Hồ Sơ Của Tôi" subtitle="Đăng nhập để xem thông tin tài khoản, lịch sử đặt phòng và đặc quyền hội viên tại Azure Bay." divider={false} />
        <WCard>
          <EmptyState icon="person-circle-outline" action={<View style={{ gap: 10, alignSelf: 'stretch', marginTop: 16 }}><WButton icon="log-in-outline" title="Đăng nhập" onPress={() => nav.navigate('Auth', { mode: 'login' })} /><WButton variant="outline" icon="person-add-outline" title="Đăng ký tài khoản" onPress={() => nav.navigate('Auth', { mode: 'register' })} /></View>}>
            Bạn chưa đăng nhập.
          </EmptyState>
        </WCard>
      </PortalPage>
    );
  }

  const role = normalizeRole(user?.role);
  const isCustomer = role === 'CUSTOMER' || role === '';
  const roleText = ROLE_LABEL[role] || 'Thành viên';
  const initials = (user?.fullName || user?.username || 'U').split(/\s+/).map((p: string) => p[0]).slice(0, 2).join('').toUpperCase();
  const isActive = String(user?.status || 'ACTIVE').toUpperCase() === 'ACTIVE';
  const fields: [string, string][] = [
    ['Họ và tên', user?.fullName || 'Chưa cập nhật'], ['Tên đăng nhập', user?.username], ['Địa chỉ Email', user?.email || 'Chưa thiết lập'],
    ['Số điện thoại', user?.phone || 'Chưa thiết lập'], ['Vai trò hệ thống', roleText], ['Trạng thái tài khoản', isActive ? 'Đang hoạt động' : 'Đã khóa'],
  ];

  return (
    <PortalPage>
      <PageTitle title="Hồ Sơ Của Tôi" subtitle="Quản lý thông tin cá nhân, chi tiết liên hệ và trạng thái bảo mật tài khoản tại Azure Bay.">
        <TitleAction variant="outline" icon="arrow-back" title="Quay lại Tổng quan" onPress={() => nav.navigate(PORTAL_HOME[portalTypeForRole(user?.role)])} style={{ flexBasis: '100%' }} />
      </PageTitle>
      {!!error && <View style={s.alert}><AppText style={{ color: '#842029', fontSize: 14 }}>{error}</AppText></View>}
      {loading && !user ? <LoadingCard /> : (
        <StackGap>
          <WCard>
            <ToolbarTitle icon="person-circle-outline" title="Thông tin cá nhân" right={<Badge tone={isActive ? 'success' : 'muted'}>{isActive ? 'Đang hoạt động' : 'Đã khóa'}</Badge>} />
            <CardBody>
              <View style={s.hero}>
                <View style={s.avatar}><AppText style={s.avatarText}>{initials}</AppText></View>
                <View style={{ flex: 1 }}>
                  <AppText style={s.name}>{user?.fullName || user?.username}</AppText>
                  <View style={{ marginTop: 4 }}><Badge tone="primary">{roleText}</Badge></View>
                </View>
              </View>
              <View style={s.fields}>
                {fields.map(([label, value]) => (
                  <View key={label} style={s.field}><AppText style={s.fieldLabel}>{label}</AppText><AppText style={s.fieldValue}>{value}</AppText></View>
                ))}
              </View>
            </CardBody>
            <View style={s.info}>
              <Ionicons name="information-circle-outline" size={15} color={COLORS.primary} />
              <AppText style={{ flex: 1, fontSize: 13, color: COLORS.textMuted }}>Để bảo mật tài khoản, việc thay đổi số điện thoại hoặc email liên kết cần được đối soát bởi Quầy lễ tân hoặc Quản trị viên hệ thống.</AppText>
            </View>
          </WCard>

          {isCustomer && (
            <WCard>
              <ToolbarTitle icon="grid-outline" title="Dịch vụ & Tiện ích liên kết" />
              <LinkRow tone="warning" icon="diamond-outline" title="Đặc quyền hội viên" sub="Xem hạng thẻ, quyền lợi độc quyền và điểm tích lũy" onPress={() => nav.navigate('GuestLoyalty')} />
              <LinkRow tone="info" icon="calendar-outline" title="Lịch sử đặt phòng" sub="Tra cứu các kỳ nghỉ đã và đang diễn ra tại Azure Bay" onPress={() => nav.navigate('MyBookings')} />
              <LinkRow tone="primary" icon="sparkles-outline" title="Dịch vụ & Hóa đơn" sub="Gọi món ăn tại phòng, dịch vụ giặt ủi và theo dõi chi phí" onPress={() => nav.navigate('GuestServices')} last />
            </WCard>
          )}

          <WCard>
            <CardBody style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
              <StatIcon icon="shield-checkmark-outline" tone="info" />
              <View style={{ flex: 1, flexBasis: '70%' }}>
                <AppText style={{ fontSize: 15, fontFamily: FONTS.family.bodyBold, marginBottom: 2 }}>Bảo mật tài khoản</AppText>
                <AppText style={{ fontSize: FONTS.sizes.sm, color: COLORS.textLight }}>Tài khoản của bạn được mã hóa và bảo vệ theo tiêu chuẩn bảo mật của Azure Bay. Hãy đăng xuất sau khi sử dụng trên các thiết bị công cộng.</AppText>
              </View>
              <View style={{ width: '100%' }}><WButton size="sm" variant="outline" icon="call-outline" title="Hotline CSKH: 1900 6868" onPress={() => Linking.openURL('tel:19006868')} /></View>
            </CardBody>
          </WCard>
        </StackGap>
      )}
    </PortalPage>
  );
}

function LinkRow({ tone, icon, title, sub, onPress, last }: { tone: 'primary' | 'info' | 'success' | 'warning'; icon: any; title: string; sub: string; onPress: () => void; last?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.6} style={[s.link, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
      <StatIcon icon={icon} tone={tone} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}><AppText style={{ fontSize: 14, fontFamily: FONTS.family.bodySemiBold }}>{title}</AppText><AppText style={{ color: COLORS.textMuted, fontSize: 12 }}>{sub}</AppText></View>
      <Ionicons name="chevron-forward" size={14} color={COLORS.textMuted} />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  alert: { padding: 12, marginBottom: 20, backgroundColor: '#f8d7da', borderRadius: RADIUS.sm, borderWidth: 1, borderColor: '#f5c2c7' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 18 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 22, fontFamily: FONTS.family.headingSemiBold },
  name: { fontFamily: FONTS.family.heading, fontSize: 21, color: COLORS.primaryDark },
  fields: { gap: 0 },
  field: { paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  fieldLabel: { fontSize: 12, color: COLORS.textMuted },
  fieldValue: { marginTop: 2, fontSize: 14, fontFamily: FONTS.family.bodySemiBold, color: COLORS.text },
  info: { flexDirection: 'row', gap: 8, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  link: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 20 },
});
