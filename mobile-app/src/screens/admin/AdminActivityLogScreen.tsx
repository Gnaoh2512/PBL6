// Port of web AdminActivityLogPage.jsx (mobile view): audit logs.
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, usePaged } from '../../components/ui/PortalUI';
import { apiCall, formatDateTime } from '../../services/portalApi';
import { roleLabel } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const PREDEFINED_MODULES = ['ALL', 'XÁC THỰC', 'QUẢN TRỊ TÀI KHOẢN', 'PHÒNG & HẠNG PHÒNG', 'DỊCH VỤ', 'ƯU ĐÃI & VOUCHER', 'CA LÀM VIỆC', 'LỊCH LÀM VIỆC', 'THU NGÂN', 'ĐẶT PHÒNG', 'YÊU CẦU DỊCH VỤ', 'BẢO TRÌ', 'THIẾT BỊ', 'HỆ THỐNG'];
const ACTION_NAMES: Record<string, string> = {
  LOGIN: 'Đăng nhập', REGISTER: 'Đăng ký', CREATE: 'Tạo mới', UPDATE: 'Cập nhật', DELETE: 'Xóa', ACTIVATE: 'Kích hoạt', DEACTIVATE: 'Tạm ngưng',
  STATUS_CHANGE: 'Đổi trạng thái', ASSIGN: 'Phân công', WALKIN: 'Khách Walk-in', CHECK_IN: 'Nhận phòng (Check-in)', CHECK_OUT: 'Trả phòng (Check-out)',
  CANCEL: 'Hủy bỏ', CONFIRM_DEPOSIT: 'Duyệt cọc', OPEN_SHIFT: 'Mở ca', CLOSE_SHIFT: 'Đóng ca & Quyết toán', ORDER: 'Gọi dịch vụ', COMPLETE: 'Hoàn thành', REPORT: 'Báo hỏng', USE_VOUCHER: 'Dùng ưu đãi',
};
const actionName = (a?: string) => ACTION_NAMES[(a || '').toUpperCase()] || a || '—';
const actionTone = (action?: string): 'error' | 'success' | 'info' | 'primary' | 'warning' => {
  const a = (action || '').toUpperCase();
  if (['DELETE', 'XÓA', 'HỦY', 'CANCEL', 'DEACTIVATE'].some((k) => a.includes(k))) return 'error';
  if (['CREATE', 'TẠO', 'THÊM', 'COMPLETE', 'CHECK_OUT', 'CLOSE_SHIFT', 'CONFIRM'].some((k) => a.includes(k))) return 'success';
  if (['UPDATE', 'CẤU HÌNH', 'SỬA', 'STATUS_CHANGE'].some((k) => a.includes(k))) return 'info';
  if (['LOGIN', 'REGISTER', 'WALKIN', 'CHECK_IN', 'ASSIGN', 'OPEN_SHIFT'].some((k) => a.includes(k))) return 'primary';
  return 'warning';
};

export default function AdminActivityLogScreen() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await apiCall('/api/admin/audit-logs', { silentError: true });
      if (res?.success) setLogs(res.data || []);
      else throw new Error(res?.message || 'Không thể tải nhật ký hoạt động.');
    } catch (e: any) { setError(e.message || 'Không thể tải nhật ký hoạt động.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const modules = ['ALL', ...Array.from(new Set([...PREDEFINED_MODULES.filter((m) => m !== 'ALL'), ...logs.map((l) => l.moduleName).filter(Boolean)]))];
  const filtered = logs.filter((log) => {
    const okModule = moduleFilter === 'ALL' || log.moduleName === moduleFilter;
    const q = search.trim().toLowerCase();
    if (!q) return okModule;
    const hay = [log.account?.username || log.username, log.account?.fullName, log.actionType || log.action, log.newValue || log.oldValue, log.moduleName, log.targetTable].map((x) => String(x || '').toLowerCase());
    return okModule && hay.some((h) => h.includes(q));
  });
  const pager = usePaged(filtered, 5);

  return (
    <PortalPage onRefresh={load}>
      <PageTitle divider={false} title="Nhật Ký Hoạt Động Toàn Hệ Thống (Audit Logs)" subtitle="Truy vết chi tiết mọi thao tác của Quản trị viên, Nhân viên và Khách hàng trên tất cả các phân hệ."></PageTitle>
      {!!error && <View style={s.alert}><AppText style={{ color: '#842029', fontSize: 14 }}>{error}</AppText></View>}
      <WCard>
        <TableCardHeader onRefresh={load} loading={loading}>
          <SearchField label="Tìm nhật ký" placeholder="Tìm theo người thực hiện, hành động, phòng, mã đơn..." value={search} onChangeText={setSearch} />
          <SelectField ariaLabel="Lọc phân hệ" icon="funnel-outline" value={moduleFilter} onChange={setModuleFilter} options={modules.map((m) => ({ value: m, label: m === 'ALL' ? 'Tất cả phân hệ' : m }))} />
        </TableCardHeader>
        {loading ? <LoadingCard /> : filtered.length === 0 ? <EmptyState icon="newspaper-outline">Chưa có nhật ký hoạt động nào phù hợp với bộ lọc hiện tại.</EmptyState> : (
          <>
            <RowList>
              {pager.rows.map((log, i) => {
                const account = log.account;
                const username = account?.username || log.username;
                const fullName = account?.fullName || log.performerName;
                const roleCode = log.performerRole || account?.role?.roleCode || account?.role?.roleName || '';
                const roleDisplay = roleCode ? roleLabel(roleCode, String(roleCode).replace('ROLE_', '')) : '';
                const isSystem = !account && (!username || String(username).toLowerCase() === 'system' || String(username).toLowerCase() === 'hệ thống');
                const time = log.loggedAt || log.timestamp || log.createdAt;
                return (
                  <RowCard key={log.logId || i}
                    header={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name="time-outline" size={13} color={COLORS.textMuted} /><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{formatDateTime(time)}</AppText></View>}
                    lines={[
                      { label: 'Người thực hiện', value: isSystem ? <AppText style={[s.name, { textAlign: 'right' }]}>Hệ thống tự động</AppText> : (
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <AppText style={[s.name, { textAlign: 'right' }]}>{fullName && fullName !== username ? fullName : username || 'Nhân sự'}</AppText>
                          {!!username && <AppText style={s.user}>@{username}</AppText>}
                          {!!roleDisplay && <Badge tone="primary">{roleDisplay}</Badge>}
                        </View>) },
                      { label: 'Phân hệ', value: <Badge tone="info">{log.moduleName || 'HỆ THỐNG'}</Badge> },
                      { label: 'Hành động', value: <Badge tone={actionTone(log.actionType || log.action)}>{actionName(log.actionType || log.action)}</Badge> },
                      { label: 'Nội dung chi tiết thao tác', value: <AppText style={[s.detail, { textAlign: 'right' }]}>{log.newValue || log.oldValue || `Thao tác trên bảng ${log.targetTable || 'dữ liệu'}`}{log.targetTable ? <AppText style={s.target}>  [{log.targetTable}{log.targetId ? ` #${log.targetId}` : ''}]</AppText> : null}</AppText> },
                      { label: 'Địa chỉ IP', value: <AppText style={[s.ip, { marginTop: 0 }]}>{log.ipAddress || '127.0.0.1'}</AppText> },
                    ]} />
                );
              })}
            </RowList>
            <Pager {...pager} />
          </>
        )}
      </WCard>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  alert: { padding: 12, marginBottom: 16, backgroundColor: '#f8d7da', borderRadius: RADIUS.sm, borderWidth: 1, borderColor: '#f5c2c7' },
  name: { fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.text },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 3 },
  user: { fontSize: 12, color: COLORS.textMuted },
  detail: { marginTop: 8, fontSize: 14, lineHeight: 21, color: COLORS.text },
  target: { fontSize: 11, color: COLORS.textMuted },
  ip: { marginTop: 6, fontSize: 12, color: COLORS.textMuted, fontFamily: 'monospace' as any },
});
