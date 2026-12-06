// Shared building blocks for portal pages (.ops-page / .hc-page-title / .hc-card / tables-as-cards on mobile).
import React, { createContext, useContext, useState } from 'react';
import { View, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, RefreshControl, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import PortalHeader from '../layout/PortalHeader';
import AssistantFab from './AssistantFab';
import { WButton, WCard } from './WebUI';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

/** Web `embedded` prop: the page renders inside another page (no header / scroll view / page title). */
export const EmbeddedContext = createContext(false);
export const Embedded = ({ children }: { children: React.ReactNode }) => <EmbeddedContext.Provider value={true}>{children}</EmbeddedContext.Provider>;

/** Portal screen: header + ScrollView with .portal-main .ops-page padding (18 14 28). */
export function PortalPage({ children, onRefresh, refreshing }: { children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  const embedded = useContext(EmbeddedContext);
  if (embedded) return <View style={{ gap: 24 }}>{children}</View>;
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
  if (useContext(EmbeddedContext)) return null;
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
            style={{ flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 8, borderRadius: RADIUS.sm, backgroundColor: active ? COLORS.surface : 'transparent' }}>
            {t.icon ? <Ionicons name={t.icon} size={15} color={active ? COLORS.primary : COLORS.textLight} /> : null}
            <AppText style={{ flexShrink: 1, textAlign: 'center', lineHeight: 17, fontSize: FONTS.sizes.sm, fontFamily: FONTS.family.bodySemiBold, color: active ? COLORS.primary : COLORS.textLight }}>{t.label}</AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/* ====================================================================== */
/* Mobile table-as-card + card header (web mobile.css §5 / §11, TableCardHeader.jsx) */
/* ====================================================================== */

/** <tbody> on mobile: 12 12 0 padding around the stacked cards */
export const RowList = ({ children }: { children: React.ReactNode }) => <View style={{ paddingTop: 12, paddingHorizontal: 12 }}>{children}</View>;

export type RowCardLine = { label: string; value?: React.ReactNode; hide?: boolean };

/**
 * One table row rendered as the web does at <=560px:
 *   [ primary value (tinted header) ]
 *   [ LABEL                   value ]
 *   [ [action] [action]             ]
 */
export function RowCard({ header, lines, actions, onPress, dim }: { header: React.ReactNode; lines: RowCardLine[]; actions?: React.ReactNode; onPress?: () => void; dim?: boolean }) {
  const shown = lines.filter((l) => !l.hide);
  const Wrap: any = onPress ? TouchableOpacity : View;
  return (
    <Wrap activeOpacity={0.75} onPress={onPress} style={[s3.card, dim && { opacity: 0.6 }]}>
      <View style={s3.head}>{typeof header === 'string' ? <AppText style={s3.headText}>{header}</AppText> : header}</View>
      {shown.map((l) => (
        <View key={l.label} style={s3.line}>
          <AppText style={s3.lineLabel}>{l.label.toUpperCase()}</AppText>
          <View style={s3.lineValue}>
            {typeof l.value === 'string' || typeof l.value === 'number' ? <AppText style={s3.lineText}>{l.value}</AppText> : l.value}
          </View>
        </View>
      ))}
      {actions ? <View style={s3.actions}>{actions}</View> : null}
    </Wrap>
  );
}
/** a button inside a RowCard actions footer: buttons share the row (flex 1 1 48%), a single one fills it */
export const RowAction = ({ style, ...p }: React.ComponentProps<typeof WButton>) => (
  <WButton {...p} size="sm" fullWidth={false} style={[{ flexGrow: 1, flexBasis: '47%', minWidth: 0 }, style as any]} />
);

/**
 * TableCardHeader.jsx at <=560px: [icon title (+count) / subtitle][actions + refresh] then the filters stacked one
 * per row. Without a title the refresh button becomes a full-width button under the filters.
 */
export function TableCardHeader({ icon, title, subtitle, count, actions, onRefresh, loading, children }: {
  icon?: keyof typeof Ionicons.glyphMap; title?: string; subtitle?: string; count?: number; actions?: React.ReactNode;
  onRefresh?: () => void; loading?: boolean; children?: React.ReactNode;
}) {
  const refresh = onRefresh ? (
    <WButton size="sm" variant="outline" fullWidth={false} icon="refresh" title="Làm mới" onPress={onRefresh} disabled={loading} style={title ? undefined : { flexGrow: 1 }} />
  ) : null;
  return (
    <View style={s3.tcHead}>
      {title ? (
        <View style={s3.tcTop}>
          <View style={s3.tcTitles}>
            <View style={s3.tcTitleRow}>
              {icon ? <Ionicons name={icon} size={18} color={COLORS.primary} style={{ marginTop: 3 }} /> : null}
              <AppText style={s3.tcTitle}>{title}</AppText>
              {count != null ? <View style={s3.tcCount}><AppText style={s3.tcCountText}>{count}</AppText></View> : null}
            </View>
            {subtitle ? <AppText style={s3.tcSub}>{subtitle}</AppText> : null}
          </View>
          {(actions || refresh) ? <View style={s3.tcActions}>{actions}{refresh}</View> : null}
        </View>
      ) : null}
      {children ? <View style={{ gap: 10 }}>{children}</View> : null}
      {!title && (actions || refresh) ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{actions}{refresh}</View> : null}
    </View>
  );
}

/** .tc-tabcard: card holding a 2-column grid of tab buttons (last odd one spans) and a full-width refresh button */
export function TabCard({ tabs, value, onChange, onRefresh, loading }: { tabs: { value: string; label: string; icon?: keyof typeof Ionicons.glyphMap }[]; value: string; onChange: (v: string) => void; onRefresh?: () => void; loading?: boolean }) {
  return (
    <WCard style={{ padding: 14, gap: 10, marginBottom: 24 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map((t) => (
          <WButton key={t.value} size="sm" fullWidth={false} variant={t.value === value ? 'primary' : 'outline'} icon={t.icon} title={t.label}
            onPress={() => onChange(t.value)} style={{ flexGrow: 1, flexBasis: '47%', minWidth: 0 }} />
        ))}
      </View>
      {onRefresh ? <WButton size="sm" variant="outline" icon="refresh" title="Làm mới" onPress={onRefresh} disabled={loading} /> : null}
    </WCard>
  );
}

/** .ov-task rows (icon tile | copy | chevron) used for alerts and queues */
export function TaskRow({ icon, tone, title, sub, count, onPress, first }: { icon: keyof typeof Ionicons.glyphMap; tone?: 'warn' | 'warning' | 'danger' | 'info' | ''; title: string; sub?: string; count?: number | string; onPress?: () => void; first?: boolean }) {
  const t = tone === 'warn' || tone === 'warning' ? [COLORS.warningBackground, COLORS.warning] : tone === 'danger' ? [COLORS.errorBackground, COLORS.error] : tone === 'info' ? [COLORS.infoBackground, COLORS.info] : [COLORS.primarySubtle, COLORS.primaryDark];
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={onPress} style={[s3.task, !first && { borderTopWidth: 1, borderTopColor: COLORS.borderLight }]}>
      <View style={[s3.taskIco, { backgroundColor: t[0] }]}><Ionicons name={icon} size={18} color={t[1]} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.text }}>{title}</AppText>
        {sub ? <AppText style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 1 }}>{sub}</AppText> : null}
      </View>
      {count != null ? <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 17.6, color: COLORS.text }}>{count}</AppText> : null}
      <Ionicons name="chevron-forward" size={14} color={COLORS.textMuted} />
    </TouchableOpacity>
  );
}

const s3 = StyleSheet.create({
  card: { marginBottom: 12, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md, shadowColor: 'rgb(18,56,65)', shadowOpacity: 0.05, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  head: { paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#f3f8f9' },
  headText: { fontFamily: FONTS.family.bodyBold, fontSize: 13, lineHeight: 19, color: COLORS.text },
  line: { minHeight: 40, flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#eef3f4' },
  lineLabel: { width: '40%', paddingRight: 10, paddingTop: 2, color: COLORS.textMuted, fontSize: 10.5, lineHeight: 15, fontFamily: FONTS.family.bodyBold, letterSpacing: 0.52 },
  lineValue: { flex: 1, alignItems: 'flex-end' },
  lineText: { fontSize: 13, lineHeight: 19, color: COLORS.text, textAlign: 'right' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#eef3f4' },
  tcHead: { gap: 10, padding: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  tcTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10 },
  tcTitles: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 150 },
  tcTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' },
  tcTitle: { flexShrink: 1, fontFamily: FONTS.family.headingSemiBold, fontSize: FONTS.sizes.lg, lineHeight: 24, color: COLORS.primaryDark },
  tcCount: { marginTop: 2, paddingVertical: 2, paddingHorizontal: 10, borderRadius: 999, backgroundColor: COLORS.primarySubtle },
  tcCountText: { fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: COLORS.primary },
  tcSub: { marginTop: 4, fontSize: 12, lineHeight: 18, color: COLORS.textMuted },
  tcActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginLeft: 'auto' },
  task: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 },
  taskIco: { minWidth: 46, height: 46, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.md },
});
