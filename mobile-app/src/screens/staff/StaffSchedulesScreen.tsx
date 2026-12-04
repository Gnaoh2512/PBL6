// Port of web StaffSchedulesPage.jsx (mobile view): personal monthly schedule calendar (scrolls horizontally like the web).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { LoadingCard, PageTitle, PortalPage, StatIcon } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const pad2 = (v: number) => String(v).padStart(2, '0');
const toISODate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
const formatTime = (v: any) => { if (!v) return ''; if (Array.isArray(v)) return `${pad2(v[0])}:${pad2(v[1] || 0)}`; const t = String(v); return t.length >= 5 ? t.slice(0, 5) : t; };
const shiftRaw = (s: any) => (s.shiftName || s.shift?.shiftName || '').toUpperCase();
const shiftName = (s: any) => {
  const r = shiftRaw(s);
  if (r.includes('MORNING') || r.includes('SÁNG') || r.includes('SANG')) return 'Ca Sáng';
  if (r.includes('AFTERNOON') || r.includes('CHIỀU') || r.includes('CHIEU')) return 'Ca Chiều';
  if (r.includes('NIGHT') || r.includes('ĐÊM') || r.includes('DEM')) return 'Ca Đêm';
  return s.shiftName || s.shift?.shiftName || (s.shiftId ? `Ca #${s.shiftId}` : 'Ca làm việc');
};
const shiftIcon = (s: any): { name: any; color: string } => {
  const r = shiftRaw(s);
  if (r.includes('MORNING') || r.includes('SÁNG') || r.includes('SANG')) return { name: 'sunny', color: COLORS.warning };
  if (r.includes('AFTERNOON') || r.includes('CHIỀU') || r.includes('CHIEU')) return { name: 'partly-sunny', color: '#ea580c' };
  if (r.includes('NIGHT') || r.includes('ĐÊM') || r.includes('DEM')) return { name: 'moon', color: '#4f46e5' };
  return { name: 'time', color: COLORS.primary };
};
const timeRange = (s: any) => {
  const st = formatTime(s.startTime || s.shift?.startTime), en = formatTime(s.endTime || s.shift?.endTime);
  if (!st && !en) return 'Chưa xác định giờ';
  const overnight = Boolean(s.overnight) || (st && en && en < st);
  return `${st || '--:--'} – ${en || '--:--'}${overnight ? ' (+1 ngày)' : ''}`;
};
const shiftHours = (s: any) => {
  const st = formatTime(s.startTime || s.shift?.startTime), en = formatTime(s.endTime || s.shift?.endTime);
  if (!st || !en) return 8;
  const [sh, sm] = st.split(':').map(Number), [eh, em] = en.split(':').map(Number);
  const a = sh + sm / 60, b = eh + em / 60;
  return Boolean(s.overnight) || b < a ? 24 - a + b : Math.max(0, b - a);
};
const STATUS: Record<string, { label: string; tone: any; dot: string; bg: string; fg: string }> = {
  SCHEDULED: { label: 'Đã phân công', tone: 'info', dot: COLORS.info, bg: COLORS.warningBackground, fg: '#805b08' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'success', dot: COLORS.success, bg: COLORS.successBackground, fg: '#216b3d' },
  ABSENT: { label: 'Vắng mặt', tone: 'error', dot: COLORS.error, bg: COLORS.errorBackground, fg: '#a52d24' },
  OFF: { label: 'Nghỉ phép', tone: 'muted', dot: '#87969a', bg: '#edf1f2', fg: '#59696d' },
};
const stMeta = (status?: string) => STATUS[status || 'SCHEDULED'] || STATUS.SCHEDULED;
const roleLabelOf = (code?: string) => {
  const c = (code || '').replace('ROLE_', '').toUpperCase();
  return ({ ADMIN: 'Quản trị viên', MANAGER: 'Quản lý ca', RECEPTIONIST: 'Lễ tân', HOUSEKEEPING: 'Buồng phòng / Dọn phòng', SERVICE_STAFF: 'Phục vụ / Nhà hàng', MAINTENANCE: 'Kỹ thuật / Bảo trì' } as any)[c] || c || 'Nhân viên';
};
const WEEKDAYS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];
const COL_W = 108;

export default function StaffSchedulesScreen() {
  const user = useAuthStore((st) => st.user);
  const [visibleMonth, setVisibleMonth] = useState(() => monthStart(new Date()));
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const from = toISODate(monthStart(visibleMonth));
  const to = toISODate(monthEnd(visibleMonth));
  const today = toISODate(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await apiCall(`/api/staff/schedules/me?from=${from}&to=${to}`, { silentError: true });
      const data = res?.data ?? (Array.isArray(res) ? res : []);
      setSchedules(Array.isArray(data) ? data : []);
    } catch (e: any) { setSchedules([]); addToast(e?.message || 'Không thể tải lịch làm việc cá nhân.', 'error'); }
    finally { setLoading(false); }
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => schedules.filter((s) => {
    const okShift = shiftFilter === 'ALL' || shiftName(s).toUpperCase().includes(shiftFilter.toUpperCase());
    const okStatus = statusFilter === 'ALL' || (s.status || 'SCHEDULED').toUpperCase() === statusFilter.toUpperCase();
    return okShift && okStatus;
  }), [schedules, shiftFilter, statusFilter]);
  const byDate = useMemo(() => {
    const m = new Map<string, any[]>();
    filtered.forEach((s) => { if (!s.workDate) return; const a = m.get(s.workDate) || []; a.push(s); m.set(s.workDate, a); });
    m.forEach((items) => items.sort((a, b) => formatTime(a.startTime || a.shift?.startTime).localeCompare(formatTime(b.startTime || b.shift?.startTime))));
    return m;
  }, [filtered]);
  const days = useMemo(() => {
    const first = monthStart(visibleMonth), last = monthEnd(visibleMonth);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first); start.setDate(first.getDate() - offset);
    const count = Math.ceil((offset + last.getDate()) / 7) * 7;
    return Array.from({ length: count }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [visibleMonth]);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  const changeMonth = (n: number) => { setSelected(null); setVisibleMonth((c) => new Date(c.getFullYear(), c.getMonth() + n, 1)); };
  const total = schedules.length;
  const totalHours = schedules.filter((s) => s.status !== 'ABSENT' && s.status !== 'OFF').reduce((sum, s) => sum + shiftHours(s), 0);
  const completed = schedules.filter((s) => s.status === 'COMPLETED').length;
  const next = schedules.filter((s) => s.workDate && s.workDate >= today && s.status !== 'COMPLETED' && s.status !== 'OFF').sort((a, b) => a.workDate.localeCompare(b.workDate))[0] || null;

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Ca & Lịch Làm Việc Của Tôi"
        subtitle={`Theo dõi chi tiết các ca trực cá nhân, khung giờ làm việc và trạng thái phân công trong tháng.${user?.fullName ? ` (Nhân viên: ${user.fullName})` : ''}`}>
        <WButton fullWidth={false} style={{ flex: 1 }} variant="outline" icon="today-outline" title="Hôm nay" onPress={() => { setSelected(null); setVisibleMonth(monthStart(new Date())); }} />
        <WButton fullWidth={false} style={{ flex: 1 }} variant="outline" icon="refresh" title="Làm mới" onPress={load} disabled={loading} />
      </PageTitle>

      <View style={s.stats}>
        <Stat icon="calendar" tone="info" label="Tổng ca trong tháng" value={`${total}`} unit="ca trực" />
        <Stat icon="time" tone="success" label="Tổng giờ làm việc" value={`${Math.round(totalHours)}`} unit="tiếng" color="#10b981" />
        <Stat icon="checkmark-circle" tone="info" label="Đã hoàn tất" value={`${completed} / ${total}`} unit="ca" color="#3b82f6" />
        <View style={s.stat}>
          <StatIcon icon="notifications" tone="warning" size={42} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText style={s.statLabel}>CA TRỰC TIẾP THEO</AppText>
            {next ? <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold }}>{next.workDate === today ? 'Hôm nay: ' : `${next.workDate}: `}{shiftName(next)} ({formatTime(next.startTime || next.shift?.startTime)})</AppText> : <AppText style={{ fontSize: 13, color: COLORS.textMuted }}>Không có ca sắp tới</AppText>}
          </View>
        </View>
      </View>

      <WCard>
        <View style={s.toolbar}>
          <View style={{ gap: 3 }}>
            <AppText style={s.month}>Tháng {visibleMonth.getMonth() + 1} năm {visibleMonth.getFullYear()}</AppText>
            <AppText style={s.hint}>({filtered.length} ca trực được hiển thị)</AppText>
          </View>
          <View style={{ gap: 10, marginTop: 12 }}>
            <SelectField ariaLabel="Lọc ca làm việc" icon="time-outline" value={shiftFilter} onChange={setShiftFilter} options={[{ value: 'ALL', label: 'Tất cả ca' }, { value: 'SÁNG', label: 'Ca Sáng' }, { value: 'CHIỀU', label: 'Ca Chiều' }, { value: 'ĐÊM', label: 'Ca Đêm' }]} />
            <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, ...Object.entries(STATUS).map(([value, m]) => ({ value, label: m.label }))]} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <WButton fullWidth={false} style={{ flex: 1 }} size="sm" variant="outline" icon="chevron-back" title="Tháng trước" onPress={() => changeMonth(-1)} />
              <WButton fullWidth={false} style={{ flex: 1 }} size="sm" variant="outline" iconRight="chevron-forward" title="Tháng sau" onPress={() => changeMonth(1)} />
            </View>
          </View>
        </View>

        <View style={s.legend}>
          <AppText style={{ fontFamily: FONTS.family.bodySemiBold, color: COLORS.textMuted, fontSize: 12 }}>Chú thích trạng thái:</AppText>
          {Object.values(STATUS).map((m) => <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: m.dot }} /><AppText style={{ fontSize: 12 }}>{m.label}</AppText></View>)}
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Ionicons name="information-circle-outline" size={12} color={COLORS.textMuted} /><AppText style={{ fontSize: 11, color: COLORS.textMuted }}>Bấm vào ca làm việc để xem chi tiết</AppText></View>
        </View>

        {loading ? <LoadingCard /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={{ flexDirection: 'row' }}>{WEEKDAYS.map((d) => <View key={d} style={[s.weekday, { width: COL_W }]}><AppText style={s.weekdayText}>{d}</AppText></View>)}</View>
              {weeks.map((week, wi) => (
                <View key={wi} style={{ flexDirection: 'row' }}>
                  {week.map((date) => {
                    const key = toISODate(date);
                    const items = byDate.get(key) || [];
                    const inMonth = date.getMonth() === visibleMonth.getMonth();
                    const isToday = key === today;
                    return (
                      <View key={key} style={[s.day, { width: COL_W, minHeight: 112 }, !inMonth && { backgroundColor: COLORS.backgroundAlt, opacity: 0.6 }, isToday && { backgroundColor: COLORS.primarySubtle }]}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <View style={[s.dayNum, isToday && { backgroundColor: COLORS.primary }]}><AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: isToday ? '#fff' : COLORS.text }}>{date.getDate()}</AppText></View>
                          {items.length > 0 && <AppText style={{ fontSize: 10, color: COLORS.textMuted, fontFamily: FONTS.family.bodySemiBold }}>{items.length} ca</AppText>}
                        </View>
                        {items.map((sc) => {
                          const m = stMeta(sc.status); const ic = shiftIcon(sc);
                          return (
                            <TouchableOpacity key={sc.scheduleId} onPress={() => setSelected(sc)} activeOpacity={0.7} style={[s.event, { backgroundColor: m.bg, borderLeftColor: m.dot }]}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name={ic.name} size={11} color={ic.color} /><AppText numberOfLines={1} style={{ fontSize: 11, fontFamily: FONTS.family.bodyBold, color: m.fg, flex: 1 }}>{shiftName(sc)}</AppText></View>
                              <AppText style={{ fontSize: 10, color: m.fg }}>{timeRange(sc)}</AppText>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        )}

        {!loading && filtered.length === 0 && (
          <View style={{ alignItems: 'center', padding: 28, gap: 6 }}>
            <Ionicons name="calendar-outline" size={36} color={COLORS.textMuted} />
            <AppText style={{ fontFamily: FONTS.family.bodyBold }}>Không có ca làm việc nào</AppText>
            <AppText style={{ color: COLORS.textMuted, textAlign: 'center' }}>Không có ca trực nào được phân công cho bạn trong khoảng thời gian này.</AppText>
          </View>
        )}
      </WCard>

      <WModal isOpen={!!selected} onClose={() => setSelected(null)} icon="calendar" title={selected ? `Chi tiết: ${shiftName(selected)}` : 'Chi tiết ca làm việc'} subtitle="Thông tin phân công ca trực và khung giờ làm việc"
        headerExtra={selected ? <Badge tone={stMeta(selected.status).tone}>{stMeta(selected.status).label}</Badge> : undefined}
        footer={<FooterBtn><WButton size="sm" title="Đóng" onPress={() => setSelected(null)} /></FooterBtn>}>
        {selected && (
          <View style={{ gap: 14 }}>
            <View style={s.detail}>
              <DetailCell label="Ngày làm việc" value={new Date(`${selected.workDate}T00:00:00`).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} />
              <DetailCell label="Tên ca làm việc" value={shiftName(selected)} color={COLORS.primary} />
              <DetailCell label="Khung giờ trực" value={timeRange(selected)} sub={`Thời lượng: ${shiftHours(selected)} tiếng`} />
              <DetailCell label="Vị trí / Vai trò" value={roleLabelOf(selected.roleCode || user?.role)} />
            </View>
            <View>
              <AppText style={s.fieldLabel}>Ghi chú phân công ca trực</AppText>
              <View style={s.note}>{selected.notes ? <AppText style={{ fontSize: 13, color: COLORS.textLight }}>{selected.notes}</AppText> : <AppText style={{ fontSize: 13, fontStyle: 'italic', color: COLORS.textMuted }}>Không có ghi chú thêm cho ca trực này.</AppText>}</View>
            </View>
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

const Stat = ({ icon, tone, label, value, unit, color }: { icon: any; tone: any; label: string; value: string; unit: string; color?: string }) => (
  <View style={s.stat}>
    <StatIcon icon={icon} tone={tone} size={42} />
    <View><AppText style={s.statLabel}>{label.toUpperCase()}</AppText><AppText style={{ fontSize: 20, fontFamily: FONTS.family.bodyBold, color: color || COLORS.text }}>{value} <AppText style={{ fontSize: 13, fontFamily: FONTS.family.body }}>{unit}</AppText></AppText></View>
  </View>
);
const DetailCell = ({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) => (
  <View style={{ width: '47%', flexGrow: 1 }}>
    <AppText style={s.fieldLabel}>{label.toUpperCase()}</AppText>
    <AppText style={{ marginTop: 2, fontSize: 14, fontFamily: FONTS.family.bodyBold, color: color || COLORS.text }}>{value}</AppText>
    {sub ? <AppText style={{ fontSize: 11, color: COLORS.textMuted }}>{sub}</AppText> : null}
  </View>
);

const s = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 20 },
  stat: { width: '47.5%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  statLabel: { fontSize: 10, color: COLORS.textMuted, fontFamily: FONTS.family.bodySemiBold },
  toolbar: { paddingVertical: 16, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  month: { fontSize: 18, fontFamily: FONTS.family.bodyBold, color: COLORS.text },
  hint: { fontSize: 13, color: COLORS.textMuted },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 9, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  weekday: { paddingVertical: 8, backgroundColor: COLORS.backgroundAlt, borderWidth: 0.5, borderColor: COLORS.borderLight, alignItems: 'center' },
  weekdayText: { fontSize: 11, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight },
  day: { padding: 6, borderWidth: 0.5, borderColor: COLORS.borderLight, backgroundColor: COLORS.surface },
  dayNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  event: { padding: 5, marginBottom: 4, borderLeftWidth: 3, borderRadius: RADIUS.sm },
  detail: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 14, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
  fieldLabel: { fontSize: 11, color: COLORS.textMuted, fontFamily: FONTS.family.bodySemiBold },
  note: { marginTop: 6, padding: 12, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
});
