// Port of web GuestLoyaltyPage.jsx (mobile view).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, StackGap, TableCard, ToolbarTitle, Pager, usePaged, TitleAction } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDateTime, formatNumber } from '../../services/portalApi';
import { benefitTypeLabel, loyaltyTxnLabel } from '../../utils/labels';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

export default function GuestLoyaltyScreen() {
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  const [profile, setProfile] = useState<any>(null);
  const [benefits, setBenefits] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [txnSearch, setTxnSearch] = useState('');
  const [txnType, setTxnType] = useState('ALL');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [p, b, t] = await Promise.all([
      apiCall('/api/customer/loyalty/profile', { silentError: true }),
      apiCall('/api/customer/loyalty/benefits', { silentError: true }),
      apiCall('/api/customer/loyalty/transactions', { silentError: true }),
    ]);
    if (p.success) setProfile(p.data);
    if (b.success) setBenefits(b.data || []);
    if (t.success) setTransactions(t.data || []);
    if (!p.success || !b.success || !t.success) addToast('Một số thông tin hội viên chưa tải được.', 'warning');
    setLoading(false);
  }, []);
  useEffect(() => { loadData(); }, [loadData]);

  const txnTypes = useMemo(() => Array.from(new Set(transactions.map((t) => t.txnType).filter(Boolean))), [transactions]);
  const filtered = transactions.filter((t) => {
    const matchType = txnType === 'ALL' || t.txnType === txnType;
    const q = txnSearch.trim().toLowerCase();
    return matchType && (!q || `${t.txnType || ''} ${t.note || ''}`.toLowerCase().includes(q));
  });
  const benefitPager = usePaged(benefits, 5);
  const txnPager = usePaged(filtered, 5);

  const nextTierPoints = profile?.pointsToNextTier || 0;
  const currentScore = profile?.currentScore || 0;
  const progress = profile?.nextTierName ? Math.min(100, Math.max(5, Math.round((currentScore / (currentScore + nextTierPoints)) * 100))) : 100;

  return (
    <PortalPage onRefresh={loadData} refreshing={loading && !!profile}>
      <PageTitle title="Đặc Quyền Hội Viên" subtitle="Chương trình tri ân khách hàng — Theo dõi điểm tích lũy, các bậc quyền lợi và nâng tầm trải nghiệm nghỉ dưỡng.">
        <TitleAction variant="outline" icon="time-outline" title="Lịch sử đặt phòng" onPress={() => nav.navigate('MyBookings')} />
        <TitleAction icon="refresh" title="Làm mới" onPress={loadData} disabled={loading} />
      </PageTitle>

      {loading && !profile ? <LoadingCard /> : !profile ? (
        <WCard><EmptyState icon="diamond-outline" action={<WButton icon="refresh" title="Tải lại" onPress={loadData} style={{ marginTop: 14 }} />}>Chưa thể tải dữ liệu hội viên. Vui lòng bấm "Làm mới" để thử lại.</EmptyState></WCard>
      ) : (
        <StackGap>
          {/* VIP card */}
          <View style={s.vip}>
            <View style={s.vipGlow} />
            <View style={s.vipTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="diamond-outline" size={25.6} color={COLORS.secondary} />
                <View>
                  <AppText style={s.vipBrand}>AZURE BAY</AppText>
                  <AppText style={s.vipBrandSmall}>ĐẶC QUYỀN HỘI VIÊN</AppText>
                </View>
              </View>
              <View style={s.tierBadge}>
                <Ionicons name="shield-checkmark-outline" size={13} color={COLORS.secondary} />
                <AppText style={s.tierText}>{(profile.tierName || profile.tierCode || 'HỘI VIÊN').toUpperCase()}</AppText>
              </View>
            </View>
            <View style={s.chip} />
            <View style={{ gap: 16 }}>
              <View>
                <AppText style={s.holder}>{(user?.fullName || profile.customerName || user?.username || 'Thành viên quý').toUpperCase()}</AppText>
                <AppText style={s.since}>Thành viên từ: {profile.memberSince ? new Date(profile.memberSince).toLocaleDateString('vi-VN') : 'Hôm nay'}</AppText>
              </View>
              <View style={s.points}>
                <AppText style={s.pointsLabel}>ĐIỂM TÍCH LŨY</AppText>
                <AppText style={s.pointsValue}>{formatNumber(currentScore)}</AppText>
              </View>
            </View>
            <View style={s.progressBox}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginBottom: 12 }}>
                <AppText style={s.progressText}>
                  {profile.nextTierName ? (
                    <>Cần tích lũy thêm <AppText style={s.strong}>{formatNumber(nextTierPoints)} điểm</AppText> để đạt hạng <AppText style={s.strong}>{profile.nextTierName}</AppText></>
                  ) : 'Bạn đang ở hạng thẻ cao cấp nhất. Trân trọng cảm ơn sự gắn bó của quý khách!'}
                </AppText>
                <AppText style={s.progressText}>{progress}%</AppText>
              </View>
              <View style={s.bar}><View style={[s.fill, { width: `${progress}%` }]} /></View>
            </View>
          </View>

          {/* Benefits */}
          <WCard>
            <ToolbarTitle icon="gift-outline" title="Quyền lợi theo hạng của bạn" />
            {benefits.length === 0 ? (
              <View style={s.emptyLoyalty}>
                <View style={s.emptyIcon}><Ionicons name="lock-closed-outline" size={24} color={COLORS.primary} /></View>
                <AppText style={s.emptyH5}>Hạng {profile.tierName || 'Sò Biển'} — Hạng thành viên khởi đầu</AppText>
                <AppText style={s.emptyP}>Quý khách đang ở hạng thẻ khởi đầu (0 điểm). Hạng này chưa tích hợp sẵn các đặc quyền trực tiếp. Hãy tích lũy điểm qua các lần đặt phòng và sử dụng dịch vụ tại resort để mở khóa các đặc quyền cao cấp bên dưới!</AppText>
                <View style={{ gap: 8, alignSelf: 'stretch' }}>
                  <Unlock tone="info" badge="Hạng Sao Biển (10 điểm)" text="Giảm 5% giá phòng đặt trực tiếp" />
                  <Unlock tone="warning" badge="Hạng San Hô (30 điểm)" text="Giảm 10% phòng & Miễn phí giặt ủi 2 lần/năm" />
                  <Unlock tone="primary" badge="Hạng Ngọc Trai (80 điểm)" text="Giảm 15% phòng VIP & Tặng 1 đêm nghỉ miễn phí" />
                </View>
              </View>
            ) : (
              <>
                {benefitPager.rows.map((b, i) => (
                  <TableCard key={b.tierBenefitId ?? i} last={i === benefitPager.rows.length - 1}>
                    <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{b.benefitName}</AppText>
                    <AppText style={s.cell}>{b.description || (b.discountPercent ? `Giảm ${b.discountPercent}% chi phí dịch vụ` : benefitTypeLabel(b.benefitType))}</AppText>
                    <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <AppText style={s.cell}>Số lượt áp dụng:</AppText>
                      {b.remainingQuota != null ? <AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>{b.remainingQuota}</AppText> : <Badge tone="success">Không giới hạn</Badge>}
                    </View>
                  </TableCard>
                ))}
                <Pager {...benefitPager} />
              </>
            )}
          </WCard>

          {/* Transactions */}
          <WCard>
            <ToolbarTitle icon="time-outline" title="Lịch sử biến động điểm" />
            <View style={{ padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
              <View style={s.search}>
                <Ionicons name="search" size={14} color={COLORS.textMuted} style={{ position: 'absolute', left: 12, top: 13 }} />
                <TextInput style={s.searchInput} placeholder="Tìm theo loại, nội dung ghi chú..." placeholderTextColor={COLORS.textMuted} value={txnSearch} onChangeText={setTxnSearch} accessibilityLabel="Tìm giao dịch điểm" />
              </View>
              <SelectField ariaLabel="Lọc loại giao dịch" icon="funnel-outline" value={txnType} onChange={setTxnType} options={[{ value: 'ALL', label: 'Tất cả loại giao dịch' }, ...txnTypes.map((t) => ({ value: t, label: loyaltyTxnLabel(t) }))]} />
            </View>
            {filtered.length === 0 ? (
              <EmptyState icon="file-tray-outline">{transactions.length === 0 ? 'Chưa có giao dịch tích lũy điểm thưởng nào.' : 'Không tìm thấy giao dịch nào khớp với bộ lọc.'}</EmptyState>
            ) : (
              <>
                {txnPager.rows.map((it, i) => {
                  const score = Number(it.scoreEarned || 0);
                  const color = score > 0 ? COLORS.success : score < 0 ? COLORS.error : COLORS.text;
                  return (
                    <TableCard key={it.txnId ?? i} last={i === txnPager.rows.length - 1}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Badge tone="primary">{loyaltyTxnLabel(it.txnType)}</Badge>
                        <AppText style={{ color, fontSize: 14, fontFamily: FONTS.family.bodyBold }}>{score > 0 ? '+' : ''}{formatNumber(score)}</AppText>
                      </View>
                      <AppText style={[s.cell, { marginTop: 8 }]}>{formatDateTime(it.createdAt)}</AppText>
                      <AppText style={{ fontSize: FONTS.sizes.sm, color: COLORS.text, marginTop: 2 }}>{it.note || '—'}</AppText>
                    </TableCard>
                  );
                })}
                <Pager {...txnPager} />
              </>
            )}
          </WCard>
        </StackGap>
      )}
    </PortalPage>
  );
}

function Unlock({ tone, badge, text }: { tone: any; badge: string; text: string }) {
  return (
    <View style={s.unlock}>
      <Badge tone={tone}>{badge}</Badge>
      <AppText style={{ fontSize: 12, color: COLORS.text }}>{text}</AppText>
    </View>
  );
}

const s = StyleSheet.create({
  vip: { backgroundColor: '#1e5561', borderRadius: RADIUS.xl, paddingVertical: 24, paddingHorizontal: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,230,191,0.2)', shadowColor: '#123841', shadowOpacity: 0.25, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  vipGlow: { position: 'absolute', top: -60, right: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,230,191,0.1)' },
  vipTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 24 },
  vipBrand: { color: '#fff', fontFamily: FONTS.family.heading, fontSize: 20, letterSpacing: 2.4 },
  vipBrandSmall: { fontSize: 9, letterSpacing: 1.8, color: 'rgba(255,255,255,0.65)' },
  tierBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: 'rgba(255,230,191,0.18)', borderWidth: 1, borderColor: 'rgba(255,230,191,0.35)' },
  tierText: { color: COLORS.secondary, fontSize: 12, fontFamily: FONTS.family.bodyBold, letterSpacing: 0.96 },
  chip: { width: 44, height: 32, borderRadius: RADIUS.sm, backgroundColor: '#e1c368', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', marginBottom: 24 },
  holder: { color: '#fff', fontSize: 18, fontFamily: FONTS.family.bodySemiBold, letterSpacing: 0.72 },
  since: { fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 3 },
  points: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: RADIUS.md },
  pointsLabel: { fontSize: 11, letterSpacing: 0.66, color: 'rgba(255,255,255,0.7)' },
  pointsValue: { fontSize: 25.6, fontFamily: FONTS.family.bodyBold, color: COLORS.secondary },
  progressBox: { marginTop: 24, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  progressText: { flexShrink: 1, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.8)' },
  strong: { color: '#fff', fontFamily: FONTS.family.bodyBold },
  bar: { height: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999, backgroundColor: COLORS.secondary },
  cell: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  emptyLoyalty: { padding: 24, margin: 20, alignItems: 'center', backgroundColor: '#fff', borderRadius: RADIUS.md, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.border },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: COLORS.primarySubtle, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyH5: { fontFamily: FONTS.family.headingSemiBold, fontSize: 16, color: COLORS.primaryDark, marginBottom: 6, textAlign: 'center' },
  emptyP: { fontSize: 13, lineHeight: 20, color: COLORS.textLight, textAlign: 'center', marginBottom: 16 },
  unlock: { gap: 6, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.sm },
  search: { position: 'relative' },
  searchInput: { height: 40, paddingLeft: 36, paddingRight: 12, fontSize: 13, color: COLORS.text, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
});
