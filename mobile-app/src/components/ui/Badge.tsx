// .hc-badge / .hc-badge-booking-* / .hc-badge-service-* palettes
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { COLORS, FONTS } from '../../utils/constants';
import { bookingStatusLabel, normalizeServiceStatus, serviceStatusLabel, ServiceStatus } from '../../utils/labels';

type Tone = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'muted';
const TONES: Record<Tone, { bg: string; fg: string; border?: string }> = {
  primary: { bg: COLORS.primarySubtle, fg: COLORS.primary },
  success: { bg: COLORS.successBackground, fg: COLORS.success },
  warning: { bg: COLORS.warningBackground, fg: COLORS.warning },
  error: { bg: COLORS.errorBackground, fg: COLORS.error },
  info: { bg: COLORS.infoBackground, fg: COLORS.info },
  muted: { bg: COLORS.backgroundAlt, fg: COLORS.textMuted },
};
const BOOKING: Record<string, { bg: string; fg: string; border: string }> = {
  PENDING: { bg: '#fef7e8', fg: '#b45309', border: '#fde68a' },
  PENDING_DEPOSIT: { bg: '#fef7e8', fg: '#b45309', border: '#fde68a' },
  CONFIRMED: { bg: '#e8f5ef', fg: '#15803d', border: '#bbf7d0' },
  CHECKED_IN: { bg: '#e0f2fe', fg: '#0369a1', border: '#bae6fd' },
  CHECKED_OUT: { bg: '#f1f5f9', fg: '#475569', border: '#e2e8f0' },
  CANCELLED: { bg: '#fdecea', fg: '#b91c1c', border: '#fecaca' },
};
const SERVICE: Record<ServiceStatus, { bg: string; fg: string; border: string; icon: string }> = {
  PENDING: { bg: '#fffbeb', fg: '#b45309', border: '#fde68a', icon: 'time-outline' },
  DELIVERING: { bg: '#eff6ff', fg: '#1d4ed8', border: '#bfdbfe', icon: 'bicycle-outline' },
  COMPLETED: { bg: '#f0fdf4', fg: '#15803d', border: '#bbf7d0', icon: 'checkmark-circle' },
  CANCELED: { bg: '#f8fafc', fg: '#64748b', border: '#e2e8f0', icon: 'close-circle-outline' },
};

function Pill({ text, bg, fg, border, icon }: { text: string; bg: string; fg: string; border?: string; icon?: string }) {
  return (
    <View style={[s.pill, { backgroundColor: bg, borderColor: border || 'transparent', borderWidth: border ? 1 : 0 }]}>
      {icon ? <Ionicons name={icon as any} size={11} color={fg} /> : null}
      <AppText style={[s.text, { color: fg, flexShrink: 1 }]}>{text}</AppText>
    </View>
  );
}

export function Badge({ tone = 'primary', children }: { tone?: Tone; children: string }) {
  const t = TONES[tone];
  return <Pill text={children} bg={t.bg} fg={t.fg} />;
}
export function BookingBadge({ status }: { status?: string }) {
  const key = String(status || 'PENDING').toUpperCase();
  const c = BOOKING[key] || BOOKING[key === 'CANCELED' ? 'CANCELLED' : 'PENDING'];
  return <Pill text={bookingStatusLabel(status)} bg={c.bg} fg={c.fg} border={c.border} />;
}
export function ServiceStatusBadge({ status }: { status?: string }) {
  const n = normalizeServiceStatus(status);
  const c = SERVICE[n];
  return <Pill text={serviceStatusLabel(status)} bg={c.bg} fg={c.fg} border={c.border} icon={c.icon} />;
}

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999 },
  text: { fontSize: FONTS.sizes.xs, fontFamily: FONTS.family.bodySemiBold },
});

export const VIOLET = { bg: '#f3e8ff', fg: '#7c3aed' };
export function VioletBadge({ children }: { children: string }) { return <Pill text={children} bg={VIOLET.bg} fg={VIOLET.fg} />; }
