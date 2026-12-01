// Port of web AdminLoyaltyPage.jsx (mobile view): tiers, members, point adjustment and tier benefits CRUD.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField, WSwitchRow } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import DateField from '../../components/ui/DateField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, Pager, TableCard, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDateTime, formatVND } from '../../services/portalApi';
import { confirmAction } from '../../utils/confirm';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const TIER_COLORS: Record<string, string> = { SEASHELL: '#94a3b8', STARFISH: '#f59e0b', CORAL: '#f97316', PEARL: '#8b5cf6' };
const tierColor = (c?: string) => TIER_COLORS[c || ''] || '#94a3b8';
const unwrapList = (res: any): any[] => {
  if (Array.isArray(res)) return res;
  const d = res && typeof res === 'object' && 'data' in res ? res.data : res;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.content)) return d.content;
  if (Array.isArray(d?.items)) return d.items;
  return [];
};
const readList = (res: any, fallback: string) => (res == null ? { list: [], error: fallback } : res.success === false ? { list: [], error: res.message || fallback } : { list: unwrapList(res), error: null as string | null });
const toDateInput = (v: any) => { if (!v) return ''; if (Array.isArray(v)) { const [y, m = 1, d = 1] = v; return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; } return String(v).slice(0, 10); };
const normTier = (t: any) => ({ ...t, tierId: t.tierId ?? t.tier_id ?? t.id, tierCode: t.tierCode ?? t.tier_code ?? t.code, tierName: t.tierName ?? t.tier_name ?? t.name ?? t.tierCode, minScore: t.minScore ?? t.min_score ?? 0, tierLevel: t.tierLevel ?? t.tier_level ?? t.level ?? 1, description: t.description ?? '' });
const normCustomer = (c: any, lowest: any) => {
  const tierCode = c.tierCode ?? c.tier_code ?? c.tier?.tierCode ?? lowest?.tierCode ?? '';
  return { ...c, customerId: c.customerId ?? c.customer_id ?? c.id, customerName: c.customerName ?? c.fullName ?? c.full_name ?? c.name ?? '', fullName: c.fullName ?? c.full_name ?? c.customerName ?? c.name ?? '', phone: c.phone ?? c.phoneNumber ?? '', email: c.email ?? '', idType: c.idType ?? c.id_type ?? '', idNumber: c.idNumber ?? c.id_number ?? '', idIssueDate: toDateInput(c.idIssueDate ?? c.id_issue_date), idIssuePlace: c.idIssuePlace ?? c.id_issue_place ?? '', nationality: c.nationality ?? '', tierCode, tierName: c.tierName ?? c.tier_name ?? c.tier?.tierName ?? lowest?.tierName ?? tierCode, totalScore: c.totalScore ?? c.currentScore ?? c.total_score ?? 0, totalStayDays: c.totalStayDays ?? c.total_stay_days ?? 0, totalSpent: c.totalSpent ?? c.total_spent ?? 0 };
};
const BENEFIT_TYPES = [{ value: 'ROOM_DISCOUNT', label: 'Giảm giá tiền phòng' }, { value: 'FREE_SERVICE', label: 'Dịch vụ miễn phí' }];
const PERIOD_OPTIONS = [{ value: 'DAY', label: 'Ngày' }, { value: 'MONTH', label: 'Tháng' }, { value: 'YEAR', label: 'Năm' }];
const ID_TYPES = [{ value: 'CCCD', label: 'CCCD' }, { value: 'CMND', label: 'CMND' }, { value: 'PASSPORT', label: 'Hộ chiếu' }];
const EMPTY_BENEFIT = { tierId: '', benefitName: '', benefitType: 'ROOM_DISCOUNT', discountPercent: '10', serviceId: '', quota: '', periodType: 'YEAR', isActive: true, description: '' };

export default function AdminLoyaltyScreen() {
  const [tiers, setTiers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<any>(null);
  const selected = customers.find((c) => c.customerId === selectedId) || null;
  const [transactions, setTransactions] = useState<any[]>([]);
  const [txnLoading, setTxnLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [adjustModal, setAdjustModal] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ scoreAdjust: '', note: '' });
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [tierModal, setTierModal] = useState(false);
  const [tierTarget, setTierTarget] = useState<any>(null);
  const [tierForm, setTierForm] = useState({ tierName: '', tierLevel: '', minScore: '', description: '' });
  const [tierSubmitting, setTierSubmitting] = useState(false);
  const [benefits, setBenefits] = useState<any[]>([]);
  const [benefitsLoading, setBenefitsLoading] = useState(false);
  const [bTierFilter, setBTierFilter] = useState('ALL');
  const [bTypeFilter, setBTypeFilter] = useState('ALL');
  const [bSearch, setBSearch] = useState('');
  const [services, setServices] = useState<any[]>([]);
  const [benefitModal, setBenefitModal] = useState(false);
  const [editingBenefit, setEditingBenefit] = useState<any>(null);
  const [benefitForm, setBenefitForm] = useState<any>(EMPTY_BENEFIT);
  const [benefitSubmitting, setBenefitSubmitting] = useState(false);

  const loadBenefits = useCallback(async () => {
    setBenefitsLoading(true);
    try { setBenefits(unwrapList(await apiCall('/api/admin/loyalty/benefits', { silentError: true }))); } catch { setBenefits([]); } finally { setBenefitsLoading(false); }
  }, []);
  const loadServices = useCallback(async () => { try { setServices(unwrapList(await apiCall('/api/admin/services', { silentError: true }))); } catch { /* silent */ } }, []);
  const loadData = useCallback(async () => {
    setLoading(true); setLoadError('');
    const [t, c] = await Promise.all([apiCall('/api/admin/loyalty/tiers', { silentError: true }), apiCall('/api/admin/loyalty/customers', { silentError: true })]);
    const tr = readList(t, 'Không thể tải danh sách hạng thành viên.'); const cr = readList(c, 'Không thể tải danh sách khách hàng.');
    const tierList = tr.list.map(normTier).sort((a, b) => Number(a.minScore) - Number(b.minScore));
    setTiers(tierList); setCustomers(cr.list.map((row) => normCustomer(row, tierList[0]))); setLoadError(cr.error || tr.error || '');
    setLoading(false); loadBenefits(); loadServices();
  }, [loadBenefits, loadServices]);
  useEffect(() => { loadData(); }, [loadData]);

  const loadTransactions = useCallback(async (id: any) => {
    setTxnLoading(true);
    try { const res = await apiCall(`/api/admin/loyalty/customers/${id}/transactions`, { silentError: true }); setTransactions(res?.success ? res.data || [] : []); } catch { setTransactions([]); } finally { setTxnLoading(false); }
  }, []);
  const selectCustomer = (c: any) => { setSelectedId(c.customerId); setTransactions([]); loadTransactions(c.customerId); };

  const handleAdjust = async () => {
    if (!selected) return;
    const score = Number(adjustForm.scoreAdjust);
    if (isNaN(score) || score === 0) { addToast('Vui lòng nhập số điểm cần điều chỉnh (dương để cộng, âm để trừ).', 'warning'); return; }
    setAdjustSubmitting(true);
    try {
      const res = await apiCall('/api/admin/loyalty/adjust-points', { method: 'POST', body: { customerId: selected.customerId, points: score, note: adjustForm.note.trim() || `Điều chỉnh điểm bởi quản trị viên (${score > 0 ? '+' : ''}${score})` } });
      if (res?.success) { addToast(`Đã điều chỉnh điểm cho ${selected.customerName || 'khách hàng'}.`, 'success'); setAdjustModal(false); setAdjustForm({ scoreAdjust: '', note: '' }); await loadData(); loadTransactions(selected.customerId); }
    } catch (e: any) { addToast(e.message || 'Không thể điều chỉnh điểm.', 'error'); }
    finally { setAdjustSubmitting(false); }
  };
  const openEdit = (c: any) => {
    setSelectedId(c.customerId);
    setEditForm({ fullName: c.fullName, phone: c.phone, email: c.email, idType: c.idType, idNumber: c.idNumber, idIssueDate: c.idIssueDate, idIssuePlace: c.idIssuePlace, nationality: c.nationality, tierCode: c.tierCode || tiers[0]?.tierCode || '', totalScore: String(c.totalScore ?? 0), totalStayDays: String(c.totalStayDays ?? 0), totalSpent: String(c.totalSpent ?? 0) });
    loadTransactions(c.customerId); setEditModal(true);
  };
  const saveCustomer = async () => {
    if (!selected) return;
    if (!String(editForm.fullName || '').trim()) { addToast('Vui lòng nhập họ và tên.', 'warning'); return; }
    setEditSubmitting(true);
    try {
      const res = await apiCall(`/api/admin/loyalty/customers/${selected.customerId}`, { method: 'PUT', body: { ...editForm, fullName: editForm.fullName.trim(), idIssueDate: editForm.idIssueDate || null, totalScore: Number(editForm.totalScore) || 0, totalStayDays: Number(editForm.totalStayDays) || 0, totalSpent: Number(editForm.totalSpent) || 0 } });
      if (res?.success !== false) { addToast('Đã cập nhật thông tin khách hàng.', 'success'); setEditModal(false); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật khách hàng.', 'error'); }
    finally { setEditSubmitting(false); }
  };

  const openTierEdit = (code: string) => {
    const t = tiers.find((x) => x.tierCode === code);
    if (!t) { addToast('Không tìm thấy thông tin hạng này.', 'warning'); return; }
    setTierTarget(t); setTierForm({ tierName: t.tierName || '', tierLevel: String(t.tierLevel ?? ''), minScore: String(t.minScore ?? 0), description: t.description || '' }); setTierModal(true);
  };
  const saveTier = async () => {
    if (!tierTarget) return;
    if (!tierForm.tierName.trim()) { addToast('Vui lòng nhập tên hạng.', 'warning'); return; }
    const level = Number(tierForm.tierLevel), minScore = Number(tierForm.minScore);
    if (!Number.isInteger(level) || level < 1) { addToast('Cấp độ hạng phải là số nguyên từ 1 trở lên.', 'warning'); return; }
    if (isNaN(minScore) || minScore < 0) { addToast('Điểm tối thiểu phải là số không âm.', 'warning'); return; }
    setTierSubmitting(true);
    try {
      const res = await apiCall(`/api/admin/loyalty/tiers/${tierTarget.tierId}`, { method: 'PUT', body: { tierName: tierForm.tierName.trim(), tierLevel: level, minScore, description: tierForm.description.trim() } });
      if (res?.success !== false) { addToast(`Đã cập nhật hạng ${tierForm.tierName.trim()}.`, 'success'); setTierModal(false); await loadData(); }
    } catch (e: any) { addToast(e.message || 'Không thể cập nhật hạng thành viên.', 'error'); }
    finally { setTierSubmitting(false); }
  };

  const openCreateBenefit = () => { setEditingBenefit(null); setBenefitForm({ ...EMPTY_BENEFIT, tierId: tiers[0]?.tierId ? String(tiers[0].tierId) : '', serviceId: services[0]?.serviceId ? String(services[0].serviceId) : '' }); setBenefitModal(true); };
  const openEditBenefit = (b: any) => { setEditingBenefit(b); setBenefitForm({ tierId: b.tierId ? String(b.tierId) : '', benefitName: b.benefitName || '', benefitType: b.benefitType || 'ROOM_DISCOUNT', discountPercent: b.discountPercent != null ? String(b.discountPercent) : '', serviceId: b.serviceId ? String(b.serviceId) : '', quota: b.quota != null ? String(b.quota) : '', periodType: b.periodType || 'YEAR', isActive: b.isActive ?? true, description: b.description || '' }); setBenefitModal(true); };
  const saveBenefit = async () => {
    const f = benefitForm;
    if (!f.benefitName.trim()) { addToast('Vui lòng nhập tên đặc quyền.', 'warning'); return; }
    if (!f.tierId) { addToast('Vui lòng chọn hạng thành viên áp dụng.', 'warning'); return; }
    if (f.benefitType === 'ROOM_DISCOUNT') { const d = Number(f.discountPercent); if (isNaN(d) || d <= 0 || d > 100) { addToast('Phần trăm giảm giá phòng phải từ 1% đến 100%.', 'warning'); return; } }
    if (f.benefitType === 'FREE_SERVICE') {
      if (!f.serviceId) { addToast('Vui lòng chọn dịch vụ được miễn phí.', 'warning'); return; }
      if (f.quota === '' || Number(f.quota) < 1) { addToast('Vui lòng nhập số lượt sử dụng (tối thiểu 1 lượt mỗi chu kỳ).', 'warning'); return; }
    }
    setBenefitSubmitting(true);
    try {
      const payload = { tierId: Number(f.tierId), benefitName: f.benefitName.trim(), benefitType: f.benefitType, discountPercent: f.benefitType === 'ROOM_DISCOUNT' && f.discountPercent ? Number(f.discountPercent) : null, serviceId: f.benefitType === 'FREE_SERVICE' && f.serviceId ? Number(f.serviceId) : null, quota: f.benefitType === 'FREE_SERVICE' ? Math.max(1, Number(f.quota)) : null, periodType: f.periodType || 'YEAR', isActive: Boolean(f.isActive), description: f.description.trim() || null };
      const res = await apiCall(editingBenefit ? `/api/admin/loyalty/benefits/${editingBenefit.tierBenefitId}` : '/api/admin/loyalty/benefits', { method: editingBenefit ? 'PUT' : 'POST', body: payload });
      if (res?.success !== false) { addToast(editingBenefit ? 'Cập nhật đặc quyền thành công.' : 'Thêm đặc quyền mới thành công.', 'success'); setBenefitModal(false); loadBenefits(); }
    } catch (e: any) { addToast(e?.message || 'Không thể lưu đặc quyền.', 'error'); }
    finally { setBenefitSubmitting(false); }
  };
  const deleteBenefit = async (b: any) => {
    if (!(await confirmAction(`Bạn có chắc chắn muốn xóa đặc quyền "${b.benefitName}"?`))) return;
    try { const res = await apiCall(`/api/admin/loyalty/benefits/${b.tierBenefitId}`, { method: 'DELETE' }); if (res?.success !== false) { addToast('Đã xóa đặc quyền thành công.', 'success'); loadBenefits(); } }
    catch (e: any) { addToast(e?.message || 'Không thể xóa đặc quyền.', 'error'); }
  };
  const toggleBenefit = async (b: any) => {
    const next = !b.isActive;
    try { const res = await apiCall(`/api/admin/loyalty/benefits/${b.tierBenefitId}`, { method: 'PUT', body: { isActive: next } }); if (res?.success !== false) { addToast(`Đã ${next ? 'kích hoạt' : 'tạm dừng'} đặc quyền "${b.benefitName}".`, 'success'); loadBenefits(); } }
    catch (e: any) { addToast(e?.message || 'Không thể thay đổi trạng thái đặc quyền.', 'error'); }
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    return (tierFilter === 'ALL' || c.tierCode === tierFilter) && (!q || [c.customerName, c.phone, c.email, c.idNumber, c.nationality, c.tierName, c.tierCode].some((v) => String(v || '').toLowerCase().includes(q)));
  });
  const filteredBenefits = useMemo(() => benefits.filter((b) => {
    const q = bSearch.trim().toLowerCase();
    return (bTierFilter === 'ALL' || String(b.tierId) === String(bTierFilter) || b.tierCode === bTierFilter) && (bTypeFilter === 'ALL' || b.benefitType === bTypeFilter) &&
      (!q || (b.benefitName && b.benefitName.toLowerCase().includes(q)) || (b.description && b.description.toLowerCase().includes(q)) || (b.tierName && b.tierName.toLowerCase().includes(q)) || (b.serviceName && b.serviceName.toLowerCase().includes(q)));
  }), [benefits, bTierFilter, bTypeFilter, bSearch]);
  const tierFilterOptions = [{ value: 'ALL', label: 'Tất cả hạng thành viên' }, ...tiers.map((t) => ({ value: t.tierCode, label: t.tierName }))];
  const pager = usePaged(filtered, 5);
  const bPager = usePaged(filteredBenefits, 5);
  const serviceOptions = services.map((sv) => ({ value: String(sv.serviceId), label: sv.serviceName }));

  const TierChip = ({ code, name, onPress }: { code?: string; name?: string; onPress?: () => void }) => (
    <TouchableOpacity disabled={!onPress} onPress={onPress} style={[s.tierChip, { backgroundColor: tierColor(code) }]}><AppText style={s.tierChipText}>{name || code || '—'}</AppText></TouchableOpacity>
  );

  return (
    <PortalPage onRefresh={loadData}>
      <PageTitle divider={false} title="Quản Lý Chương Trình Loyalty" subtitle="Xem hạng thành viên, điểm tích lũy và điều chỉnh điểm thưởng cho khách hàng.">
        <WButton variant="outline" icon="refresh" title="Làm mới" onPress={loadData} disabled={loading} />
      </PageTitle>

      {tiers.length > 0 && (
        <View style={s.tierGrid}>
          {tiers.map((t) => (
            <TouchableOpacity key={t.tierId} activeOpacity={0.8} onPress={() => openTierEdit(t.tierCode)} style={[s.tierCard, { borderTopColor: tierColor(t.tierCode) }]}>
              <View style={s.between}><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 15, color: tierColor(t.tierCode) }}>{t.tierName}</AppText><Ionicons name="pencil" size={12} color={COLORS.textMuted} /></View>
              <AppText style={s.hint}>Từ {Number(t.minScore || 0).toLocaleString('vi-VN')} điểm</AppText>
              <AppText style={{ marginTop: 8, fontSize: 22, fontFamily: FONTS.family.bodyBold }}>{customers.filter((c) => c.tierCode === t.tierCode).length}<AppText style={{ fontSize: 12, fontFamily: FONTS.family.body, color: COLORS.textMuted }}> khách</AppText></AppText>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={{ gap: 20 }}>
        <WCard>
          <ToolbarTitle icon="people-outline" title="Danh sách Khách hàng" />
          <CardBody style={{ gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
            <SearchField label="Tìm kiếm hội viên" placeholder="Tên, SĐT, email, số giấy tờ, quốc tịch, hạng..." value={search} onChangeText={setSearch} />
            <SelectField ariaLabel="Lọc hạng thành viên" icon="funnel-outline" value={tierFilter} onChange={setTierFilter} options={tierFilterOptions} />
          </CardBody>
          {!!loadError && !loading && (
            <View style={s.err}><View style={{ flexDirection: 'row', gap: 6, flex: 1 }}><Ionicons name="warning-outline" size={14} color={COLORS.error} /><AppText style={{ color: COLORS.error, flex: 1 }}>{loadError}</AppText></View><WButton size="sm" variant="outline" fullWidth={false} title="Thử lại" onPress={loadData} /></View>
          )}
          {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="people-outline">Không tìm thấy hội viên nào.</EmptyState> : (
            <>
              {pager.rows.map((c, i) => (
                <TouchableOpacity key={c.customerId} activeOpacity={0.7} onPress={() => { selectCustomer(c); setDetailOpen(true); }} style={selected?.customerId === c.customerId ? { backgroundColor: 'rgba(2,132,199,0.06)' } : undefined}>
                  <TableCard last={i === pager.rows.length - 1}>
                    <View style={s.between}>
                      <View style={{ flex: 1 }}>
                        <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{c.customerName || '—'}</AppText>
                        <AppText style={s.hint}>{[c.phone, c.email].filter(Boolean).join(' · ') || '—'}</AppText>
                        <AppText style={s.hint}>{[c.idNumber && `${c.idType || 'Giấy tờ'}: ${c.idNumber}`, c.nationality].filter(Boolean).join(' · ')}</AppText>
                      </View>
                      <TierChip code={c.tierCode} name={c.tierName} onPress={() => openTierEdit(c.tierCode)} />
                    </View>
                    <View style={s.grid}>
                      <View style={s.cell}><AppText style={s.hint}>Điểm</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold }}>{Number(c.totalScore || 0).toLocaleString('vi-VN')}</AppText></View>
                      <View style={s.cell}><AppText style={s.hint}>Ngày lưu trú</AppText><AppText style={{ fontSize: 13 }}>{c.totalStayDays || 0} đêm</AppText></View>
                      <View style={s.cell}><AppText style={s.hint}>Tổng chi tiêu</AppText><AppText style={{ fontSize: 13 }}>{formatVND(c.totalSpent || 0)}</AppText></View>
                    </View>
                    <View style={{ marginTop: 10 }}><WButton size="sm" variant="outline" fullWidth={false} icon="swap-vertical" title="Điều chỉnh" onPress={() => { selectCustomer(c); setAdjustModal(true); setAdjustForm({ scoreAdjust: '', note: '' }); }} /></View>
                  </TableCard>
                </TouchableOpacity>
              ))}
              <Pager {...pager} />
            </>
          )}
        </WCard>

        <WCard>
          <ToolbarTitle icon="gift-outline" title="Đặc quyền hội viên" right={<View style={{ flexDirection: 'row', gap: 8 }}><WButton size="sm" variant="outline" fullWidth={false} icon="refresh" title="Làm mới" onPress={loadBenefits} disabled={benefitsLoading} /><WButton size="sm" fullWidth={false} icon="add" title="Thêm" onPress={openCreateBenefit} /></View>} />
          <AppText style={[s.hint, { paddingHorizontal: 16, paddingTop: 10 }]}>Cấu hình các ưu đãi, giảm giá phòng và dịch vụ miễn phí tự động theo hạng thành viên.</AppText>
          <CardBody style={{ gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
            <SearchField label="Tìm đặc quyền" placeholder="Tìm tên đặc quyền, dịch vụ, mô tả..." value={bSearch} onChangeText={setBSearch} />
            <SelectField ariaLabel="Lọc theo hạng" icon="diamond-outline" value={bTierFilter} onChange={setBTierFilter} options={[{ value: 'ALL', label: 'Tất cả các hạng' }, ...tiers.map((t) => ({ value: String(t.tierId), label: t.tierName }))]} />
            <SelectField ariaLabel="Lọc theo loại" icon="funnel-outline" value={bTypeFilter} onChange={setBTypeFilter} options={[{ value: 'ALL', label: 'Tất cả loại đặc quyền' }, ...BENEFIT_TYPES.map((t) => ({ value: t.value, label: t.value === 'ROOM_DISCOUNT' ? 'Giảm giá phòng' : 'Miễn phí dịch vụ' }))]} />
          </CardBody>
          {benefitsLoading ? <LoadingCard /> : filteredBenefits.length === 0 ? (
            <EmptyState icon="gift-outline" action={<WButton size="sm" icon="add" title="Thêm đặc quyền" onPress={openCreateBenefit} style={{ marginTop: 12 }} fullWidth={false} />}>Chưa có đặc quyền nào phù hợp.</EmptyState>
          ) : (
            <>
              {bPager.rows.map((b, i) => {
                const period = b.periodType === 'DAY' ? 'ngày' : b.periodType === 'MONTH' ? 'tháng' : 'năm';
                return (
                  <TouchableOpacity key={b.tierBenefitId} activeOpacity={0.7} onPress={() => openEditBenefit(b)}>
                    <TableCard last={i === bPager.rows.length - 1}>
                      <View style={s.between}>
                        <TierChip code={b.tierCode} name={b.tierName || b.tierCode || 'Mọi hạng'} />
                        <Badge tone={b.isActive ? 'success' : 'muted'}>{b.isActive ? 'Đang áp dụng' : 'Tạm dừng'}</Badge>
                      </View>
                      <AppText style={{ marginTop: 8, fontFamily: FONTS.family.bodyBold, fontSize: 13.5 }}>{b.benefitName}</AppText>
                      {!!b.description && <AppText style={s.hint}>{b.description}</AppText>}
                      <View style={{ marginTop: 8 }}>
                        {b.benefitType === 'ROOM_DISCOUNT' ? <View style={[s.typePill, { backgroundColor: '#f3e8ff' }]}><Ionicons name="pricetag" size={11} color="#7e22ce" /><AppText style={[s.typeText, { color: '#7e22ce' }]}>Giảm {b.discountPercent ? `${Number(b.discountPercent)}%` : ''} tiền phòng</AppText></View>
                          : b.benefitType === 'FREE_SERVICE' ? <View style={[s.typePill, { backgroundColor: '#e0f2fe' }]}><Ionicons name="sparkles" size={11} color="#0369a1" /><AppText style={[s.typeText, { color: '#0369a1' }]}>Miễn phí DV {b.serviceName ? `(${b.serviceName})` : ''}</AppText></View>
                            : <View style={[s.typePill, { backgroundColor: '#f1f5f9' }]}><AppText style={[s.typeText, { color: '#475569' }]}>{b.benefitType}</AppText></View>}
                      </View>
                      <AppText style={{ marginTop: 8, fontSize: 13 }}>Hạn mức: {b.quota == null || b.quota === '' ? <AppText style={{ color: COLORS.success, fontFamily: FONTS.family.bodySemiBold }}>Không giới hạn</AppText> : <AppText><AppText style={{ fontFamily: FONTS.family.bodyBold }}>{b.quota} lượt</AppText><AppText style={s.hint}> / {period}</AppText></AppText>}</AppText>
                      <View style={s.actions}>
                        <WButton size="sm" fullWidth={false} variant={b.isActive ? 'outline' : 'primary'} icon={b.isActive ? 'pause-circle-outline' : 'play-circle-outline'} title={b.isActive ? 'Tạm dừng' : 'Áp dụng'} onPress={() => toggleBenefit(b)} />
                        <WButton size="sm" fullWidth={false} variant="dangerOutline" icon="trash-outline" title="Xóa" onPress={() => deleteBenefit(b)} />
                      </View>
                    </TableCard>
                  </TouchableOpacity>
                );
              })}
              <Pager {...bPager} />
            </>
          )}
        </WCard>
      </View>

      {/* customer detail */}
      <WModal isOpen={detailOpen && !!selected} onClose={() => { if (adjustModal || editModal) return; setDetailOpen(false); }} icon="person-outline" title={selected?.customerName || 'Chi tiết hội viên'} subtitle={selected ? [selected.phone, selected.email].filter(Boolean).join(' · ') || undefined : undefined}
        footer={<>
          <FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setDetailOpen(false)} /></FooterBtn>
          <FooterBtn><WButton size="sm" variant="outline" title="Cập nhật thông tin" onPress={() => selected && openEdit(selected)} /></FooterBtn>
          <FooterBtn><WButton size="sm" icon="swap-vertical" title="Điều chỉnh điểm" onPress={() => { setAdjustModal(true); setAdjustForm({ scoreAdjust: '', note: '' }); }} /></FooterBtn>
        </>}>
        {selected && (
          <View>
            <View style={s.grid}>
              {[{ label: 'Hạng hiện tại', value: selected.tierName || selected.tierCode, color: tierColor(selected.tierCode) }, { label: 'Điểm tích lũy', value: `${Number(selected.totalScore || 0).toLocaleString('vi-VN')} điểm` }, { label: 'Tổng đêm lưu trú', value: `${selected.totalStayDays || 0} đêm` }, { label: 'Tổng chi tiêu', value: formatVND(selected.totalSpent || 0) }].map((st) => (
                <View key={st.label} style={s.stat}><AppText style={s.hint}>{st.label}</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, color: (st as any).color || COLORS.text }}>{st.value}</AppText></View>
              ))}
            </View>
            <AppText style={{ marginTop: 18, marginBottom: 6, fontFamily: FONTS.family.bodyBold }}>Lịch sử biến động điểm</AppText>
            {txnLoading ? <ActivityIndicator color={COLORS.primary} style={{ margin: 20 }} /> : transactions.length === 0 ? <AppText style={{ color: COLORS.textMuted, textAlign: 'center', padding: 16 }}>Chưa có giao dịch điểm nào.</AppText> : (
              transactions.slice(0, 20).map((t) => (
                <View key={t.txnId} style={s.txn}>
                  <View style={{ flex: 1 }}><AppText style={{ fontSize: 13 }}>{formatDateTime(t.createdAt)}</AppText>{!!t.note && <AppText style={s.hint}>{t.note}</AppText>}</View>
                  <AppText style={{ fontFamily: FONTS.family.bodyBold, color: Number(t.scoreEarned) >= 0 ? COLORS.success : COLORS.error }}>{Number(t.scoreEarned) >= 0 ? '+' : ''}{Number(t.scoreEarned || 0).toLocaleString('vi-VN')}</AppText>
                </View>
              ))
            )}
          </View>
        )}
      </WModal>

      <WModal isOpen={adjustModal} onClose={() => setAdjustModal(false)} icon="swap-vertical" title={`Điều Chỉnh Điểm: ${selected?.customerName || ''}`} subtitle="Cộng hoặc trừ điểm thưởng tích lũy cho khách hàng"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setAdjustModal(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={adjustSubmitting ? 'Đang xử lý...' : 'Xác nhận điều chỉnh'} disabled={adjustSubmitting} onPress={handleAdjust} /></FooterBtn></>}>
        <View style={[s.stat, { width: '100%', marginBottom: 16 }]}><AppText style={{ fontSize: 13 }}>Điểm hiện tại: <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{Number(selected?.totalScore || 0).toLocaleString('vi-VN')} điểm</AppText></AppText></View>
        <WInput label="Số điểm điều chỉnh *" keyboardType="numbers-and-punctuation" placeholder="Ví dụ: 100 (cộng) hoặc -50 (trừ)" value={adjustForm.scoreAdjust} onChangeText={(t) => setAdjustForm({ ...adjustForm, scoreAdjust: t })} />
        <WInput label="Lý do / Ghi chú" multiline numberOfLines={3} placeholder="Nhập lý do điều chỉnh điểm..." value={adjustForm.note} onChangeText={(t) => setAdjustForm({ ...adjustForm, note: t })} style={{ minHeight: 84 }} />
      </WModal>

      <WModal isOpen={editModal} onClose={() => setEditModal(false)} icon="create-outline" title={`Chỉnh sửa khách hàng: ${selected?.customerName || ''}`} subtitle="Cập nhật thông tin cá nhân, giấy tờ, hạng và điểm của khách"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setEditModal(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={editSubmitting ? 'Đang lưu...' : 'Lưu thông tin'} disabled={editSubmitting} onPress={saveCustomer} /></FooterBtn></>}>
        <WInput label="Họ và tên *" value={editForm.fullName || ''} onChangeText={(t) => setEditForm({ ...editForm, fullName: t })} />
        <WInput label="Số điện thoại" keyboardType="phone-pad" value={editForm.phone || ''} onChangeText={(t) => setEditForm({ ...editForm, phone: t })} />
        <WInput label="Email" keyboardType="email-address" autoCapitalize="none" value={editForm.email || ''} onChangeText={(t) => setEditForm({ ...editForm, email: t })} />
        <WInput label="Quốc tịch" value={editForm.nationality || ''} onChangeText={(t) => setEditForm({ ...editForm, nationality: t })} />
        <View style={{ marginBottom: 16 }}><WLabel>Loại giấy tờ</WLabel><SelectField ariaLabel="Loại giấy tờ" icon="id-card-outline" value={editForm.idType || ''} onChange={(v) => setEditForm({ ...editForm, idType: v })} options={[{ value: '', label: 'Chưa chọn' }, ...ID_TYPES]} /></View>
        <WInput label="Số giấy tờ" value={editForm.idNumber || ''} onChangeText={(t) => setEditForm({ ...editForm, idNumber: t })} />
        <View style={{ marginBottom: 16 }}><WLabel>Ngày cấp</WLabel><DateField ariaLabel="Ngày cấp" placeholder="Chọn ngày cấp" value={editForm.idIssueDate || ''} onChange={(v) => setEditForm({ ...editForm, idIssueDate: v })} /></View>
        <WInput label="Nơi cấp" value={editForm.idIssuePlace || ''} onChangeText={(t) => setEditForm({ ...editForm, idIssuePlace: t })} />
        <View style={{ marginBottom: 16 }}><WLabel>Hạng thành viên</WLabel><SelectField ariaLabel="Hạng thành viên" icon="diamond-outline" value={editForm.tierCode || ''} onChange={(v) => setEditForm({ ...editForm, tierCode: v })} options={tiers.map((t) => ({ value: t.tierCode, label: `${t.tierName} (từ ${Number(t.minScore || 0).toLocaleString('vi-VN')} điểm)` }))} /></View>
        <WInput label="Điểm tích lũy" keyboardType="numeric" value={editForm.totalScore || ''} onChangeText={(t) => setEditForm({ ...editForm, totalScore: t })} />
        <WInput label="Tổng đêm lưu trú" keyboardType="numeric" value={editForm.totalStayDays || ''} onChangeText={(t) => setEditForm({ ...editForm, totalStayDays: t })} />
        <WInput label="Tổng chi tiêu (VND)" keyboardType="numeric" value={editForm.totalSpent || ''} onChangeText={(t) => setEditForm({ ...editForm, totalSpent: t })} />
      </WModal>

      <WModal isOpen={tierModal} onClose={() => setTierModal(false)} icon="diamond-outline" title={`Chỉnh sửa hạng: ${tierTarget?.tierName || ''}`} subtitle="Cập nhật tên, cấp độ, điểm tối thiểu và mô tả của hạng thành viên"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setTierModal(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={tierSubmitting ? 'Đang lưu...' : 'Lưu hạng'} disabled={tierSubmitting} onPress={saveTier} /></FooterBtn></>}>
        <WInput label="Mã hạng" value={tierTarget?.tierCode || ''} editable={false} style={{ backgroundColor: COLORS.backgroundAlt }} />
        <WInput label="Tên hạng *" value={tierForm.tierName} onChangeText={(t) => setTierForm({ ...tierForm, tierName: t })} />
        <WInput label="Cấp độ (thứ tự hạng)" keyboardType="numeric" value={tierForm.tierLevel} onChangeText={(t) => setTierForm({ ...tierForm, tierLevel: t })} />
        <WInput label="Điểm tối thiểu" keyboardType="numeric" value={tierForm.minScore} onChangeText={(t) => setTierForm({ ...tierForm, minScore: t })} />
        <WInput label="Mô tả" multiline numberOfLines={3} placeholder="Quyền lợi hoặc ghi chú về hạng này..." value={tierForm.description} onChangeText={(t) => setTierForm({ ...tierForm, description: t })} style={{ minHeight: 84 }} />
        <AppText style={s.hint}>Hiện có {customers.filter((c) => c.tierCode === tierTarget?.tierCode).length} khách ở hạng này. Đổi điểm tối thiểu không xếp hạng lại khách ngay.</AppText>
      </WModal>

      <WModal isOpen={benefitModal} onClose={() => setBenefitModal(false)} icon="gift-outline" title={editingBenefit ? `Chỉnh sửa đặc quyền: ${editingBenefit.benefitName}` : 'Thêm đặc quyền hội viên mới'} subtitle="Thiết lập quyền lợi, ưu đãi giảm giá và quà tặng theo từng hạng thẻ"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy bỏ" onPress={() => setBenefitModal(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={benefitSubmitting ? 'Đang lưu...' : editingBenefit ? 'Lưu thay đổi' : 'Tạo đặc quyền'} disabled={benefitSubmitting} onPress={saveBenefit} /></FooterBtn></>}>
        <View style={{ marginBottom: 16 }}><WLabel required>Hạng thành viên áp dụng</WLabel><SelectField ariaLabel="Chọn hạng áp dụng" icon="diamond-outline" value={benefitForm.tierId} onChange={(v) => setBenefitForm({ ...benefitForm, tierId: v })} options={tiers.map((t) => ({ value: String(t.tierId), label: `${t.tierName} (${t.tierCode})` }))} /></View>
        <WInput label="Tên đặc quyền *" placeholder="VD: Giảm 10% tiền phòng, Miễn phí bữa sáng Buffet..." value={benefitForm.benefitName} onChangeText={(t) => setBenefitForm({ ...benefitForm, benefitName: t })} />
        <View style={{ marginBottom: 16 }}><WLabel required>Loại đặc quyền</WLabel><SelectField ariaLabel="Chọn loại đặc quyền" icon="pricetag-outline" value={benefitForm.benefitType} onChange={(v) => setBenefitForm({ ...benefitForm, benefitType: v })} options={BENEFIT_TYPES} /></View>
        {benefitForm.benefitType === 'ROOM_DISCOUNT' && <WInput label="Phần trăm giảm giá phòng (%) *" keyboardType="decimal-pad" placeholder="VD: 10 (tương đương giảm 10%)" value={benefitForm.discountPercent} onChangeText={(t) => setBenefitForm({ ...benefitForm, discountPercent: t })} />}
        {benefitForm.benefitType === 'FREE_SERVICE' && (
          <>
            <View style={{ marginBottom: 16 }}><WLabel required>Dịch vụ được miễn phí</WLabel><SelectField ariaLabel="Chọn dịch vụ" icon="cafe-outline" value={benefitForm.serviceId} onChange={(v) => setBenefitForm({ ...benefitForm, serviceId: v })} options={serviceOptions.length ? serviceOptions : [{ value: '', label: 'Chưa có dịch vụ' }]} /></View>
            <WInput label="Số lượt sử dụng mỗi chu kỳ *" keyboardType="numeric" placeholder="Tối thiểu 1 lượt" value={benefitForm.quota} onChangeText={(t) => setBenefitForm({ ...benefitForm, quota: t })} />
            <View style={{ marginBottom: 16 }}><WLabel>Chu kỳ áp dụng</WLabel><SelectField ariaLabel="Chu kỳ áp dụng" icon="repeat-outline" value={benefitForm.periodType} onChange={(v) => setBenefitForm({ ...benefitForm, periodType: v })} options={PERIOD_OPTIONS} /></View>
          </>
        )}
        <WInput label="Mô tả" multiline numberOfLines={3} placeholder="Mô tả chi tiết quyền lợi..." value={benefitForm.description} onChangeText={(t) => setBenefitForm({ ...benefitForm, description: t })} style={{ minHeight: 84 }} />
        <WSwitchRow boxed value={!!benefitForm.isActive} onValueChange={(v) => setBenefitForm({ ...benefitForm, isActive: v })} title="Đang áp dụng" hint="Tắt để tạm dừng đặc quyền này mà không xóa." />
      </WModal>
    </PortalPage>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  tierGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 },
  tierCard: { width: '47.5%', flexGrow: 1, padding: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderTopWidth: 4, borderRadius: RADIUS.md },
  tierChip: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: RADIUS.md },
  tierChipText: { color: '#fff', fontSize: 11, fontFamily: FONTS.family.bodyBold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  cell: { minWidth: '28%', flexGrow: 1 },
  stat: { width: '47%', flexGrow: 1, padding: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
  txn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  typePill: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, paddingVertical: 3, paddingHorizontal: 8, borderRadius: RADIUS.md },
  typeText: { fontSize: 11.5, fontFamily: FONTS.family.bodySemiBold },
  err: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
});
