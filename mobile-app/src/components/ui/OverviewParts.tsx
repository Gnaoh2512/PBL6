// Port of web pages/portal/overviewParts.jsx (+ the rp-* chart styles of AdminReportsPage.css) for React Native.
// No SVG dependency: bars are Views, the donut is drawn with rotated ring segments.
import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

/* ---------------------------------------------------------------- dates */
const pad2 = (n: number) => String(n).padStart(2, '0');
export const localISODate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const addDays = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return localISODate(new Date(y, m - 1, d + days)); };
export const dayKey = (value: any): string => {
  if (!value) return '';
  if (Array.isArray(value)) return `${value[0]}-${pad2(value[1])}-${pad2(value[2])}`;
  return String(value).slice(0, 10);
};
export const toTime = (value: any): number | null => {
  if (!value) return null;
  if (Array.isArray(value)) return new Date(value[0], value[1] - 1, value[2], value[3] || 0, value[4] || 0).getTime();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
};
export const hhmm = (value: any): string => {
  if (!value) return '';
  if (Array.isArray(value)) return `${pad2(value[0])}:${pad2(value[1] || 0)}`;
  const s = String(value);
  return s.includes('T') ? s.slice(11, 16) : s.slice(0, 5);
};
export const shortDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const names = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return { dow: names[new Date(y, m - 1, d).getDay()], dm: `${pad2(d)}/${pad2(m)}` };
};
export const hoursSince = (value: any) => { const t = toTime(value); return t == null ? 0 : (Date.now() - t) / 3600000; };
export const formatHours = (h: number | null) => {
  if (h == null || Number.isNaN(h)) return '—';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} phút`;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0)} giờ`;
  return `${Math.round(h / 24)} ngày`;
};
export const compactVND = (n: any) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(1)} tỷ`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1)} tr`;
  if (Math.abs(v) >= 1e3) return `${Math.round(v / 1e3)}k`;
  return `${v}`;
};

/* ----------------------------------------------------------- vocabulary */
export const ROOM_STATUS: Record<string, { label: string; color: string }> = {
  AVAILABLE: { label: 'Sẵn sàng', color: COLORS.success }, VACANT: { label: 'Sẵn sàng', color: COLORS.success },
  OCCUPIED: { label: 'Có khách', color: COLORS.error }, CLEANING: { label: 'Đang dọn', color: COLORS.warning },
  MAINTENANCE: { label: 'Bảo trì', color: '#8b5cf6' }, RESERVED: { label: 'Đã đặt', color: COLORS.info },
  OUT_OF_SERVICE: { label: 'Ngừng sử dụng', color: COLORS.textMuted },
};
export type BadgeTone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
export const BOOKING_STATUS: Record<string, { label: string; tone: BadgeTone; color: string }> = {
  PENDING_DEPOSIT: { label: 'Chờ đặt cọc', tone: 'warning', color: COLORS.warning }, CONFIRMED: { label: 'Đã xác nhận', tone: 'success', color: COLORS.success },
  CHECKED_IN: { label: 'Đang lưu trú', tone: 'info', color: COLORS.info }, CHECKED_OUT: { label: 'Đã trả phòng', tone: 'muted', color: COLORS.textMuted },
  CANCELED: { label: 'Đã hủy', tone: 'error', color: COLORS.error }, EXPIRED: { label: 'Hết hạn', tone: 'muted', color: '#94a3b8' },
  NO_SHOW: { label: 'Không đến', tone: 'muted', color: '#b45309' },
};
export const PRIORITY_RANK: Record<string, number> = { URGENT: 1, HIGH: 2, MEDIUM: 3, NORMAL: 3, LOW: 4 };
export const priorityRank = (p: any) => PRIORITY_RANK[String(p || '').toUpperCase()] || 3;
export const TASK_TYPE_META: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; route: string }> = {
  cleaning: { label: 'Dọn phòng', icon: 'sparkles-outline', route: 'StaffRooms' },
  maintenance: { label: 'Bảo trì', icon: 'construct-outline', route: 'StaffMaintenance' },
  service: { label: 'Dịch vụ', icon: 'notifications-outline', route: 'StaffRequests' },
};
export const EQUIPMENT_STATUS: Record<string, { label: string; color: string }> = {
  WORKING: { label: 'Hoạt động tốt', color: COLORS.success }, BROKEN: { label: 'Hỏng', color: COLORS.error },
  UNDER_REPAIR: { label: 'Đang sửa', color: COLORS.warning }, RETIRED: { label: 'Ngừng dùng', color: COLORS.textMuted },
};
export const ROLE_SHORT: Record<string, string> = { MANAGER: 'Quản lý', RECEPTIONIST: 'Lễ tân', HOUSEKEEPING: 'Buồng phòng', MAINTENANCE: 'Kỹ thuật', SERVICE_STAFF: 'Phục vụ', ADMIN: 'Quản trị' };
const CLOSED = ['COMPLETED', 'CONFIRMED', 'CANCELED', 'CANCELLED', 'DONE', 'AWAITING_INSPECTION', 'REJECTED'];
export const isOpenTask = (task: { status?: string }) => !CLOSED.includes(String(task.status || '').toUpperCase());

/** Pull a list out of an allSettled result ({success, data}) */
export const settledList = (r: any): any[] => (r?.status === 'fulfilled' && r.value?.success && Array.isArray(r.value.data) ? r.value.data : []);
export const settledData = (r: any, fallback: any = null) => (r?.status === 'fulfilled' && r.value?.success ? r.value.data : fallback);

/* ----------------------------------------------------------- components */
const ICON_MAP: Record<string, keyof typeof Ionicons.glyphMap> = {
  'bi-door-closed': 'bed-outline', 'bi-people': 'people-outline', 'bi-arrow-left-right': 'swap-horizontal', 'bi-cash-stack': 'cash-outline',
  'bi-list-task': 'list-outline', 'bi-hourglass-split': 'hourglass-outline', 'bi-cpu': 'hardware-chip-outline', 'bi-person-badge': 'id-card-outline',
  'bi-journal-text': 'journal-outline', 'bi-tag': 'pricetag-outline', 'bi-moon-stars': 'moon-outline', 'bi-x-octagon': 'close-circle-outline',
  'bi-person-x': 'person-remove-outline', 'bi-cash-coin': 'cash-outline', 'bi-graph-up-arrow': 'trending-up-outline', 'bi-calendar-range': 'calendar-outline',
  'bi-safe': 'lock-closed-outline', 'bi-box-arrow-in-right': 'enter-outline', 'bi-box-arrow-right': 'exit-outline', 'bi-door-open': 'enter-outline',
  'bi-calendar-plus': 'calendar-outline',
  'bi-lock': 'lock-closed-outline', 'bi-shield-check': 'shield-checkmark-outline', 'bi-activity': 'pulse-outline',
};
export const biIcon = (name?: string): keyof typeof Ionicons.glyphMap => ICON_MAP[name || ''] || 'ellipse-outline';

const TONE_COLOR = { primary: COLORS.primary, success: COLORS.success, warning: COLORS.warning, danger: COLORS.error, info: COLORS.info };

/** .ov-kpis: one card, 1px separators, one metric per row on mobile */
export function KpiStrip({ children }: { children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  return (
    <View style={s.strip}>
      {items.map((c, i) => <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: COLORS.borderLight } : undefined}>{c}</View>)}
    </View>
  );
}
export function Kpi({ label, value, sub, icon, tone = 'primary', onPress, right }: { label: string; value: React.ReactNode; sub?: string; icon?: string; tone?: keyof typeof TONE_COLOR; onPress?: () => void; right?: React.ReactNode }) {
  const Wrap: any = onPress ? TouchableOpacity : View;
  return (
    <Wrap activeOpacity={0.7} onPress={onPress} style={s.kpi}>
      <View style={s.kpiTop}>
        <AppText style={s.kpiLabel}>{label.toUpperCase()}</AppText>
        {right ?? (icon ? <Ionicons name={biIcon(icon)} size={15} color={TONE_COLOR[tone]} /> : null)}
      </View>
      <AppText style={[s.kpiValue, tone === 'danger' && { color: COLORS.error }]}>{value as any}</AppText>
      {sub ? <AppText style={s.kpiSub}>{sub}</AppText> : null}
    </Wrap>
  );
}
/** rp-delta chip */
export function DeltaBadge({ value, unit = '%' }: { value: any; unit?: string }) {
  let text = 'Mới', bg = COLORS.background, fg = COLORS.textMuted;
  if (value != null) {
    const n = Number(value);
    if (Number.isNaN(n) || n === 0) text = `0${unit}`;
    else { const up = n > 0; text = `${up ? '+' : ''}${n.toFixed(1)}${unit}`; bg = up ? 'rgba(22,163,74,0.12)' : 'rgba(220,38,38,0.12)'; fg = up ? '#15803d' : '#b91c1c'; }
  }
  return <View style={{ paddingVertical: 2, paddingHorizontal: 7, borderRadius: RADIUS.sm, backgroundColor: bg }}><AppText style={{ fontSize: 11, fontFamily: FONTS.family.bodyBold, color: fg }}>{text}</AppText></View>;
}

/** Ranking bars (.rp-rank-list) */
export function BarList({ items, total, format = (v: number) => String(v) }: { items: { label: string; value: number; color?: string; hint?: string; sub?: string }[]; total?: number; format?: (v: number) => string }) {
  const max = total ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={{ gap: 14 }}>
      {items.map((item) => (
        <View key={item.label} style={{ gap: 5 }}>
          <View style={s.rankHead}>
            <AppText style={s.rankName}>{item.label}{item.sub ? <AppText style={s.rankSub}> {item.sub}</AppText> : null}</AppText>
          </View>
          <AppText style={s.rankMeta}><AppText style={{ fontFamily: FONTS.family.bodyBold, color: COLORS.text, fontSize: 12 }}>{format(item.value)}</AppText>{item.hint}</AppText>
          <View style={s.track}><View style={{ height: '100%', width: `${Math.min(100, (item.value / max) * 100)}%`, backgroundColor: item.color || COLORS.primary }} /></View>
        </View>
      ))}
    </View>
  );
}
/** rank row whose meta is a free text (reports: "12 đêm · 4 đơn · 1.200.000 ₫ (23%)") */
export function RankRow({ name, sub, meta, pct, color }: { name: string; sub?: string; meta: React.ReactNode; pct: number; color?: string }) {
  return (
    <View style={{ gap: 5 }}>
      <AppText style={s.rankName}>{name}{sub ? <AppText style={s.rankSub}> {sub}</AppText> : null}</AppText>
      <AppText style={s.rankMeta}>{meta}</AppText>
      <View style={s.track}><View style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color || COLORS.primary }} /></View>
    </View>
  );
}

/** Donut + legend list (.rp-donut-layout, column on mobile) */
export function Donut({ segments, centerLabel = 'Tổng', centerValue, format = (v: number) => String(v), pctOf }: {
  segments: { label: string; value: number; color: string; pct?: number }[]; centerLabel?: string; centerValue?: string | number; format?: (v: number) => string; pctOf?: (seg: { value: number; pct?: number }) => number;
}) {
  const SIZE = 176, R = 64 * (SIZE / 180), TH = 22 * (SIZE / 180), N = 120;
  const total = segments.reduce((a, x) => a + Math.max(x.value, 0), 0);
  // colour of each of N ring ticks
  const ticks: string[] = [];
  if (total > 0) {
    let acc = 0;
    segments.forEach((seg) => {
      const v = Math.max(seg.value, 0);
      const from = Math.round((acc / total) * N), to = Math.round(((acc + v) / total) * N);
      for (let i = from; i < to; i++) ticks[i] = seg.color;
      acc += v;
    });
  }
  const tickW = (2 * Math.PI * R) / N + 1.2;
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <View style={{ width: SIZE, height: SIZE }}>
        {Array.from({ length: N }).map((_, i) => (
          <View key={i} style={{ position: 'absolute', left: SIZE / 2 - tickW / 2, top: SIZE / 2 - TH / 2, width: tickW, height: TH, backgroundColor: ticks[i] || '#eef2f4', transform: [{ rotate: `${(i / N) * 360}deg` }, { translateY: -R }] }} />
        ))}
        <View style={{ ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' }}>
          <AppText style={{ fontSize: 11, color: '#64748b', fontFamily: FONTS.family.bodySemiBold }}>{centerLabel}</AppText>
          <AppText style={{ fontSize: 15, color: '#133d46', fontFamily: FONTS.family.bodyBold, marginTop: 2 }}>{String(centerValue ?? total)}</AppText>
        </View>
      </View>
      <View style={{ width: '100%', gap: 10 }}>
        {segments.map((seg) => (
          <View key={seg.label} style={s.donutRow}>
            <View style={s.donutLeft}><View style={[s.swatch, { backgroundColor: seg.color }]} /><AppText style={{ fontSize: 13, color: COLORS.text, flexShrink: 1 }}>{seg.label}</AppText></View>
            <AppText style={{ fontSize: 13, color: COLORS.text }}>
              <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{format(seg.value)}</AppText>
              <AppText style={{ fontSize: 12, color: COLORS.textMuted }}>{`  (${(pctOf ? pctOf(seg) : total ? (seg.value / total) * 100 : 0).toFixed(1)}%)`}</AppText>
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10 }}>
      {items.map((it) => <View key={it.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={[s.swatch, { backgroundColor: it.color }]} /><AppText style={{ fontSize: 12, color: COLORS.textLight }}>{it.label}</AppText></View>)}
    </View>
  );
}

/** Reports-style bar chart: dashed grid, compact axis, tap a column for its summary (hover on the web). */
export function ColumnChart({ columns, format = (v: number) => String(v), height = 240, defaultIndex = null, defaultLabel = '', minWidth = 0, hint, showValues = true, renderSummary }: {
  columns: { key: string; top: string; bottom?: string; parts: { name: string; value: number; color: string }[] }[];
  format?: (v: number) => string; height?: number; defaultIndex?: number | null; defaultLabel?: string; minWidth?: number; hint?: string;
  showValues?: boolean; renderSummary?: (index: number | null) => React.ReactNode;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [w, setW] = useState(0);
  const padLeft = 46, padRight = 8, padTop = 22, padBottom = 40;
  const chartW = Math.max(w, minWidth);
  const plotW = chartW - padLeft - padRight, plotH = height - padTop - padBottom;
  const totals = columns.map((c) => c.parts.reduce((a, p) => a + Math.max(p.value, 0), 0));
  const max = Math.max(1, ...totals);
  const slotW = plotW / Math.max(columns.length, 1);
  const barW = Math.max(8, Math.min(40, slotW * 0.56));
  const shown = sel != null ? sel : defaultIndex;
  const active = shown != null ? columns[shown] : null;
  const labelStep = minWidth && columns.length > 14 ? Math.ceil(columns.length / 10) : 1;
  const body = (
    <View style={{ width: chartW || '100%', height }}>
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = padTop + plotH * (1 - ratio);
        return (
          <View key={ratio} style={{ position: 'absolute', left: 0, right: 0, top: y - 7 }}>
            <AppText style={{ position: 'absolute', left: 0, width: padLeft - 6, textAlign: 'right', fontSize: 10, color: '#64748b' }}>{format(Math.round(max * ratio))}</AppText>
            <View style={{ position: 'absolute', left: padLeft, right: padRight, top: 7, borderTopWidth: 1, borderColor: '#e2e8f0', borderStyle: ratio === 0 ? 'solid' : 'dashed' }} />
          </View>
        );
      })}
      {columns.map((c, idx) => {
        const left = padLeft + slotW * idx;
        let acc = 0;
        return (
          <TouchableOpacity key={c.key} activeOpacity={1} onPress={() => setSel(idx === sel ? null : idx)} style={{ position: 'absolute', left, width: slotW, top: padTop, height: plotH + padBottom, backgroundColor: shown === idx ? 'rgba(30,107,123,0.06)' : 'transparent' }}>
            {c.parts.map((p) => {
              const h = (Math.max(p.value, 0) / max) * plotH;
              const bottom = acc; acc += h;
              return p.value > 0 ? <View key={p.name} style={{ position: 'absolute', left: (slotW - barW) / 2, width: barW, bottom: padBottom + bottom, height: Math.max(h, 2), backgroundColor: p.color }} /> : null;
            })}
            {showValues && totals[idx] > 0 ? <AppText numberOfLines={1} style={{ position: 'absolute', left: -6, width: slotW + 12, textAlign: 'center', bottom: padBottom + acc + 3, fontSize: 10, fontFamily: FONTS.family.bodyBold, color: '#133d46' }}>{format(totals[idx])}</AppText> : null}
            {(idx % labelStep === 0 || idx === columns.length - 1) ? (
              <View style={{ position: 'absolute', left: -4, width: slotW + 8, bottom: 0, alignItems: 'center' }}>
                <AppText style={{ fontSize: 10, fontFamily: FONTS.family.bodyBold, color: '#334155' }}>{c.top}</AppText>
                {c.bottom ? <AppText style={{ fontSize: 10, color: '#64748b' }}>{c.bottom}</AppText> : null}
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (minWidth && w < minWidth ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{body}</ScrollView> : body)}
      {renderSummary ? <View style={s.hover}>{renderSummary(sel)}</View> : active ? (
        <View style={s.hover}>
          <AppText style={s.hoverText}><AppText style={s.hoverStrong}>{sel == null && defaultLabel ? `${defaultLabel} · ` : ''}{active.top} {active.bottom}</AppText></AppText>
          {active.parts.map((p) => <AppText key={p.name} style={s.hoverText}>{p.name}: <AppText style={s.hoverStrong}>{format(p.value)}</AppText></AppText>)}
        </View>
      ) : hint ? <View style={s.hover}><AppText style={s.hoverText}>{hint}</AppText></View> : null}
    </View>
  );
}

export const CardNote = ({ children }: { children: string }) => <AppText style={{ marginTop: 14, fontSize: 12, color: COLORS.textMuted }}>{children}</AppText>;

const s = StyleSheet.create({
  strip: { overflow: 'hidden', marginBottom: 24, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.lg },
  kpi: { paddingVertical: 20, paddingHorizontal: 22, gap: 6, backgroundColor: COLORS.surface },
  kpiTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kpiLabel: { flexShrink: 1, fontSize: 11, fontFamily: FONTS.family.bodyBold, letterSpacing: 0.55, color: COLORS.textMuted },
  kpiValue: { fontFamily: FONTS.family.bodyBold, fontSize: 28, lineHeight: 34, color: COLORS.primaryDark },
  kpiSub: { fontSize: 12, lineHeight: 17, color: COLORS.textLight },
  rankHead: { flexDirection: 'row' },
  rankName: { fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: COLORS.text },
  rankSub: { fontSize: 12, fontFamily: FONTS.family.body, color: COLORS.textMuted },
  rankMeta: { fontSize: 12, lineHeight: 17, color: COLORS.textLight },
  track: { width: '100%', height: 8, backgroundColor: COLORS.background, overflow: 'hidden', borderRadius: RADIUS.sm },
  swatch: { width: 10, height: 10, borderRadius: RADIUS.sm },
  donutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  donutLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  hover: { marginTop: 12, paddingVertical: 10, paddingHorizontal: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 14, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.sm },
  hoverText: { fontSize: 12, lineHeight: 17, color: COLORS.textLight },
  hoverStrong: { fontSize: 12, fontFamily: FONTS.family.bodyBold, color: COLORS.text },
});
