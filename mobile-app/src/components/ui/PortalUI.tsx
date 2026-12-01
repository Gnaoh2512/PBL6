// Shared building blocks for portal pages (.ops-page / .hc-page-title / .hc-card / tables-as-cards on mobile).
import React, { useState } from 'react';
import { View, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, RefreshControl, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import PortalHeader from '../layout/PortalHeader';
import AssistantFab from './AssistantFab';
import { WButton, WCard } from './WebUI';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

/** Portal screen: header + ScrollView with .portal-main .ops-page padding (18 14 28). */
export function PortalPage({ children, onRefresh, refreshing }: { children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <PortalHeader />
      <ScrollView
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} /> : undefined}
      >
        {children}
      </ScrollView>
      <AssistantFab />
    </View>
  );
}

export function PageTitle({ title, subtitle, children, divider = true }: { title: string; subtitle?: string; children?: React.ReactNode; divider?: boolean }) {
  return (
    <View style={[s.titleWrap, divider && s.titleDivider]}>
      <AppText style={s.h2}>{title}</AppText>
      {!!subtitle && <AppText style={s.sub}>{subtitle}</AppText>}
      {children ? <View style={s.actions}>{children}</View> : null}
    </View>
  );
}
/** button inside the .hc-title-actions group: equal share of the row */
export const TitleAction = ({ style, ...p }: React.ComponentProps<typeof WButton>) => (
  <WButton {...p} fullWidth={false} style={[{ flexGrow: 1, flexBasis: '47%', minWidth: 0, paddingHorizontal: 10 }, style as any]} />
);

export function LoadingCard() {
  return <WCard style={{ paddingVertical: 40, alignItems: 'center' }}><ActivityIndicator color={COLORS.primary} /></WCard>;
}

export function ToolbarTitle({ icon, title, right }: { icon?: keyof typeof Ionicons.glyphMap; title: string; right?: React.ReactNode }) {
  return (
    <View style={s.cardHeader}>
      <View style={s.toolbarTitle}>
        {icon ? <Ionicons name={icon} size={18} color={COLORS.primary} /> : null}
        <AppText style={s.toolbarText}>{title}</AppText>
      </View>
      {right}
    </View>
  );
}

export function CardBody({ children, flush, style }: { children: React.ReactNode; flush?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ padding: flush ? 0 : 16 }, style]}>{children}</View>;
}

export function EmptyState({ icon, children, action }: { icon?: keyof typeof Ionicons.glyphMap; children: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      {icon ? <Ionicons name={icon} size={44} color={COLORS.textMuted} style={{ opacity: 0.3, marginBottom: 12 }} /> : null}
      <AppText style={{ color: COLORS.textMuted, textAlign: 'center' }}>{children}</AppText>
      {action}
    </View>
  );
}

export const StackGap = ({ children }: { children: React.ReactNode }) => <View style={{ gap: 24 }}>{children}</View>;

export function StatIcon({ icon, tone, size = 48 }: { icon: keyof typeof Ionicons.glyphMap; tone: 'primary' | 'info' | 'success' | 'warning'; size?: number }) {
  const t = { primary: [COLORS.primarySubtle, COLORS.primary], info: [COLORS.infoBackground, COLORS.info], success: [COLORS.successBackground, COLORS.success], warning: [COLORS.warningBackground, COLORS.warning] }[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: RADIUS.md, backgroundColor: t[0], alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size * 0.45} color={t[1]} />
    </View>
  );
}

/** Table row rendered as a stacked card line (mobile.css turns .hc-table into cards) */
export function KV({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <View style={[s.kv, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
      <AppText style={s.kvLabel}>{label}</AppText>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>{typeof children === 'string' ? <AppText style={s.kvValue}>{children}</AppText> : children}</View>
    </View>
  );
}
export function TableCard({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return <View style={[s.tableCard, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.border }]}>{children}</View>;
}

/** Client-side pagination (web TablePagination) */
export function usePaged<T>(items: T[], pageSize = 5) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const cur = Math.min(page, pages);
  return { rows: items.slice((cur - 1) * pageSize, cur * pageSize), page: cur, pages, setPage, total: items.length };
}
export function Pager({ page, pages, setPage, total }: { page: number; pages: number; setPage: (n: number) => void; total: number }) {
  if (pages <= 1) return null;
  return (
    <View style={s.pager}>
      <AppText style={{ color: COLORS.textMuted, fontSize: FONTS.sizes.xs }}>{total} mục</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TouchableOpacity disabled={page <= 1} onPress={() => setPage(page - 1)} style={[s.pgBtn, page <= 1 && { opacity: 0.4 }]}><Ionicons name="chevron-back" size={16} color={COLORS.primary} /></TouchableOpacity>
        <AppText style={{ fontSize: FONTS.sizes.sm }}>{page} / {pages}</AppText>
        <TouchableOpacity disabled={page >= pages} onPress={() => setPage(page + 1)} style={[s.pgBtn, page >= pages && { opacity: 0.4 }]}><Ionicons name="chevron-forward" size={16} color={COLORS.primary} /></TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingTop: 18, paddingHorizontal: 14, paddingBottom: 28 },
  titleWrap: { gap: 6, marginBottom: 24 },
  titleDivider: { paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  h2: { fontFamily: FONTS.family.heading, fontSize: 24, lineHeight: 29, color: COLORS.primaryDark, letterSpacing: -0.24 },
  sub: { fontSize: FONTS.sizes.sm, lineHeight: 21, color: COLORS.textLight },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  cardHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight, backgroundColor: '#fff' },
  toolbarTitle: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  toolbarText: { fontFamily: FONTS.family.headingSemiBold, fontSize: FONTS.sizes.lg, color: COLORS.primaryDark, flexShrink: 1 },
  empty: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 20 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, paddingVertical: 11 },
  kvLabel: { color: COLORS.textLight, fontSize: FONTS.sizes.sm },
  kvValue: { fontFamily: FONTS.family.bodySemiBold, fontSize: FONTS.sizes.sm, color: COLORS.text, textAlign: 'right' },
  tableCard: { paddingVertical: 12, paddingHorizontal: 16 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  pgBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
});

/** .hc-alert (+ ov-notice mobile layout: icon + text, link under the text) */
export function AlertBox({ tone, icon, children, linkLabel, onLink }: { tone: 'success' | 'warning' | 'error'; icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode; linkLabel?: string; onLink?: () => void }) {
  const c = { success: [COLORS.successBackground, COLORS.success, '#17542d'], warning: [COLORS.warningBackground, COLORS.warning, '#7d5700'], error: [COLORS.errorBackground, COLORS.error, '#8c1d10'] }[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14, paddingHorizontal: 18, marginBottom: 24, borderRadius: RADIUS.md, borderLeftWidth: 4, backgroundColor: c[0], borderLeftColor: c[1] }}>
      <Ionicons name={icon} size={18} color={c[1]} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 6 }}>
        <AppText style={{ color: c[2], fontSize: FONTS.sizes.sm, lineHeight: 20 }}>{children}</AppText>
        {linkLabel ? <TouchableOpacity onPress={onLink}><AppText style={s2.link}>{linkLabel}</AppText></TouchableOpacity> : null}
      </View>
    </View>
  );
}
export function OvLink({ children, onPress }: { children: string; onPress: () => void }) {
  return <TouchableOpacity onPress={onPress}><AppText style={s2.link}>{children}</AppText></TouchableOpacity>;
}
const s2 = StyleSheet.create({ link: { color: COLORS.primary, fontSize: 13, fontFamily: FONTS.family.bodySemiBold } });

/** .hc-tab-group */
export function TabGroup({ tabs, value, onChange }: { tabs: { value: string; label: string; icon?: keyof typeof Ionicons.glyphMap }[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', marginBottom: 20, padding: 4, backgroundColor: COLORS.backgroundAlt, borderRadius: RADIUS.md, gap: 4 }}>
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <TouchableOpacity key={t.value} onPress={() => onChange(t.value)} activeOpacity={0.8}
            style={{ flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, borderRadius: RADIUS.sm, backgroundColor: active ? COLORS.surface : 'transparent' }}>
            {t.icon ? <Ionicons name={t.icon} size={15} color={active ? COLORS.primary : COLORS.textLight} /> : null}
            <AppText numberOfLines={1} style={{ fontSize: FONTS.sizes.sm, fontFamily: FONTS.family.bodySemiBold, color: active ? COLORS.primary : COLORS.textLight }}>{t.label}</AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
