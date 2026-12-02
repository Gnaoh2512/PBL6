// Port of web AdminServicesPage.jsx (mobile view).
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, PortalPage, Pager, TableCard, TitleAction, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatVND, getCategoryName, getCategoryTone } from '../../services/portalApi';
import { COLORS, FONTS } from '../../utils/constants';

const FALLBACK_CATEGORIES = [
  { categoryId: 1, categoryName: 'Ẩm thực & Đồ uống (F&B)' }, { categoryId: 2, categoryName: 'Dịch vụ phòng & Giặt ủi' }, { categoryId: 3, categoryName: 'Thư giãn & Spa' },
  { categoryId: 4, categoryName: 'Đưa đón & Phương tiện' }, { categoryId: 5, categoryName: 'Tiện ích & Khác' },
];
const isActiveSvc = (s: any) => (s?.isActive != null ? s.isActive === true : s?.active != null ? s.active === true : false);

export default function AdminServicesScreen() {
  const [services, setServices] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<any>(null);
  const [form, setForm] = useState<any>({ serviceName: '', unit: 'Lần', unitPrice: '50000', categoryId: '', categoryName: '', active: true });
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c] = await Promise.all([apiCall('/api/admin/services', { silentError: true }), apiCall('/api/admin/services/categories', { silentError: true })]);
      if (s?.success) setServices(s.data || []);
      setCategories(c?.success && Array.isArray(c.data) && c.data.length > 0 ? c.data : FALLBACK_CATEGORIES);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditId(null);
    const d = categories[0];
    setForm({ serviceName: '', unit: 'Lần', unitPrice: '50000', categoryId: d ? String(d.categoryId) : '1', categoryName: d ? d.categoryName : 'Ẩm thực & Đồ uống (F&B)', active: true });
    setModalOpen(true);
  };
  const openEdit = (svc: any) => {
    setEditId(svc.serviceId);
    const catId = svc.category?.categoryId || svc.categoryId || '';
    setForm({ serviceName: svc.serviceName || '', unit: svc.unit || 'Lần', unitPrice: String(svc.unitPrice || 0), categoryId: catId ? String(catId) : '', categoryName: getCategoryName(svc.category), active: isActiveSvc(svc) });
    setModalOpen(true);
  };

  const toggle = async (svc: any) => {
    const cur = isActiveSvc(svc);
    setTogglingId(svc.serviceId);
    try {
      const res = await apiCall(`/api/admin/services/${svc.serviceId}/toggle`, { method: 'PATCH' });
      if (res?.success) { addToast(`Đã ${cur ? 'tắt' : 'bật'} cho phép gọi dịch vụ "${svc.serviceName}"!`, 'success'); load(); }
      else {
        await apiCall(`/api/admin/services/${svc.serviceId}`, { method: 'PUT', body: { serviceName: svc.serviceName, unit: svc.unit || 'Lần', unitPrice: svc.unitPrice || 0, categoryId: svc.category?.categoryId || null, isActive: !cur } });
        addToast(`Đã ${cur ? 'tắt' : 'bật'} cho phép gọi dịch vụ "${svc.serviceName}"!`, 'success'); load();
      }
    } catch (e: any) { addToast(e.message || 'Lỗi khi cập nhật trạng thái dịch vụ', 'error'); }
    finally { setTogglingId(null); }
  };

  const save = async () => {
    if (!form.serviceName.trim() || parseFloat(form.unitPrice) < 0) { addToast('Vui lòng điền tên dịch vụ và đơn giá hợp lệ!', 'warning'); return; }
    setSubmitting(true);
    const catId = form.categoryId ? parseInt(form.categoryId, 10) : null;
    const found = categories.find((c) => c.categoryId === catId);
    const payload = { serviceName: form.serviceName.trim(), unit: form.unit.trim() || 'Lần', unitPrice: parseFloat(form.unitPrice) || 0, categoryId: catId, categoryName: found ? found.categoryName : form.categoryName || undefined, isActive: Boolean(form.active), active: Boolean(form.active) };
    try {
      const res = editId ? await apiCall(`/api/admin/services/${editId}`, { method: 'PUT', body: payload }) : await apiCall('/api/admin/services', { method: 'POST', body: payload });
      if (res?.success) { addToast(`${editId ? 'Cập nhật' : 'Thêm'} dịch vụ thành công!`, 'success'); setModalOpen(false); load(); }
    } catch (e: any) { addToast(e.message || 'Lỗi lưu dịch vụ', 'error'); }
    finally { setSubmitting(false); }
  };

  const filterCats = ['ALL', ...Array.from(new Set([...categories.map((c) => c.categoryName), ...services.map((s) => getCategoryName(s.category)).filter((c) => c && c !== 'Khác')]))];
  const filtered = services.filter((s) => {
    const q = search.trim().toLowerCase();
    return (categoryFilter === 'ALL' || getCategoryName(s.category) === categoryFilter) && (!q || (s.serviceName && s.serviceName.toLowerCase().includes(q)));
  });
  const pager = usePaged(filtered, 5);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Danh Mục Dịch Vụ" subtitle="Quản lý dịch vụ, đơn giá và trạng thái phục vụ.">
        <TitleAction icon="add" title="Thêm Dịch Vụ Mới" onPress={openCreate} style={{ flexBasis: '100%' }} />
      </PageTitle>
      <WCard>
        <CardBody style={{ gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }}>
          <SearchField label="Tìm dịch vụ" placeholder="Tìm theo tên dịch vụ..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc danh mục" icon="funnel-outline" value={categoryFilter} onChange={setCategoryFilter} options={filterCats.map((c) => ({ value: c, label: c === 'ALL' ? 'Tất cả danh mục' : c }))} />
        </CardBody>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="cafe-outline">Không tìm thấy dịch vụ nào.</EmptyState> : (
          <>
            {pager.rows.map((svc, i) => {
              const active = isActiveSvc(svc); const cat = getCategoryName(svc.category); const busy = togglingId === svc.serviceId;
              return (
                <TouchableOpacity key={svc.serviceId ?? i} activeOpacity={0.7} onPress={() => openEdit(svc)}>
                  <TableCard last={i === pager.rows.length - 1}>
                    <View style={s.between}><AppText style={{ fontFamily: FONTS.family.bodyBold, flex: 1 }}>{svc.serviceName}</AppText><Badge tone={active ? 'success' : 'muted'}>{active ? 'Sẵn sàng' : 'Tạm ngưng'}</Badge></View>
                    <View style={{ marginTop: 8 }}><Badge tone={getCategoryTone(cat)}>{cat}</Badge></View>
                    <AppText style={s.line}>Đơn vị tính: {svc.unit || 'Lần'}</AppText>
                    <AppText style={[s.line, { fontFamily: FONTS.family.bodyBold }]}>{formatVND(svc.unitPrice)}</AppText>
                    <View style={{ marginTop: 10 }}>
                      <WButton size="sm" fullWidth={false} variant={active ? 'outline' : 'primary'} icon={active ? 'pause-circle-outline' : 'play-circle-outline'} title={busy ? 'Đang xử lý...' : active ? 'Tắt gọi' : 'Cho phép'} disabled={busy} onPress={() => toggle(svc)} />
                    </View>
                  </TableCard>
                </TouchableOpacity>
              );
            })}
            <Pager {...pager} />
          </>
        )}
      </WCard>

      <WModal isOpen={modalOpen} onClose={() => setModalOpen(false)} icon={editId ? 'create-outline' : 'cafe-outline'} title={editId ? 'Chỉnh Sửa Dịch Vụ' : 'Thêm Dịch Vụ Mới'} subtitle={editId ? `Cập nhật thông tin ${form.serviceName}` : 'Khai báo dịch vụ mới trong hệ thống'}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setModalOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" title={submitting ? 'Đang lưu...' : editId ? 'Lưu thông tin' : 'Thêm dịch vụ'} disabled={submitting} onPress={save} /></FooterBtn></>}>
        <WInput label="Tên dịch vụ" required placeholder="ví dụ: Bữa sáng Buffet, Giặt ủi vest..." value={form.serviceName} onChangeText={(t) => setForm({ ...form, serviceName: t })} />
        <View style={{ marginBottom: 16 }}>
          <WLabel required>Danh mục dịch vụ</WLabel>
          <SelectField ariaLabel="Danh mục dịch vụ" icon="pricetag-outline" value={form.categoryId} onChange={(v) => { const c = categories.find((x) => String(x.categoryId) === String(v)); setForm({ ...form, categoryId: v, categoryName: c ? c.categoryName : '' }); }} options={categories.map((c) => ({ value: String(c.categoryId), label: c.categoryName }))} />
        </View>
        <WInput label="Đơn vị tính" placeholder="Suất, Chai, Kg, Vé, Lần..." value={form.unit} onChangeText={(t) => setForm({ ...form, unit: t })} />
        <WInput label="Đơn giá (VNĐ)" required keyboardType="numeric" value={String(form.unitPrice)} onChangeText={(t) => setForm({ ...form, unitPrice: t })} />
      </WModal>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  line: { marginTop: 6, fontSize: 13, color: COLORS.text },
});
