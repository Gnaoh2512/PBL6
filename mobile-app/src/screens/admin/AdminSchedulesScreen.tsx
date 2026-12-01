// Port of web AdminSchedulesPage.jsx (mobile view): month calendar, week/day timeline, single + bulk assignment, shift definitions.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, WSwitchRow, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import DateField from '../../components/ui/DateField';
import TimeField from '../../components/ui/TimeField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, PortalPage, Pager, TabGroup, TableCard, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDate } from '../../services/portalApi';
import { confirmAction } from '../../utils/confirm';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const pad = (v: number) => String(v).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const roleCodeOf = (role: any) => { if (!role) return ''; if (typeof role === 'string') return role.replace('ROLE_', ''); return String(role?.roleCode || role?.code || role?.roleName || '').replace('ROLE_', ''); };
const roleLabelOf = (rc?: string) => ({ ADMIN: 'Quản trị viên', MANAGER: 'Quản lý', RECEPTIONIST: 'Lễ tân', HOUSEKEEPING: 'Buồng phòng', SERVICE_STAFF: 'Phục vụ / Nhà hàng', MAINTENANCE: 'Kỹ thuật / Bảo trì', CUSTOMER: 'Khách hàng' } as any)[(rc || '').replace('ROLE_', '').toUpperCase()] || rc || 'Nhân viên';
const formatTime = (v: any) => { if (!v) return ''; if (Array.isArray(v)) return `${pad(v[0])}:${pad(v[1] || 0)}`; const t = String(v); return t.length >= 5 ? t.slice(0, 5) : t; };
const getStaffName = (i: any) => i.fullName || i.accountFullName || i.username || i.accountUsername || 'Nhân viên';
const getShiftName = (i: any) => i.shiftName || i.shift?.shiftName || (i.shiftId ? `Ca #${i.shiftId}` : 'Ca làm việc');
const getTimeRange = (i: any) => {
  const st = formatTime(i.startTime || i.shift?.startTime), en = formatTime(i.endTime || i.shift?.endTime);
  if (!st && !en) return 'Chưa xác định giờ';
  const overnight = Boolean(i.overnight) || (st && en && en < st);
  return `${st || '--:--'} – ${en || '--:--'}${overnight ? ' (+1 ngày)' : ''}`;
};
const statusMeta = (status?: string) => {
  switch ((status || 'SCHEDULED').toUpperCase()) {
    case 'COMPLETED': return { label: 'Đã hoàn thành', cls: 'completed', color: '#10b981', bg: '#dcfce7', icon: 'checkmark-circle' };
    case 'ABSENT': return { label: 'Vắng mặt', cls: 'absent', color: '#ef4444', bg: '#fee2e2', icon: 'close-circle' };
    case 'OFF': return { label: 'Nghỉ phép', cls: 'off', color: '#64748b', bg: '#f1f5f9', icon: 'pause-circle' };
    default: return { label: 'Đã lên lịch', cls: 'scheduled', color: '#2563eb', bg: '#dbeafe', icon: '' };
  }
};
const STATUS_OPTIONS = ['SCHEDULED', 'COMPLETED', 'ABSENT', 'OFF'].map((st) => ({ value: st, label: statusMeta(st).label }));
const BULK_ROLE_OPTIONS = [{ value: 'ALL', label: 'Tất cả bộ phận' }, { value: 'RECEPTIONIST', label: 'Lễ tân' }, { value: 'HOUSEKEEPING', label: 'Buồng phòng' }, { value: 'SERVICE_STAFF', label: 'Phục vụ' }, { value: 'MAINTENANCE', label: 'Kỹ thuật' }];
const ROLE_FILTER_OPTIONS = [{ value: 'ALL', label: 'Tất cả bộ phận / vai trò' }, { value: 'RECEPTIONIST', label: 'Lễ tân' }, { value: 'HOUSEKEEPING', label: 'Buồng phòng' }, { value: 'SERVICE_STAFF', label: 'Phục vụ / Nhà hàng' }, { value: 'MAINTENANCE', label: 'Kỹ thuật / Bảo trì' }, { value: 'MANAGER', label: 'Quản lý' }];
const unwrap = (res: any): any[] => { const d = res?.data ?? (Array.isArray(res) ? res : []); return Array.isArray(d) ? d : []; };

const SLOTS = [{ key: 'M', order: 1, label: 'Ca sáng', color: '#f59e0b', bg: '#fef3c7', fg: '#92400e' }, { key: 'A', order: 2, label: 'Ca chiều', color: '#0ea5e9', bg: '#e0f2fe', fg: '#075985' }, { key: 'N', order: 3, label: 'Ca đêm', color: '#6366f1', bg: '#e0e7ff', fg: '#3730a3' }];
const SLOT_BY_KEY: Record<string, (typeof SLOTS)[number]> = Object.fromEntries(SLOTS.map((s) => [s.key, s]));
const slotKeyOf = (shiftName?: string, startTime?: any) => {
  const n = (shiftName || '').toLowerCase();
  if (/đêm|tối|night/.test(n)) return 'N'; if (/chiều|afternoon/.test(n)) return 'A'; if (/sáng|morning/.test(n)) return 'M';
  const h = parseInt(formatTime(startTime).slice(0, 2), 10);
  if (Number.isNaN(h)) return 'M'; if (h >= 5 && h < 12) return 'M'; if (h >= 12 && h < 18) return 'A'; return 'N';
};
const dateOfSchedule = (i: any) => { const v = i.workDate; if (!v) return ''; if (Array.isArray(v)) return `${v[0]}-${pad(v[1])}-${pad(v[2])}`; return String(v).slice(0, 10); };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const weekStartOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const fmtShort = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const MONTH_HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const toMinutes = (v: any) => { const f = formatTime(v); if (!f) return null; const [h, m] = f.split(':').map(Number); return h * 60 + (m || 0); };
const compactHM = (min: number) => { const h = Math.floor(min / 60) % 24; const m = min % 60; return m ? `${h}:${pad(m)}` : `${h}`; };
const DAYS_OF_WEEK = [{ key: 'MONDAY', label: 'T2', fullName: 'Thứ Hai' }, { key: 'TUESDAY', label: 'T3', fullName: 'Thứ Ba' }, { key: 'WEDNESDAY', label: 'T4', fullName: 'Thứ Tư' }, { key: 'THURSDAY', label: 'T5', fullName: 'Thứ Năm' }, { key: 'FRIDAY', label: 'T6', fullName: 'Thứ Sáu' }, { key: 'SATURDAY', label: 'T7', fullName: 'Thứ Bảy' }, { key: 'SUNDAY', label: 'CN', fullName: 'Chủ Nhật' }];

const NAME_W = 96;

export default function AdminSchedulesScreen() {
  const [activeTab, setActiveTab] = useState('SCHEDULES');
  const [schedules, setSchedules] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<any>(null);
  const [editForm, setEditForm] = useState({ shiftId: '', status: 'SCHEDULED', notes: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ accountId: '', shiftId: '', workDate: toISO(new Date()), notes: '' });
  const [submittingSchedule, setSubmittingSchedule] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState<any>({ accountIds: [], shiftId: '', startDate: toISO(new Date()), endDate: toISO(addDays(new Date(), 6)), daysOfWeek: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], notes: '', overwrite: false });
  const [bulkStaffSearch, setBulkStaffSearch] = useState('');
  const [bulkStaffRole, setBulkStaffRole] = useState('ALL');
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editShiftId, setEditShiftId] = useState<any>(null);
  const [shiftForm, setShiftForm] = useState({ shiftName: '', startTime: '06:00', endTime: '14:00', description: '' });
  const [submittingShift, setSubmittingShift] = useState(false);

  // visible range
  const range = useMemo(() => {
    if (view === 'month') {
      const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
      const start = addDays(first, -((first.getDay() + 6) % 7));
      const end = addDays(last, 6 - ((last.getDay() + 6) % 7));
      return { from: toISO(start), to: toISO(end) };
    }
    const start = view === 'week' ? weekStartOf(cursor) : startOfDay(cursor);
    const end = view === 'week' ? addDays(start, 6) : start;
    return { from: toISO(addDays(start, -1)), to: toISO(end) };
  }, [view, cursor]);

  useEffect(() => {
    (async () => {
      try {
        const [sr, ar] = await Promise.all([apiCall('/api/admin/shifts', { silentError: true }), apiCall('/api/admin/schedules/staff', { silentError: true })]);
        const sd = unwrap(sr), ad = unwrap(ar);
        setShifts(sd); setAccounts(ad);
        if (sd.length > 0) { setAssignForm((p) => ({ ...p, shiftId: String(sd[0].shiftId) })); setBulkForm((p: any) => ({ ...p, shiftId: String(sd[0].shiftId) })); }
        if (ad.length > 0) setAssignForm((p) => ({ ...p, accountId: String(ad[0].accountId || ad[0].id) }));
      } catch (e: any) { addToast(e?.message || 'Không thể tải danh sách ca và nhân viên.', 'error'); }
    })();
  }, []);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    try { setSchedules(unwrap(await apiCall(`/api/admin/schedules?from=${range.from}&to=${range.to}`, { silentError: true }))); }
    catch (e: any) { addToast(e?.message || 'Không thể tải lịch làm việc.', 'error'); }
    finally { setLoading(false); }
  }, [range.from, range.to]);
  useEffect(() => { loadSchedules(); }, [loadSchedules]);
  useEffect(() => { if (view === 'month') return; const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, [view]);

  const shiftCursor = (dir: number) => setCursor((c) => (view === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * (view === 'week' ? 7 : 1))));
  const toolbarTitle = useMemo(() => {
    if (view === 'month') return `Tháng ${cursor.getMonth() + 1} năm ${cursor.getFullYear()}`;
    if (view === 'week') { const ws = weekStartOf(cursor), we = addDays(ws, 6); return `Tuần ${fmtShort(ws)} – ${fmtShort(we)}/${we.getFullYear()}`; }
    return cursor.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  }, [view, cursor]);

  const openDay = (d: string) => { setEditingId(null); setSelectedDay(String(d).slice(0, 10)); };

  const filtered = useMemo(() => schedules.filter((i) => {
    const q = search.trim().toLowerCase();
    const okS = !q || getStaffName(i).toLowerCase().includes(q) || (i.notes || '').toLowerCase().includes(q);
    const okShift = shiftFilter === 'ALL' || String(i.shiftId) === String(shiftFilter);
    const rc = roleCodeOf(i.role || i.roleCode);
    return okS && okShift && (roleFilter === 'ALL' || rc.toUpperCase() === roleFilter.toUpperCase());
  }), [schedules, search, shiftFilter, roleFilter]);
  const shiftsById = useMemo(() => Object.fromEntries(shifts.map((sh) => [String(sh.shiftId), sh])), [shifts]);
  const accountsById = useMemo(() => Object.fromEntries(accounts.map((a) => [String(a.accountId || a.id), a])), [accounts]);
  const slotOf = useCallback((i: any) => { const sh = shiftsById[String(i.shiftId)]; return slotKeyOf(i.shiftName || i.shift?.shiftName || sh?.shiftName, i.startTime || i.shift?.startTime || sh?.startTime); }, [shiftsById]);
  const getPhone = (i: any) => { const a = accountsById[String(i.accountId)]; return i.phone || i.phoneNumber || i.accountPhone || i.staffPhone || a?.phone || a?.phoneNumber || '—'; };
  const byDate = useMemo(() => { const m: Record<string, any[]> = {}; filtered.forEach((i) => { const d = dateOfSchedule(i); if (d) (m[d] = m[d] || []).push(i); }); return m; }, [filtered]);

  // month grid
  const monthDays = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    const offset = (first.getDay() + 6) % 7, start = addDays(first, -offset);
    const count = Math.ceil((offset + last.getDate()) / 7) * 7;
    return Array.from({ length: count }, (_, i) => addDays(start, i));
  }, [cursor]);
  const slotCounts = (date: string) => { const c: Record<string, number> = { M: 0, A: 0, N: 0 }; (byDate[date] || []).forEach((i) => { c[slotOf(i)]++; }); return c; };

  // timeline
  const timeline = useMemo(() => {
    if (view === 'month') return null;
    const start = view === 'week' ? weekStartOf(cursor) : startOfDay(cursor);
    const days = Array.from({ length: view === 'week' ? 7 : 1 }, (_, i) => { const d = addDays(start, i); return { date: toISO(d), d }; });
    const total = days.length * 1440;
    const firstUTC = Date.parse(days[0].date);
    const rowsMap = new Map<string, any>();
    filtered.forEach((item) => {
      const date = dateOfSchedule(item); if (!date) return;
      const sh = shiftsById[String(item.shiftId)];
      const from = toMinutes(item.startTime || item.shift?.startTime || sh?.startTime), to = toMinutes(item.endTime || item.shift?.endTime || sh?.endTime);
      if (from == null || to == null) return;
      const dayIdx = Math.round((Date.parse(date) - firstUTC) / 86400000);
      const absStart = dayIdx * 1440 + from;
      const absEnd = absStart + (to > from ? to - from : to + 1440 - from);
      const cs = Math.max(absStart, 0), ce = Math.min(absEnd, total);
      if (ce <= cs) return;
      const key = String(item.accountId ?? item.username ?? getStaffName(item));
      if (!rowsMap.has(key)) rowsMap.set(key, { key, name: getStaffName(item), role: roleLabelOf(item.role || item.roleCode), segs: [] });
      rowsMap.get(key).segs.push({ item, slot: slotOf(item), from: cs, to: ce, rawFrom: from, rawTo: to, clipStart: absStart < 0, clipEnd: absEnd > total });
    });
    const rows = [...rowsMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return { days, rows, total };
  }, [view, cursor, filtered, shiftsById, slotOf]);

  const staffOptions = accounts.map((a) => ({ value: String(a.accountId || a.id), label: `${a.fullName || a.username} (${roleLabelOf(a.roleCode || a.role)})` }));
  const shiftOptions = shifts.map((sh) => ({ value: String(sh.shiftId), label: `${sh.shiftName || `Ca #${sh.shiftId}`} (${formatTime(sh.startTime)} – ${formatTime(sh.endTime)})` }));
  const shiftFilterOptions = [{ value: 'ALL', label: 'Tất cả các ca trực' }, ...shifts.map((sh) => ({ value: String(sh.shiftId), label: sh.shiftName || `Ca #${sh.shiftId}` }))];

  const openAssign = (date = toISO(new Date())) => { setAssignForm({ accountId: String(accounts[0]?.accountId || accounts[0]?.id || ''), shiftId: String(shifts[0]?.shiftId || ''), workDate: date, notes: '' }); setScheduleModalOpen(true); };
  const assignSchedule = async () => {
    if (!assignForm.accountId || !assignForm.shiftId || !assignForm.workDate) { addToast('Vui lòng chọn nhân viên, ca làm việc và ngày làm việc.', 'warning'); return; }
    setSubmittingSchedule(true);
    try {
      await apiCall('/api/admin/schedules', { method: 'POST', body: { accountId: Number(assignForm.accountId), shiftId: Number(assignForm.shiftId), workDate: assignForm.workDate, notes: assignForm.notes.trim() || null } });
      addToast('Đã phân công ca làm việc thành công.', 'success'); setScheduleModalOpen(false); await loadSchedules();
    } catch (e: any) { addToast(e?.message || 'Không thể phân công ca trực này.', 'error'); }
    finally { setSubmittingSchedule(false); }
  };

  const openBulk = () => {
    setBulkForm({ accountIds: accounts.map((a) => a.accountId || a.id).slice(0, 3), shiftId: String(shifts[0]?.shiftId || ''), startDate: toISO(new Date()), endDate: toISO(addDays(new Date(), 6)), daysOfWeek: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], notes: '', overwrite: false });
    setBulkStaffSearch(''); setBulkStaffRole('ALL'); setBulkModalOpen(true);
  };
  const staffForBulk = useMemo(() => accounts.filter((a) => {
    const q = bulkStaffSearch.trim().toLowerCase(); const name = (a.fullName || a.username || '').toLowerCase(); const code = roleCodeOf(a.roleCode || a.role).toLowerCase();
    return (!q || name.includes(q) || code.includes(q)) && (bulkStaffRole === 'ALL' || roleCodeOf(a.roleCode || a.role).toUpperCase() === bulkStaffRole);
  }), [accounts, bulkStaffSearch, bulkStaffRole]);
  const toggleBulkStaff = (id: any) => setBulkForm((p: any) => ({ ...p, accountIds: (p.accountIds || []).includes(id) ? p.accountIds.filter((x: any) => x !== id) : [...(p.accountIds || []), id] }));
  const selectAllStaff = () => setBulkForm((p: any) => ({ ...p, accountIds: Array.from(new Set([...p.accountIds, ...staffForBulk.map((a) => a.accountId || a.id)])) }));
  const deselectAllStaff = () => { const ids = new Set(staffForBulk.map((a) => a.accountId || a.id)); setBulkForm((p: any) => ({ ...p, accountIds: p.accountIds.filter((x: any) => !ids.has(x)) })); };
  const toggleDow = (k: string) => setBulkForm((p: any) => ({ ...p, daysOfWeek: (p.daysOfWeek || []).includes(k) ? p.daysOfWeek.filter((d: string) => d !== k) : [...(p.daysOfWeek || []), k] }));
  const preset = (pr: string) => setBulkForm((p: any) => ({ ...p, daysOfWeek: pr === 'ALL' ? DAYS_OF_WEEK.map((d) => d.key) : pr === 'WEEKDAYS' ? ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] : pr === 'WEEKENDS' ? ['SATURDAY', 'SUNDAY'] : [] }));
  const bulkSubmit = async () => {
    if (!bulkForm.accountIds || bulkForm.accountIds.length === 0) { addToast('Vui lòng chọn ít nhất 1 nhân viên để phân công.', 'warning'); return; }
    if (!bulkForm.shiftId) { addToast('Vui lòng chọn ca làm việc.', 'warning'); return; }
    if (!bulkForm.startDate || !bulkForm.endDate) { addToast('Vui lòng chọn khoảng ngày bắt đầu và kết thúc.', 'warning'); return; }
    if (bulkForm.startDate > bulkForm.endDate) { addToast('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.', 'warning'); return; }
    setSubmittingBulk(true);
    try {
      const res = await apiCall('/api/admin/schedules/bulk', { method: 'POST', body: { accountIds: bulkForm.accountIds.map(Number), shiftId: Number(bulkForm.shiftId), startDate: bulkForm.startDate, endDate: bulkForm.endDate, daysOfWeek: bulkForm.daysOfWeek.length > 0 ? bulkForm.daysOfWeek : null, notes: bulkForm.notes.trim() || null, overwrite: Boolean(bulkForm.overwrite) } });
      const sm = res?.data;
      addToast(`Phân công theo lô thành công: Tạo mới ${sm?.createdCount ?? 0}, cập nhật ${sm?.updatedCount ?? 0}, bỏ qua ${sm?.skippedCount ?? 0} ca.`, 'success');
      setBulkModalOpen(false); await loadSchedules();
    } catch (e: any) { addToast(e?.message || 'Lỗi khi phân công lịch theo lô.', 'error'); }
    finally { setSubmittingBulk(false); }
  };

  const startEdit = (i: any) => { setEditingId(i.scheduleId); setEditForm({ shiftId: String(i.shiftId ?? ''), status: (i.status || 'SCHEDULED').toUpperCase(), notes: i.notes || '' }); };
  const saveEdit = async (i: any) => {
    if (!editForm.shiftId) { addToast('Vui lòng chọn ca làm việc.', 'warning'); return; }
    setSavingEdit(true);
    try { await apiCall(`/api/admin/schedules/${i.scheduleId}`, { method: 'PUT', body: { shiftId: Number(editForm.shiftId), status: editForm.status, notes: editForm.notes.trim() || null } }); addToast('Đã cập nhật ca làm việc trong ngày.', 'success'); setEditingId(null); await loadSchedules(); }
    catch (e: any) { addToast(e?.message || 'Không thể cập nhật ca làm việc.', 'error'); }
    finally { setSavingEdit(false); }
  };
  const deleteSchedule = async (id: any) => {
    if (!(await confirmAction('Bạn có chắc chắn muốn hủy phân công ca làm việc này?'))) return;
    try { await apiCall(`/api/admin/schedules/${id}`, { method: 'DELETE' }); addToast('Đã hủy phân công ca làm việc.', 'success'); setEditingId(null); await loadSchedules(); }
    catch (e: any) { addToast(e?.message || 'Không thể hủy phân công ca trực này.', 'error'); }
  };
  const dayRows = useMemo(() => (selectedDay ? [...(byDate[selectedDay] || [])].sort((x, y) => SLOT_BY_KEY[slotOf(x)].order - SLOT_BY_KEY[slotOf(y)].order || getStaffName(x).localeCompare(getStaffName(y), 'vi')) : []), [selectedDay, byDate, slotOf]);
  const selectedDayLabel = selectedDay ? new Date(`${selectedDay}T00:00:00`).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const editingItem = dayRows.find((r) => r.scheduleId === editingId) || null;

  const openShiftEdit = (sh: any) => { setEditShiftId(sh.shiftId); setShiftForm({ shiftName: sh.shiftName || '', startTime: formatTime(sh.startTime) || '06:00', endTime: formatTime(sh.endTime) || '14:00', description: sh.description || '' }); setShiftModalOpen(true); };
  const openShiftCreate = () => { setEditShiftId(null); setShiftForm({ shiftName: '', startTime: '06:00', endTime: '14:00', description: '' }); setShiftModalOpen(true); };
  const saveShift = async () => {
    if (!shiftForm.shiftName.trim()) { addToast('Vui lòng nhập tên ca làm việc.', 'warning'); return; }
    setSubmittingShift(true);
    try {
      await apiCall(editShiftId ? `/api/admin/shifts/${editShiftId}` : '/api/admin/shifts', { method: editShiftId ? 'PUT' : 'POST', body: { shiftName: shiftForm.shiftName.trim(), startTime: shiftForm.startTime, endTime: shiftForm.endTime, description: shiftForm.description.trim() || null } });
      addToast(editShiftId ? 'Cập nhật ca thành công.' : 'Tạo ca làm việc mới thành công.', 'success'); setShiftModalOpen(false);
      setShifts(unwrap(await apiCall('/api/admin/shifts', { silentError: true })));
    } catch (e: any) { addToast(e?.message || 'Không thể lưu ca làm việc.', 'error'); }
    finally { setSubmittingShift(false); }
  };
  const deleteShift = async (id: any) => {
    if (!(await confirmAction('Bạn có chắc muốn xóa ca làm việc này? Các lịch đã xếp với ca này có thể bị ảnh hưởng.'))) return;
    try { await apiCall(`/api/admin/shifts/${id}`, { method: 'DELETE' }); addToast('Đã xóa ca làm việc.', 'success'); setShifts(unwrap(await apiCall('/api/admin/shifts', { silentError: true }))); }
    catch (e: any) { addToast(e?.message || 'Không thể xóa ca làm việc này.', 'error'); }
  };
  const shiftPager = usePaged(shifts, 5);

  const todayISO = toISO(now);
  const isDay = view === 'day';
  const trackW = isDay ? 1344 : 1680;

  return (
    <PortalPage onRefresh={loadSchedules}>
      <PageTitle divider={false} title="Ca & Lịch làm việc" subtitle="Lập lịch phân ca làm việc cho nhân viên và quản lý các ca trực khách sạn.">
        {activeTab === 'SCHEDULES' ? (
          <>
            <WButton fullWidth={false} style={{ flex: 1 }} icon="calendar-outline" title="Phân công theo lô" onPress={openBulk} />
            <WButton fullWidth={false} style={{ flex: 1 }} variant="outline" icon="person-add-outline" title="Gán ca lẻ" onPress={() => openAssign()} />
          </>
        ) : <WButton icon="add" title="Thêm ca làm việc" onPress={openShiftCreate} />}
      </PageTitle>
      <TabGroup value={activeTab} onChange={setActiveTab} tabs={[{ value: 'SCHEDULES', label: 'Lịch làm việc', icon: 'calendar-outline' }, { value: 'SHIFTS', label: 'Danh sách ca', icon: 'time-outline' }]} />

      {activeTab === 'SCHEDULES' ? (
        <WCard>
          <View style={{ padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
            <SearchField label="Tìm kiếm lịch" placeholder="Tìm nhân viên, ca trực hoặc ghi chú…" value={search} onChangeText={setSearch} />
            <SelectField ariaLabel="Lọc theo ca" icon="time-outline" value={shiftFilter} onChange={setShiftFilter} options={shiftFilterOptions} />
            <SelectField ariaLabel="Lọc theo vai trò" icon="people-outline" value={roleFilter} onChange={setRoleFilter} options={ROLE_FILTER_OPTIONS} />
          </View>
          <View style={s.toolbar}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity style={s.calBtn} onPress={() => shiftCursor(-1)} accessibilityLabel="Trước"><Ionicons name="chevron-back" size={18} color={COLORS.primary} /></TouchableOpacity>
              <TouchableOpacity style={s.calBtn} onPress={() => shiftCursor(1)} accessibilityLabel="Sau"><Ionicons name="chevron-forward" size={18} color={COLORS.primary} /></TouchableOpacity>
              <WButton size="sm" variant="outline" fullWidth={false} title="Hôm nay" onPress={() => setCursor(new Date())} />
              <TouchableOpacity style={s.calBtn} onPress={loadSchedules} accessibilityLabel="Làm mới dữ liệu lịch"><Ionicons name="refresh" size={16} color={COLORS.primary} /></TouchableOpacity>
            </View>
            <AppText style={s.toolbarTitle}>{toolbarTitle}</AppText>
            <View style={s.viewToggle}>
              {([['month', 'Tháng'], ['week', 'Tuần'], ['day', 'Ngày']] as const).map(([k, l]) => (
                <TouchableOpacity key={k} onPress={() => setView(k)} style={[s.viewBtn, view === k && { backgroundColor: COLORS.primary }]}><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: view === k ? '#fff' : COLORS.textLight }}>{l}</AppText></TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={s.legend}>
            {SLOTS.map((sl) => <View key={sl.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={[s.slotBadge, { backgroundColor: sl.color }]}><AppText style={s.slotBadgeText}>{sl.key}</AppText></View><AppText style={{ fontSize: 12 }}>{sl.label}</AppText></View>)}
          </View>

          {loading && schedules.length === 0 ? <LoadingCard /> : view === 'month' ? (
            <View>
              <View style={{ flexDirection: 'row' }}>{MONTH_HEAD.map((d) => <View key={d} style={s.mHead}><AppText style={s.mHeadText}>{d}</AppText></View>)}</View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {monthDays.map((date) => {
                  const key = toISO(date); const inMonth = date.getMonth() === cursor.getMonth(); const cnt = slotCounts(key);
                  return (
                    <TouchableOpacity key={key} activeOpacity={0.7} onPress={() => openDay(key)} style={[s.mCell, !inMonth && { backgroundColor: COLORS.backgroundAlt, opacity: 0.6 }, key === todayISO && { backgroundColor: COLORS.primarySubtle }]}>
                      <View style={[s.dayNum, key === todayISO && { backgroundColor: COLORS.primary }]}><AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: key === todayISO ? '#fff' : COLORS.text }}>{date.getDate()}</AppText></View>
                      {SLOTS.map((sl) => cnt[sl.key] > 0 ? (
                        <View key={sl.key} style={[s.mChip, { backgroundColor: sl.bg }]}><AppText style={[s.mChipText, { color: sl.fg }]}>{sl.key} {cnt[sl.key]}</AppText></View>
                      ) : null)}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : timeline && (
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={{ width: NAME_W + trackW }}>
                <View style={{ flexDirection: 'row', backgroundColor: COLORS.backgroundAlt, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
                  <View style={[s.tlName, { backgroundColor: COLORS.backgroundAlt }]}><AppText style={s.mHeadText}>Nhân viên</AppText></View>
                  {isDay ? (
                    <View style={{ width: trackW, flexDirection: 'row' }}>{HOURS.map((h) => <View key={h} style={{ width: trackW / 24, paddingVertical: 8, alignItems: 'center' }}><AppText style={{ fontSize: 10, color: COLORS.textMuted }}>{pad(h)}:00</AppText></View>)}</View>
                  ) : (
                    <View style={{ width: trackW, flexDirection: 'row' }}>
                      {timeline.days.map(({ date, d }) => (
                        <View key={date} style={{ width: trackW / 7, paddingVertical: 6, alignItems: 'center', backgroundColor: date === todayISO ? COLORS.primarySubtle : undefined }}>
                          <AppText style={{ fontSize: 12 }}><AppText style={{ fontFamily: FONTS.family.bodyBold }}>{WEEKDAY_SHORT[d.getDay()]}</AppText> {fmtShort(d)}</AppText>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 4, marginTop: 2 }}>{[0, 4, 8, 12, 16, 20].map((h) => <AppText key={h} style={{ fontSize: 9, color: COLORS.textMuted }}>{h}h</AppText>)}</View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
                {timeline.rows.length === 0 ? (
                  <View style={{ padding: 24, width: NAME_W + trackW, alignItems: 'flex-start' }}><View style={{ width: 320, flexDirection: 'row', gap: 8 }}><Ionicons name="calendar-outline" size={16} color={COLORS.textMuted} /><AppText style={{ color: COLORS.textMuted, flex: 1 }}>Không có ca làm việc nào trong khoảng thời gian này.</AppText></View></View>
                ) : timeline.rows.map((row: any) => {
                  const todayIdx = timeline.days.findIndex((x) => x.date === todayISO);
                  const nowPct = todayIdx >= 0 ? ((todayIdx * 1440 + now.getHours() * 60 + now.getMinutes()) / timeline.total) * 100 : null;
                  return (
                    <View key={row.key} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
                      <View style={s.tlName}><AppText numberOfLines={1} style={{ fontFamily: FONTS.family.bodyBold, fontSize: 12 }}>{row.name}</AppText><AppText numberOfLines={1} style={{ fontSize: 10, color: COLORS.textMuted }}>{row.role}</AppText></View>
                      <Pressable style={{ width: trackW, height: 52 }} onPress={(e) => { const idx = Math.min(timeline.days.length - 1, Math.max(0, Math.floor((e.nativeEvent.locationX / trackW) * timeline.days.length))); openDay(timeline.days[idx].date); }}>
                        {todayIdx >= 0 && <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: `${(todayIdx / timeline.days.length) * 100}%`, width: `${100 / timeline.days.length}%`, backgroundColor: 'rgba(41,108,122,0.06)' }} />}
                        {nowPct != null && <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: `${nowPct}%`, width: 2, backgroundColor: COLORS.error }} />}
                        {row.segs.map((sg: any, i: number) => {
                          const meta = statusMeta(sg.item.status); const sl = SLOT_BY_KEY[sg.slot];
                          const range = getTimeRange(sg.item);
                          const label = isDay ? (sg.clipStart ? 'tiếp ca đêm' : range) : `${compactHM(sg.rawFrom)}–${compactHM(sg.rawTo)}h`;
                          return (
                            <TouchableOpacity key={`${sg.item.scheduleId}-${i}`} activeOpacity={0.8} onPress={() => { openDay(dateOfSchedule(sg.item)); startEdit(sg.item); }}
                              style={[s.bar, { left: `${(sg.from / timeline.total) * 100}%`, width: `${((sg.to - sg.from) / timeline.total) * 100}%`, backgroundColor: sl.bg, borderColor: sl.color }, meta.cls === 'off' && { opacity: 0.55 }, meta.cls === 'absent' && { borderStyle: 'dashed' }]}>
                              <View style={[s.slotBadge, { backgroundColor: sl.color }]}><AppText style={s.slotBadgeText}>{sg.slot}</AppText></View>
                              <AppText numberOfLines={1} style={{ fontSize: 10, color: sl.fg, flex: 1 }}>{label}</AppText>
                              {!!meta.icon && <Ionicons name={meta.icon as any} size={11} color={meta.color} />}
                            </TouchableOpacity>
                          );
                        })}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </WCard>
      ) : (
        <WCard>
          <ToolbarTitle icon="time-outline" title="Danh sách ca làm việc" right={<WButton size="sm" fullWidth={false} icon="add" title="Thêm ca" onPress={openShiftCreate} />} />
          {shifts.length === 0 ? <EmptyState icon="time-outline">Chưa có ca làm việc nào được định nghĩa.</EmptyState> : (
            <>
              {shiftPager.rows.map((sh, i) => (
                <TouchableOpacity key={sh.shiftId} activeOpacity={0.7} onPress={() => openShiftEdit(sh)}>
                  <TableCard last={i === shiftPager.rows.length - 1}>
                    <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{sh.shiftName}</AppText>
                    <AppText style={s.hint}>{formatTime(sh.startTime)} → {formatTime(sh.endTime)}</AppText>
                    {!!sh.description && <AppText style={s.hint}>{sh.description}</AppText>}
                    <View style={{ marginTop: 10 }}><WButton size="sm" variant="dangerOutline" fullWidth={false} icon="trash-outline" title="Xóa" onPress={() => deleteShift(sh.shiftId)} /></View>
                  </TableCard>
                </TouchableOpacity>
              ))}
              <Pager {...shiftPager} />
            </>
          )}
        </WCard>
      )}

      {/* day modal */}
      <WModal isOpen={!!selectedDay && !editingItem} onClose={() => setSelectedDay(null)} icon="calendar-outline" title={`Lịch làm việc ngày ${selectedDay ? formatDate(selectedDay) : ''}`} subtitle={`${selectedDayLabel} · ${dayRows.length} ca làm việc`}
        footer={<><FooterBtn><WButton size="sm" variant="outline" icon="person-add-outline" title="Gán ca" onPress={() => { const d = selectedDay!; setSelectedDay(null); openAssign(d); }} /></FooterBtn><FooterBtn><WButton size="sm" title="Đóng" onPress={() => setSelectedDay(null)} /></FooterBtn></>}>
        {dayRows.length === 0 ? <EmptyState icon="calendar-outline">Chưa có nhân viên nào được xếp ca trong ngày này.</EmptyState> : (
          <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm }}>
            {dayRows.map((it, i) => {
              const sl = SLOT_BY_KEY[slotOf(it)]; const meta = statusMeta(it.status);
              return (
                <TouchableOpacity key={it.scheduleId} activeOpacity={0.7} onPress={() => startEdit(it)}>
                  <TableCard last={i === dayRows.length - 1}>
                    <View style={s.between}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}><View style={[s.slotBadge, { backgroundColor: sl.color }]}><AppText style={s.slotBadgeText}>{sl.key}</AppText></View><AppText style={{ fontFamily: FONTS.family.bodyBold, flex: 1 }}>{getStaffName(it)}</AppText></View>
                      <View style={[s.statusPill, { backgroundColor: meta.bg }]}><AppText style={{ fontSize: 11, fontFamily: FONTS.family.bodySemiBold, color: meta.color }}>{meta.label}</AppText></View>
                    </View>
                    <AppText style={s.line}>{roleLabelOf(it.role || it.roleCode)} · {getPhone(it)}</AppText>
                    <AppText style={s.hint}>{getShiftName(it)} · {getTimeRange(it)}</AppText>
                    {!!it.notes && <AppText style={s.hint}>{it.notes}</AppText>}
                    <View style={{ marginTop: 10 }}><WButton size="sm" variant="dangerOutline" fullWidth={false} icon="trash-outline" title="Hủy ca" onPress={() => deleteSchedule(it.scheduleId)} /></View>
                  </TableCard>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </WModal>

      {/* edit schedule */}
      <WModal isOpen={!!editingItem} onClose={() => setEditingId(null)} icon="create-outline" title="Chỉnh sửa ca làm việc" subtitle={editingItem ? `${getStaffName(editingItem)} · ${formatDate(dateOfSchedule(editingItem) || selectedDay)}` : undefined}
        footer={editingItem ? <><FooterBtn><WButton size="sm" variant="dangerOutline" title="Hủy ca" onPress={() => deleteSchedule(editingItem.scheduleId)} /></FooterBtn><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setEditingId(null)} /></FooterBtn><FooterBtn><WButton size="sm" title={savingEdit ? 'Đang lưu...' : 'Lưu'} disabled={savingEdit} onPress={() => saveEdit(editingItem)} /></FooterBtn></> : undefined}>
        <View style={{ marginBottom: 16 }}><WLabel>Chuyển sang ca (chỉ áp dụng cho ngày này)</WLabel><SelectField ariaLabel="Chọn ca" icon="time-outline" value={editForm.shiftId} onChange={(v) => setEditForm((f) => ({ ...f, shiftId: v }))} options={shiftOptions} /></View>
        <View style={{ marginBottom: 16 }}><WLabel>Trạng thái</WLabel><SelectField ariaLabel="Chọn trạng thái" icon="flag-outline" value={editForm.status} onChange={(v) => setEditForm((f) => ({ ...f, status: v }))} options={STATUS_OPTIONS} /></View>
        <WInput label="Ghi chú" placeholder="Ghi chú cho ca này (tùy chọn)" value={editForm.notes} onChangeText={(t) => setEditForm((f) => ({ ...f, notes: t }))} />
      </WModal>

      {/* single assign */}
      <WModal isOpen={scheduleModalOpen} onClose={() => setScheduleModalOpen(false)} icon="person-add-outline" title="Gán ca làm việc lẻ" subtitle="Chọn nhân viên, ca làm việc và ngày cụ thể."
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setScheduleModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submittingSchedule ? 'Đang lưu...' : 'Phân công'} disabled={submittingSchedule} onPress={assignSchedule} /></FooterBtn></>}>
        <View style={{ marginBottom: 16 }}><WLabel required>Nhân viên</WLabel><SelectField ariaLabel="Chọn nhân viên" icon="person-outline" value={assignForm.accountId} onChange={(v) => setAssignForm((f) => ({ ...f, accountId: v }))} options={staffOptions} /></View>
        <View style={{ marginBottom: 16 }}><WLabel required>Ca làm việc</WLabel><SelectField ariaLabel="Chọn ca làm việc" icon="time-outline" value={assignForm.shiftId} onChange={(v) => setAssignForm((f) => ({ ...f, shiftId: v }))} options={shiftOptions} /></View>
        <View style={{ marginBottom: 16 }}><WLabel required>Ngày làm việc</WLabel><DateField ariaLabel="Ngày làm việc" value={assignForm.workDate} onChange={(v) => setAssignForm((f) => ({ ...f, workDate: v }))} /></View>
        <WInput label="Ghi chú" placeholder="Ghi chú phân công (tùy chọn)" value={assignForm.notes} onChangeText={(t) => setAssignForm((f) => ({ ...f, notes: t }))} />
      </WModal>

      {/* bulk assign */}
      <WModal isOpen={bulkModalOpen} onClose={() => setBulkModalOpen(false)} icon="calendar-outline" title="Phân công lịch làm việc theo lô" subtitle="Xếp ca cho nhiều nhân viên trong một khoảng ngày và các thứ trong tuần."
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setBulkModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submittingBulk ? 'Đang phân công...' : `Phân công (${bulkForm.accountIds.length})`} disabled={submittingBulk || bulkForm.accountIds.length === 0} onPress={bulkSubmit} /></FooterBtn></>}>
        <View style={{ marginBottom: 16 }}><WLabel required>Ca làm việc</WLabel><SelectField ariaLabel="Chọn ca làm việc" icon="time-outline" value={bulkForm.shiftId} onChange={(v) => setBulkForm((p: any) => ({ ...p, shiftId: v }))} options={shiftOptions} /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <WLabel required>Nhân viên ({bulkForm.accountIds.length})</WLabel>
          <View style={{ flexDirection: 'row', gap: 4 }}><WButton size="sm" variant="ghost" fullWidth={false} title="Chọn tất cả" onPress={selectAllStaff} /><WButton size="sm" variant="ghost" fullWidth={false} title="Bỏ chọn" onPress={deselectAllStaff} /></View>
        </View>
        <View style={{ gap: 8, marginBottom: 8 }}>
          <SearchField label="Tìm nhân viên" placeholder="Tìm nhanh theo tên nhân viên…" value={bulkStaffSearch} onChangeText={setBulkStaffSearch} />
          <SelectField ariaLabel="Lọc theo bộ phận" icon="people-outline" value={bulkStaffRole} onChange={setBulkStaffRole} options={BULK_ROLE_OPTIONS} />
        </View>
        <View style={s.staffBox}>
          {staffForBulk.length === 0 ? <AppText style={{ padding: 16, textAlign: 'center', color: COLORS.textMuted }}>Không tìm thấy nhân viên phù hợp</AppText> : (
            <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
              {staffForBulk.map((a) => {
                const id = a.accountId || a.id; const on = bulkForm.accountIds.includes(id);
                return (
                  <TouchableOpacity key={id} onPress={() => toggleBulkStaff(id)} style={[s.staffRow, on && { backgroundColor: COLORS.primarySubtle }]}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? COLORS.primary : COLORS.textMuted} />
                    <View style={{ flex: 1 }}><AppText style={{ fontSize: 14, fontFamily: FONTS.family.bodySemiBold }}>{a.fullName || a.username}</AppText><AppText style={s.hint}>{roleLabelOf(a.roleCode || a.role)}</AppText></View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
        <View style={{ marginVertical: 16 }}><WLabel>Từ ngày</WLabel><DateField ariaLabel="Từ ngày" value={bulkForm.startDate} onChange={(v) => setBulkForm((p: any) => ({ ...p, startDate: v }))} /></View>
        <View style={{ marginBottom: 16 }}><WLabel>Đến ngày</WLabel><DateField ariaLabel="Đến ngày" min={bulkForm.startDate} value={bulkForm.endDate} onChange={(v) => setBulkForm((p: any) => ({ ...p, endDate: v }))} /></View>
        <WLabel>Các ngày trong tuần muốn xếp lịch</WLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
          {[['ALL', 'Cả tuần'], ['WEEKDAYS', 'T2–T6'], ['WEEKENDS', 'T7–CN'], ['CLEAR', 'Bỏ chọn']].map(([k, l]) => <WButton key={k} size="sm" variant="ghost" fullWidth={false} title={l} onPress={() => preset(k)} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
          {DAYS_OF_WEEK.map((d) => { const on = bulkForm.daysOfWeek.includes(d.key); return <TouchableOpacity key={d.key} onPress={() => toggleDow(d.key)} style={[s.dowPill, on && { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}><AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: on ? '#fff' : COLORS.textLight }}>{d.label}</AppText></TouchableOpacity>; })}
        </View>
        <AppText style={[s.hint, { marginBottom: 14 }]}>* Nếu không chọn thứ nào, hệ thống sẽ xếp ca cho tất cả các ngày trong dải ngày trên.</AppText>
        <WSwitchRow boxed value={!!bulkForm.overwrite} onValueChange={(v) => setBulkForm((p: any) => ({ ...p, overwrite: v }))} title="Ghi đè ca nếu nhân viên đã có lịch trong ngày" hint="Nếu tắt, các ngày nhân viên đã có lịch sẽ được tự động bỏ qua." />
        <WInput label="Ghi chú phân công (tùy chọn)" placeholder="VD: Phân ca tăng cường tuần cao điểm" value={bulkForm.notes} onChangeText={(t) => setBulkForm((p: any) => ({ ...p, notes: t }))} />
      </WModal>

      {/* shift definition */}
      <WModal isOpen={shiftModalOpen} onClose={() => setShiftModalOpen(false)} icon="time-outline" title={editShiftId ? 'Chỉnh sửa ca làm việc' : 'Thêm ca làm việc'} subtitle="Định nghĩa tên ca và khung giờ làm việc"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setShiftModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submittingShift ? 'Đang lưu...' : editShiftId ? 'Lưu thay đổi' : 'Tạo ca'} disabled={submittingShift} onPress={saveShift} /></FooterBtn></>}>
        <WInput label="Tên ca làm việc *" placeholder="VD: Ca sáng, Ca chiều, Ca đêm" value={shiftForm.shiftName} onChangeText={(t) => setShiftForm((f) => ({ ...f, shiftName: t }))} />
        <View style={{ marginBottom: 16 }}><WLabel>Giờ bắt đầu</WLabel><TimeField ariaLabel="Giờ bắt đầu" value={shiftForm.startTime} onChange={(v) => setShiftForm((f) => ({ ...f, startTime: v }))} /></View>
        <View style={{ marginBottom: 16 }}><WLabel>Giờ kết thúc</WLabel><TimeField ariaLabel="Giờ kết thúc" value={shiftForm.endTime} onChange={(v) => setShiftForm((f) => ({ ...f, endTime: v }))} /></View>
        <WInput label="Mô tả" placeholder="Mô tả ca (tùy chọn)" value={shiftForm.description} onChangeText={(t) => setShiftForm((f) => ({ ...f, description: t }))} />
      </WModal>
    </PortalPage>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  line: { marginTop: 6, fontSize: 13, color: COLORS.text },
  toolbar: { padding: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  toolbarTitle: { fontSize: 16, fontFamily: FONTS.family.bodyBold, color: COLORS.text },
  calBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
  viewToggle: { flexDirection: 'row', gap: 4, padding: 3, backgroundColor: COLORS.backgroundAlt, borderRadius: RADIUS.md },
  viewBtn: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  slotBadge: { width: 18, height: 18, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  slotBadgeText: { color: '#fff', fontSize: 10, fontFamily: FONTS.family.bodyBold },
  mHead: { width: `${100 / 7}%`, paddingVertical: 8, alignItems: 'center', backgroundColor: COLORS.backgroundAlt, borderWidth: 0.5, borderColor: COLORS.borderLight },
  mHeadText: { fontSize: 11, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight },
  mCell: { width: `${100 / 7}%`, minHeight: 78, padding: 3, borderWidth: 0.5, borderColor: COLORS.borderLight, backgroundColor: COLORS.surface, alignItems: 'center', gap: 3 },
  dayNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  mChip: { alignSelf: 'stretch', paddingVertical: 1, borderRadius: 3, alignItems: 'center' },
  mChipText: { fontSize: 10, fontFamily: FONTS.family.bodyBold },
  tlName: { width: NAME_W, padding: 8, justifyContent: 'center', borderRightWidth: 1, borderRightColor: COLORS.borderLight },
  bar: { position: 'absolute', top: 10, height: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, borderWidth: 1, borderRadius: 5 },
  statusPill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999 },
  staffBox: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm, overflow: 'hidden' },
  staffRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  dowPill: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
});
