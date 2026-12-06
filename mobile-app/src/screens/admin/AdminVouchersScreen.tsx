// Port of web AdminVouchersPage.jsx (mobile view).
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { SearchField, WButton, WCard, WInput, WLabel } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import DateField from '../../components/ui/DateField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDate, formatVND, todayISOString } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const isoPlusDays = (n: number) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const INITIAL_FORM = { code: '', voucherName: '', discountType: 'PERCENT', discountValue: '10', maxDiscountAmount: '200000', minOrderAmount: '500000', startDate: todayISOString(), endDate: isoPlusDays(30), usageLimit: '100' };
const TYPE_OPTIONS = [{ value: 'PERCENT', label: 'Phần trăm (%)' }, { value: 'FIXED', label: 'Số tiền cố định (VNĐ)' }];
const isPct = (t: string) => t === 'PERCENT' || t === 'PERCENTAGE';
const isActive = (v: any) => v.isActive === true;

function VoucherFields({ form, setForm, placeholders, minUsage }: { form: any; setForm: (f: any) => void; placeholders?: boolean; minUsage?: number }) {
  const pct = isPct(form.discountType);
  return (
    <View>
      <WInput label="Mã Code *" autoCapitalize="characters" placeholder={placeholders ? 'VD: SALE20' : undefined} value={form.code} onChangeText={(t) => setForm({ ...form, code: t.toUpperCase() })} />
      <WInput label="Tên chương trình ưu đãi *" placeholder={placeholders ? 'VD: Chào Mừng Khách Mới...' : undefined} value={form.voucherName} onChangeText={(t) => setForm({ ...form, voucherName: t })} />
      <View style={{ marginBottom: 16 }}><WLabel required>Kiểu giảm giá</WLabel><SelectField ariaLabel="Kiểu giảm giá" icon="pricetag-outline" value={form.discountType} onChange={(v) => setForm({ ...form, discountType: v })} options={TYPE_OPTIONS} /></View>
      <WInput label={`Giá trị giảm * ${pct ? '(1 – 100%)' : '(VNĐ)'}`} keyboardType="numeric" value={String(form.discountValue)} onChangeText={(t) => setForm({ ...form, discountValue: t })} />
      {pct && <WInput label="Giảm tối đa (VNĐ) (tùy chọn)" keyboardType="numeric" placeholder="Để trống = không giới hạn mức giảm tối đa" value={String(form.maxDiscountAmount)} onChangeText={(t) => setForm({ ...form, maxDiscountAmount: t })} />}
      <View style={s.pair}>
        <View style={s.half}><WInput label="Đơn tối thiểu (VNĐ)" keyboardType="numeric" value={String(form.minOrderAmount)} onChangeText={(t) => setForm({ ...form, minOrderAmount: t })} /></View>
        <View style={s.half}><WInput label="Giới hạn số lượt dùng" keyboardType="numeric" placeholder="Để trống = không giới hạn" value={String(form.usageLimit)} onChangeText={(t) => setForm({ ...form, usageLimit: t })} /></View>
      </View>
      <View style={s.pair}>
        <View style={s.half}><WLabel>Ngày bắt đầu</WLabel><DateField ariaLabel="Ngày bắt đầu" placeholder="Chọn ngày bắt đầu" value={form.startDate} onChange={(v) => setForm({ ...form, startDate: v })} /></View>
        <View style={s.half}><WLabel>Ngày kết thúc</WLabel><DateField ariaLabel="Ngày kết thúc" placeholder="Chọn ngày kết thúc" value={form.endDate} min={form.startDate} onChange={(v) => setForm({ ...form, endDate: v })} /></View>
      </View>
    </View>
  );
}

export default function AdminVouchersScreen() {
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailId, setDetailId] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<any>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const load = async () => {
    setLoading(true);
    try { const res = await apiCall('/api/admin/vouchers', { silentError: true }); if (res?.success) setVouchers(res.data || []); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const openDetail = (v: any) => {
    setDetailId(v.voucherId);
    setEditForm({ code: v.code || '', voucherName: v.voucherName || '', discountType: v.discountType === 'PERCENTAGE' ? 'PERCENT' : v.discountType || 'PERCENT', discountValue: String(v.discountValue ?? ''), maxDiscountAmount: String(v.maxDiscountAmount ?? ''), minOrderAmount: String(v.minOrderAmount ?? 0), startDate: v.startDate || '', endDate: v.endDate || '', usageLimit: String(v.usageLimit ?? '') });
  };
  const closeDetail = () => { setDetailId(null); setEditForm(null); };

  const toggle = async (id: any) => {
    try { const res = await apiCall(`/api/admin/vouchers/${id}/toggle`, { method: 'PATCH' }); if (res?.success) { addToast('Đã đổi trạng thái kích hoạt của voucher!', 'success'); load(); } }
    catch (e: any) { addToast(e.message || 'Lỗi bật/tắt voucher', 'error'); }
  };

  const validate = (f: any) => {
    if (!f.code.trim() || !f.voucherName.trim()) { addToast('Vui lòng điền đầy đủ mã voucher và tên chương trình!', 'warning'); return false; }
    if (!f.discountValue || parseFloat(f.discountValue) <= 0) { addToast('Giá trị giảm phải lớn hơn 0!', 'warning'); return false; }
    if (isPct(f.discountType) && parseFloat(f.discountValue) > 100) { addToast('Phần trăm giảm không thể vượt quá 100%!', 'warning'); return false; }
    return true;
  };

  const create = async () => {
    if (!validate(form)) return;
    setSubmitting(true);
    const payload = { code: form.code.trim().toUpperCase(), voucherName: form.voucherName.trim(), discountType: form.discountType, discountValue: parseFloat(form.discountValue), maxDiscountAmount: form.maxDiscountAmount ? parseFloat(form.maxDiscountAmount) : null, minOrderAmount: parseFloat(form.minOrderAmount) || 0, startDate: form.startDate || null, endDate: form.endDate || null, usageLimit: parseInt(form.usageLimit, 10) || null };
    try {
      const res = await apiCall('/api/admin/vouchers', { method: 'POST', body: payload });
      if (res?.success) { addToast(`Tạo mã ưu đãi ${payload.code} thành công!`, 'success'); setModalOpen(false); setForm(INITIAL_FORM); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi tạo voucher. Kiểm tra lại mã code có bị trùng không!', 'error'); }
    finally { setSubmitting(false); }
  };

  const saveEdit = async () => {
    if (!editForm) return;
    if (!validate(editForm)) return;
    if (editForm.startDate && editForm.endDate && editForm.endDate < editForm.startDate) { addToast('Ngày kết thúc phải sau ngày bắt đầu!', 'warning'); return; }
    const pct = isPct(editForm.discountType);
    setSavingEdit(true);
    try {
      const res = await apiCall(`/api/admin/vouchers/${detailId}`, { method: 'PUT', body: { code: editForm.code.trim().toUpperCase(), voucherName: editForm.voucherName.trim(), discountType: editForm.discountType, discountValue: parseFloat(editForm.discountValue), maxDiscountAmount: pct && editForm.maxDiscountAmount ? parseFloat(editForm.maxDiscountAmount) : null, minOrderAmount: parseFloat(editForm.minOrderAmount) || 0, startDate: editForm.startDate || null, endDate: editForm.endDate || null, usageLimit: parseInt(editForm.usageLimit, 10) || null } });
      if (res?.success) { addToast('Đã cập nhật voucher!', 'success'); closeDetail(); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi cập nhật voucher', 'error'); }
    finally { setSavingEdit(false); }
  };

  const isExpired = (v: any) => !!v.endDate && String(v.endDate).slice(0, 10) < new Date().toISOString().slice(0, 10);
  const filtered = vouchers.filter((v) => {
    const q = search.trim().toLowerCase();
    if (q && !`${v.code || ''} ${v.voucherName || ''}`.toLowerCase().includes(q)) return false;
    if (statusFilter === 'ACTIVE' && !(isActive(v) && !isExpired(v))) return false;
    if (statusFilter === 'INACTIVE' && isActive(v)) return false;
    if (statusFilter === 'EXPIRED' && !isExpired(v)) return false;
    if (typeFilter === 'PERCENT' && !isPct(v.discountType)) return false;
    if (typeFilter === 'FIXED' && isPct(v.discountType)) return false;
    return true;
  });
  const STATUS_FILTER_OPTIONS = [{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'ACTIVE', label: 'Đang áp dụng' }, { value: 'INACTIVE', label: 'Đã tắt' }, { value: 'EXPIRED', label: 'Đã hết hạn' }];
  const TYPE_FILTER_OPTIONS = [{ value: 'ALL', label: 'Tất cả loại giảm' }, { value: 'PERCENT', label: 'Giảm theo %' }, { value: 'FIXED', label: 'Giảm số tiền cố định' }];
  const pager = usePaged(filtered, 5);
  const detail = vouchers.find((v) => v.voucherId === detailId);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Quản Lý Mã Khuyến Mãi (Vouchers)" subtitle="Tạo chiến dịch ưu đãi, cấu hình mức giảm giá và quản lý bật/tắt kích hoạt voucher">
        <TitleAction icon="add" title="Tạo Voucher Mới" onPress={() => setModalOpen(true)} style={{ flexBasis: '100%' }} />
      </PageTitle>
      <WCard>
        <TableCardHeader onRefresh={load} loading={loading}>
          <SearchField label="Tìm voucher" placeholder="Tìm theo mã hoặc tên chương trình..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc trạng thái" icon="funnel-outline" value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} />
          <SelectField ariaLabel="Lọc loại giảm" icon="pricetag-outline" value={typeFilter} onChange={setTypeFilter} options={TYPE_FILTER_OPTIONS} />
        </TableCardHeader>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="ticket-outline">{vouchers.length === 0 ? 'Chưa có mã voucher nào. Nhấn "Tạo Voucher Mới" để bắt đầu.' : 'Không có voucher nào phù hợp với bộ lọc.'}</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((v, i) => {
                const active = isActive(v); const pct = isPct(v.discountType);
                return (
                  <RowCard key={v.voucherId ?? i} dim={!active} onPress={() => openDetail(v)}
                    header={<View style={s.code}><AppText style={s.codeText}>{v.code}</AppText></View>}
                    lines={[
                      { label: 'Tên chương trình', value: <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, textAlign: 'right' }}>{v.voucherName}</AppText> },
                      { label: 'Loại giảm', value: <Badge tone={pct ? 'info' : 'muted'}>{pct ? 'Phần trăm' : 'Số tiền cố định'}</Badge> },
                      { label: 'Mức giảm', value: <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.secondaryDark || '#a86b00', textAlign: 'right' }}>{pct ? `${v.discountValue}%` : formatVND(v.discountValue)}</AppText> },
                      { label: 'Giảm tối đa', value: pct ? (v.maxDiscountAmount && Number(v.maxDiscountAmount) > 0 ? formatVND(v.maxDiscountAmount) : 'Không giới hạn') : `Cố định (${formatVND(v.discountValue)})` },
                      { label: 'Đơn tối thiểu', value: formatVND(v.minOrderAmount || 0) },
                      { label: 'Thời hạn áp dụng', value: `${v.startDate ? formatDate(v.startDate) : '—'} → ${v.endDate ? formatDate(v.endDate) : '—'}` },
                      { label: 'Lượt dùng', value: `${v.usedCount || 0} / ${v.usageLimit ?? '∞'}` },
                      { label: 'Kích hoạt', value: <View style={s.statusPill}><Ionicons name={active ? 'checkmark-circle' : 'pause-circle-outline'} size={12} color={active ? COLORS.success : COLORS.textMuted} /><AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodySemiBold, color: active ? COLORS.success : COLORS.textMuted }}>{active ? 'Đang bật' : 'Đã tắt'}</AppText></View> },
                    ]}
                    actions={<RowAction variant={active ? 'outline' : 'primary'} icon={active ? 'pause-circle-outline' : 'play-circle-outline'} title={active ? 'Tắt' : 'Bật'} onPress={() => toggle(v.voucherId)} />} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>

      {detail && editForm && (
        <WModal isOpen onClose={closeDetail} icon="ticket-outline" title={`Voucher ${detail.code}`} subtitle={`Đã dùng ${detail.usedCount || 0} / ${detail.usageLimit ?? '∞'} lượt · chỉnh sửa thông tin chương trình`}
          headerExtra={<Badge tone={isActive(detail) ? 'success' : 'muted'}>{isActive(detail) ? 'Đang bật' : 'Đã tắt'}</Badge>}
          footer={<>
            <FooterBtn><WButton size="sm" variant={isActive(detail) ? 'dangerOutline' : 'outline'} icon={isActive(detail) ? 'pause-circle-outline' : 'play-circle-outline'} title={isActive(detail) ? 'Tắt voucher' : 'Bật voucher'} onPress={() => toggle(detail.voucherId)} /></FooterBtn>
            <FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={closeDetail} /></FooterBtn>
            <FooterBtn><WButton size="sm" title={savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'} disabled={savingEdit} onPress={saveEdit} /></FooterBtn>
          </>}>
          <VoucherFields form={editForm} setForm={setEditForm} minUsage={Math.max(1, detail.usedCount || 0)} />
        </WModal>
      )}

      <WModal isOpen={modalOpen} onClose={() => { setModalOpen(false); setForm(INITIAL_FORM); }} icon="ticket-outline" title="Tạo Mới Mã Voucher Khuyến Mãi" subtitle="Cấu hình thông tin mã giảm giá cho chương trình ưu đãi"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => { setModalOpen(false); setForm(INITIAL_FORM); }} /></FooterBtn><FooterBtn><WButton size="sm" title={submitting ? 'Đang tạo...' : 'Tạo Voucher'} disabled={submitting} onPress={create} /></FooterBtn></>}>
        <VoucherFields form={form} setForm={setForm} placeholders />
      </WModal>
    </PortalPage>
  );
}

const Cell = ({ label, value, color }: { label: string; value: string; color?: string }) => (
  <View style={{ width: '47%', flexGrow: 1 }}><AppText style={{ fontSize: 12, color: COLORS.textMuted }}>{label}</AppText><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: color || COLORS.text }}>{value}</AppText></View>
);
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  code: { paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999, backgroundColor: COLORS.warningBackground },
  codeText: { fontSize: 13, fontFamily: FONTS.family.bodyBold, letterSpacing: 0.5, color: COLORS.warning },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { marginTop: 8, fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  range: { marginTop: 8, fontSize: 13, color: COLORS.textLight },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1, minWidth: 0 },
});
