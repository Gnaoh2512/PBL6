// Port of web AdminAccountsPage.jsx (mobile view): accounts, edit / deactivate, customer service history.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, Pager, TableCard, TitleAction, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall, formatDateTime, formatVND } from '../../services/portalApi';
import { roleLabel } from '../../utils/roles';
import { confirmAction } from '../../utils/confirm';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

type Tone = 'success' | 'muted' | 'error' | 'info' | 'warning';
const ROLE_FILTER = [{ value: 'ALL', label: 'Tất cả vai trò' }, ...['ADMIN', 'MANAGER', 'RECEPTIONIST', 'HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF', 'CUSTOMER'].map((r) => ({ value: `ROLE_${r}`, label: roleLabel(r) }))];
const ROLE_FORM = ['RECEPTIONIST', 'HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF', 'MANAGER', 'ADMIN', 'CUSTOMER'].map((r) => ({ value: `ROLE_${r}`, label: roleLabel(r) }));
const STATUS_OPTIONS = [{ value: 'ACTIVE', label: 'Hoạt động' }, { value: 'INACTIVE', label: 'Vô hiệu hóa' }, { value: 'LOCKED', label: 'Bị khóa' }];
const STATUS_META: Record<string, { label: string; tone: Tone; icon: any }> = {
  ACTIVE: { label: 'Hoạt động', tone: 'success', icon: 'checkmark-circle' }, INACTIVE: { label: 'Vô hiệu hóa', tone: 'muted', icon: 'pause-circle-outline' }, LOCKED: { label: 'Bị khóa', tone: 'error', icon: 'lock-closed' },
};
const SERVICE_STATUS: Record<string, { label: string; tone: Tone; icon: any }> = {
  COMPLETED: { label: 'Hoàn tất', tone: 'success', icon: 'checkmark-circle' }, DELIVERING: { label: 'Đang phục vụ', tone: 'info', icon: 'sync' }, PENDING: { label: 'Chờ xử lý', tone: 'warning', icon: 'time-outline' },
  CANCELED: { label: 'Đã hủy', tone: 'muted', icon: 'close-circle-outline' }, CANCELLED: { label: 'Đã hủy', tone: 'muted', icon: 'close-circle-outline' },
};
const statusOf = (a: any) => String(a?.status || 'ACTIVE').toUpperCase();
const roleCodeOf = (role: any) => (typeof role === 'string' ? role : role?.roleCode || role?.code || '');
const isCustomerAccount = (a: any) => roleCodeOf(a?.role) === 'ROLE_CUSTOMER';
const EMPTY_FORM = { username: '', password: '', fullName: '', phone: '', email: '', role: 'ROLE_RECEPTIONIST' };

export default function AdminAccountsScreen() {
  const user = useAuthStore((st) => st.user);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<any>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [modalTab, setModalTab] = useState<'services' | 'info'>('services');
  const [servicesLoading, setServicesLoading] = useState(false);
  const [serviceHistory, setServiceHistory] = useState<any[]>([]);
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceStatusFilter, setServiceStatusFilter] = useState('ALL');

  const load = async () => {
    setLoading(true);
    try { const res = await apiCall('/api/admin/accounts', { silentError: true }); if (res?.success) setAccounts(res.data || []); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const fetchServiceHistory = async (accountId: any) => {
    setServicesLoading(true);
    try { const res = await apiCall(`/api/admin/accounts/${accountId}/service-history`, { silentError: true }); setServiceHistory(res?.success ? res.data || [] : []); }
    catch { setServiceHistory([]); }
    finally { setServicesLoading(false); }
  };
  const openDetail = (a: any, preferred: 'services' | 'info' | null = null) => {
    setEditTarget(a);
    const cust = isCustomerAccount(a);
    setModalTab(preferred || (cust ? 'services' : 'info'));
    setEditForm({ fullName: a.fullName || '', phone: a.phone || '', email: a.email || '', role: roleCodeOf(a.role) || 'ROLE_RECEPTIONIST', status: statusOf(a), password: '' });
    setServiceSearch(''); setServiceStatusFilter('ALL');
    if (cust) fetchServiceHistory(a.accountId); else setServiceHistory([]);
  };
  const closeEdit = () => { if (savingEdit || deactivating) return; setEditTarget(null); setEditForm(null); setServiceHistory([]); };
  const isSelf = (a: any) => !!a && !!user?.username && a.username?.toLowerCase() === user.username.toLowerCase();

  const saveEdit = async () => {
    if (!editTarget || !editForm) return;
    if (!editForm.fullName.trim()) { addToast('Vui lòng nhập họ tên!', 'warning'); return; }
    setSavingEdit(true);
    try {
      const res = await apiCall(`/api/admin/accounts/${editTarget.accountId}`, { method: 'PUT', body: { fullName: editForm.fullName.trim(), phone: editForm.phone.trim() || null, email: editForm.email.trim() || null, role: editForm.role, status: editForm.status, password: editForm.password || null } });
      if (res?.success) { addToast(`Đã cập nhật tài khoản ${editTarget.username}!`, 'success'); setEditTarget(null); setEditForm(null); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi cập nhật tài khoản', 'error'); }
    finally { setSavingEdit(false); }
  };
  const deactivate = async () => {
    if (!editTarget) return;
    if (!(await confirmAction(`Vô hiệu hóa tài khoản "${editTarget.username}"? Tài khoản sẽ không còn hoạt động nhưng dữ liệu lịch sử được giữ lại.`))) return;
    setDeactivating(true);
    try {
      const res = await apiCall(`/api/admin/accounts/${editTarget.accountId}`, { method: 'DELETE' });
      if (res?.success) { addToast(`Đã vô hiệu hóa tài khoản ${editTarget.username}.`, 'success'); setEditTarget(null); setEditForm(null); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi vô hiệu hóa tài khoản', 'error'); }
    finally { setDeactivating(false); }
  };
  const createAccount = async () => {
    if (!form.username.trim() || !form.password || !form.fullName.trim()) { addToast('Vui lòng điền đầy đủ username, password và họ tên!', 'warning'); return; }
    setSubmitting(true);
    try {
      const res = await apiCall('/api/admin/accounts', { method: 'POST', body: { username: form.username.trim(), password: form.password, fullName: form.fullName.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null, role: form.role } });
      if (res?.success) { addToast(`Tạo tài khoản ${form.username} thành công!`, 'success'); setModalOpen(false); setForm(EMPTY_FORM); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi tạo tài khoản', 'error'); }
    finally { setSubmitting(false); }
  };

  const filtered = accounts.filter((a) => {
    const q = search.toLowerCase();
    return (roleFilter === 'ALL' || roleCodeOf(a.role) === roleFilter) && (!q || (a.username && a.username.toLowerCase().includes(q)) || (a.fullName && a.fullName.toLowerCase().includes(q)) || (a.phone && a.phone.includes(q)));
  });
  const isCust = isCustomerAccount(editTarget);
  const filteredServices = serviceHistory.filter((s) => {
    const q = serviceSearch.toLowerCase().trim();
    const okQ = !q || (s.serviceName && s.serviceName.toLowerCase().includes(q)) || (s.categoryName && s.categoryName.toLowerCase().includes(q)) || (s.roomNumber && String(s.roomNumber).toLowerCase().includes(q)) || (s.bookingCode && s.bookingCode.toLowerCase().includes(q));
    return okQ && (serviceStatusFilter === 'ALL' || s.status?.toUpperCase() === serviceStatusFilter.toUpperCase());
  });
  const totalSpent = serviceHistory.filter((s) => !s.status?.toUpperCase().includes('CANCEL')).reduce((sum, s) => sum + (Number(s.totalPrice) || 0), 0);
  const totalCompleted = serviceHistory.filter((s) => s.status?.toUpperCase() === 'COMPLETED').length;
  const pager = usePaged(filtered, 5);
  const svcPager = usePaged(filteredServices, 5);
  const st = editTarget ? STATUS_META[statusOf(editTarget)] || { label: statusOf(editTarget), tone: 'muted' as Tone, icon: 'ellipse' } : null;
  const showServices = isCust && modalTab === 'services';

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Tài Khoản Người Dùng" subtitle="Quản lý tài khoản và vai trò truy cập hệ thống.">
        <TitleAction icon="person-add" title="Thêm Tài Khoản Mới" onPress={() => setModalOpen(true)} style={{ flexBasis: '100%' }} />
      </PageTitle>
      <WCard>
        <CardBody style={{ gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
          <SearchField label="Tìm tài khoản" placeholder="Tìm theo username, tên, SĐT..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc vai trò" icon="funnel-outline" value={roleFilter} onChange={setRoleFilter} options={ROLE_FILTER} />
        </CardBody>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="person-outline">Không tìm thấy tài khoản nào.</EmptyState> : (
          <>
            {pager.rows.map((a, i) => {
              const sm = STATUS_META[statusOf(a)] || { label: statusOf(a), tone: 'muted' as Tone, icon: 'ellipse' };
              return (
                <TouchableOpacity key={a.accountId || a.id || a.username} activeOpacity={0.7} onPress={() => openDetail(a)}>
                  <TableCard last={i === pager.rows.length - 1}>
                    <View style={s.between}>
                      <View style={{ flex: 1 }}>
                        <AppText style={s.name}>{a.username}</AppText>
                        <AppText style={s.line}>{a.fullName || '---'}</AppText>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Badge tone={sm.tone}>{sm.label}</Badge>
                        {isCustomerAccount(a) && <Badge tone="info">Khách hàng</Badge>}
                      </View>
                    </View>
                    <View style={{ marginTop: 8 }}><Badge tone="primary">{roleLabel(a.role, '—')}</Badge></View>
                    <AppText style={s.hint}>SĐT: {a.phone || '---'}</AppText>
                    <AppText style={s.hint}>Email: {a.email || '---'}</AppText>
                    <View style={s.actions}>
                      {isCustomerAccount(a) && <WButton size="sm" variant="outline" fullWidth={false} icon="time-outline" title="Dịch vụ" onPress={() => openDetail(a, 'services')} />}
                      <WButton size="sm" variant="outline" fullWidth={false} icon="create-outline" title="Sửa" onPress={() => openDetail(a, 'info')} />
                    </View>
                  </TableCard>
                </TouchableOpacity>
              );
            })}
            <Pager {...pager} />
          </>
        )}
      </WCard>

      {/* detail / edit */}
      <WModal isOpen={!!editTarget} onClose={closeEdit} icon={isCust ? 'person-outline' : 'settings-outline'}
        title={isCust ? `Khách hàng: ${editTarget?.fullName || editTarget?.username || ''}` : `Tài khoản ${editTarget?.username || ''}`}
        subtitle={showServices ? `Xem chi tiết lịch sử dịch vụ khách hàng đã sử dụng (${editTarget?.username})` : 'Xem, chỉnh sửa hoặc vô hiệu hóa tài khoản'}
        headerExtra={editTarget && st ? <>{isCust && <Badge tone="info">Khách hàng</Badge>}<Badge tone={st.tone}>{st.label}</Badge></> : undefined}
        footer={showServices ? (
          <View style={s.footerRow}>
            <WButton size="sm" variant="outline" icon="create-outline" title="Sửa thông tin tài khoản" onPress={() => setModalTab('info')} fullWidth={false} style={{ flexGrow: 1 }} />
            <WButton size="sm" title="Đóng" onPress={closeEdit} fullWidth={false} style={{ flexGrow: 1 }} />
          </View>
        ) : (
          <View style={s.footerRow}>
            {isCust && <WButton size="sm" variant="outline" icon="time-outline" title="Xem lịch sử dịch vụ" onPress={() => setModalTab('services')} fullWidth={false} style={{ flexBasis: '100%' }} />}
            <WButton size="sm" variant="dangerOutline" icon="person-remove-outline" title={deactivating ? 'Đang xử lý...' : 'Vô hiệu hóa'} disabled={deactivating || savingEdit || isSelf(editTarget) || (editTarget && statusOf(editTarget) === 'INACTIVE')} onPress={deactivate} fullWidth={false} style={{ flexGrow: 1 }} />
            <WButton size="sm" variant="outline" title="Hủy" onPress={closeEdit} fullWidth={false} style={{ flexGrow: 1 }} />
            <WButton size="sm" title={savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'} disabled={savingEdit || deactivating} onPress={saveEdit} fullWidth={false} style={{ flexGrow: 1 }} />
          </View>
        )}>
        {editTarget && (
          <View>
            {isCust && (
              <View style={s.tabs}>
                <WButton size="sm" variant={modalTab === 'services' ? 'primary' : 'outline'} icon="time-outline" title={`Lịch Sử Dịch Vụ${serviceHistory.length > 0 ? ` (${serviceHistory.length})` : ''}`} onPress={() => setModalTab('services')} fullWidth={false} style={{ flex: 1 }} />
                <WButton size="sm" variant={modalTab === 'info' ? 'primary' : 'outline'} icon="settings-outline" title="Thông Tin" onPress={() => setModalTab('info')} fullWidth={false} style={{ flex: 1 }} />
              </View>
            )}
            {showServices ? (
              <View>
                <View style={s.stats}>
                  <View style={s.stat}><AppText style={s.statLabel}>TỔNG DỊCH VỤ ĐÃ DÙNG</AppText><AppText style={s.statVal}>{serviceHistory.length} <AppText style={s.statUnit}>lượt</AppText></AppText></View>
                  <View style={s.stat}><AppText style={s.statLabel}>TỔNG CHI PHÍ DỊCH VỤ</AppText><AppText style={[s.statVal, { color: '#0284c7' }]}>{formatVND(totalSpent)}</AppText></View>
                  <View style={s.stat}><AppText style={s.statLabel}>ĐÃ HOÀN TẤT</AppText><AppText style={[s.statVal, { color: '#16a34a' }]}>{totalCompleted} <AppText style={s.statUnit}>dịch vụ</AppText></AppText></View>
                </View>
                <View style={{ gap: 10, marginBottom: 12 }}>
                  <SearchField label="Tìm dịch vụ" placeholder="Tìm theo tên dịch vụ, số phòng, mã đơn..." value={serviceSearch} onChangeText={setServiceSearch} />
                  <SelectField ariaLabel="Lọc trạng thái dịch vụ" icon="funnel-outline" value={serviceStatusFilter} onChange={setServiceStatusFilter} options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'COMPLETED', label: 'Hoàn tất' }, { value: 'DELIVERING', label: 'Đang phục vụ' }, { value: 'PENDING', label: 'Chờ xử lý' }, { value: 'CANCELED', label: 'Đã hủy' }]} />
                </View>
                {servicesLoading ? <View style={{ alignItems: 'center', padding: 40 }}><ActivityIndicator color={COLORS.primary} /><AppText style={{ marginTop: 10, color: COLORS.textMuted, fontSize: 13 }}>Đang tải lịch sử dịch vụ...</AppText></View>
                  : filteredServices.length === 0 ? <EmptyState icon="bag-outline">{serviceHistory.length === 0 ? 'Khách hàng này chưa từng sử dụng dịch vụ nào.' : 'Không có dịch vụ nào khớp với bộ lọc.'}</EmptyState> : (
                    <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm }}>
                      {svcPager.rows.map((sv, idx) => {
                        const sm = SERVICE_STATUS[sv.status?.toUpperCase()] || { label: sv.status, tone: 'muted' as Tone, icon: 'ellipse' };
                        const free = sv.isLoyaltyBenefit || Number(sv.totalPrice) === 0;
                        return (
                          <TableCard key={sv.id ? `${sv.id}-${idx}` : idx} last={idx === svcPager.rows.length - 1}>
                            <View style={s.between}><AppText style={{ fontFamily: FONTS.family.bodySemiBold, flex: 1 }}>{sv.serviceName}</AppText><Badge tone={sm.tone}>{sm.label}</Badge></View>
                            <View style={[s.actions, { marginTop: 4 }]}>{!!sv.categoryName && <Badge tone="muted">{sv.categoryName}</Badge>}{!!sv.isLoyaltyBenefit && <Badge tone="success">Hội viên</Badge>}</View>
                            <AppText style={s.line}>Phòng {sv.roomNumber || '---'}{sv.bookingCode ? ` · #${sv.bookingCode}` : ''}</AppText>
                            <AppText style={s.hint}>{sv.usedAt ? formatDateTime(sv.usedAt) : '---'}{sv.recordedBy ? ` · Ghi nhận: ${sv.recordedBy}` : ''}</AppText>
                            <View style={[s.between, { marginTop: 6 }]}>
                              <AppText style={s.hint}>{sv.quantity} {sv.unit || ''} × {sv.unitPrice != null ? formatVND(sv.unitPrice) : '---'}</AppText>
                              {free ? <Badge tone="success">Miễn phí</Badge> : <AppText style={{ fontFamily: FONTS.family.bodyBold }}>{formatVND(sv.totalPrice)}</AppText>}
                            </View>
                          </TableCard>
                        );
                      })}
                      <Pager {...svcPager} />
                    </View>
                  )}
              </View>
            ) : (
              editForm && (
                <View>
                  <WInput label="Tên đăng nhập (Username)" value={editTarget.username} editable={false} style={{ backgroundColor: COLORS.backgroundAlt }} />
                  <WInput label="Họ và tên đầy đủ *" value={editForm.fullName} onChangeText={(t) => setEditForm({ ...editForm, fullName: t })} />
                  <View style={{ marginBottom: 16 }}><WLabel>Vai trò (Role)</WLabel><SelectField ariaLabel="Vai trò" icon="shield-checkmark-outline" value={editForm.role} onChange={(v) => setEditForm({ ...editForm, role: v })} options={ROLE_FORM} /></View>
                  <View style={{ marginBottom: 16 }}><WLabel>Trạng thái</WLabel><SelectField ariaLabel="Trạng thái" icon="toggle-outline" value={editForm.status} onChange={(v) => setEditForm({ ...editForm, status: v })} options={STATUS_OPTIONS} /></View>
                  {isSelf(editTarget) && <AppText style={[s.hint, { marginTop: -6, marginBottom: 12 }]}>Đây là tài khoản của bạn — không thể đổi vai trò hoặc khóa chính mình.</AppText>}
                  <WInput label="Số điện thoại" keyboardType="phone-pad" value={editForm.phone} onChangeText={(t) => setEditForm({ ...editForm, phone: t })} />
                  <WInput label="Email" keyboardType="email-address" autoCapitalize="none" value={editForm.email} onChangeText={(t) => setEditForm({ ...editForm, email: t })} />
                  <WInput label="Mật khẩu mới (tùy chọn)" secureTextEntry autoComplete="new-password" placeholder="Để trống = giữ nguyên mật khẩu hiện tại" value={editForm.password} onChangeText={(t) => setEditForm({ ...editForm, password: t })} />
                </View>
              )
            )}
          </View>
        )}
      </WModal>

      {/* create */}
      <WModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Thêm Mới Tài Khoản Người Dùng"
        footer={<View style={s.footerRow}><WButton size="sm" variant="outline" title="Hủy" onPress={() => setModalOpen(false)} fullWidth={false} style={{ flexGrow: 1 }} /><WButton size="sm" title={submitting ? 'Đang tạo...' : 'Tạo tài khoản'} disabled={submitting} onPress={createAccount} fullWidth={false} style={{ flexGrow: 1 }} /></View>}>
        <WInput label="Tên đăng nhập (Username) *" autoCapitalize="none" value={form.username} onChangeText={(t) => setForm({ ...form, username: t })} />
        <WInput label="Mật khẩu *" secureTextEntry value={form.password} onChangeText={(t) => setForm({ ...form, password: t })} />
        <WInput label="Họ và tên đầy đủ *" value={form.fullName} onChangeText={(t) => setForm({ ...form, fullName: t })} />
        <View style={{ marginBottom: 16 }}><WLabel required>Vai trò phân quyền (Role)</WLabel><SelectField ariaLabel="Vai trò phân quyền" icon="shield-checkmark-outline" value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={ROLE_FORM} /></View>
        <WInput label="Số điện thoại" keyboardType="phone-pad" value={form.phone} onChangeText={(t) => setForm({ ...form, phone: t })} />
        <WInput label="Email" keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={(t) => setForm({ ...form, email: t })} />
      </WModal>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  name: { fontFamily: FONTS.family.bodyBold, fontSize: 15, color: COLORS.text },
  line: { marginTop: 4, fontSize: FONTS.sizes.sm, color: COLORS.text },
  hint: { marginTop: 3, fontSize: 12, color: COLORS.textMuted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  footerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%' },
  tabs: { flexDirection: 'row', gap: 8, paddingBottom: 12, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  stat: { width: '47%', flexGrow: 1, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm },
  statLabel: { fontSize: 11, color: COLORS.textMuted },
  statVal: { fontSize: 18, fontFamily: FONTS.family.bodyBold, color: COLORS.text },
  statUnit: { fontSize: 12, fontFamily: FONTS.family.body },
});
