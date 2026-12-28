// Port of web pages/portal/AdminOverview.jsx: ADMIN sees system management only (accounts, roles, audit log).
import React, { useCallback, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { WCard } from '../../components/ui/WebUI';
import { EmptyState, LoadingCard, OvLink, PageTitle, PortalPage, RowCard, RowList, TitleAction, ToolbarTitle } from '../../components/ui/PortalUI';
import { Kpi, KpiStrip, settledList } from '../../components/ui/OverviewParts';
import { apiCall, formatDateTime } from '../../services/portalApi';
import { normalizeRole } from '../../utils/roles';

const logTime = (log: any) => log.loggedAt || log.timestamp || log.createdAt;
const timeValue = (log: any) => new Date(logTime(log) || 0).getTime();

export default function AdminSystemOverviewScreen() {
  const nav = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [dateLabel] = useState(() => { const t = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); return t.charAt(0).toUpperCase() + t.slice(1); });

  const load = useCallback(async () => {
    setLoading(true);
    const get = (url: string) => apiCall(url, { silentError: true });
    const [a, l] = await Promise.allSettled([get('/api/admin/accounts'), get('/api/admin/audit-logs')]);
    setAccounts(settledList(a));
    setLogs(settledList(l));
    setLoading(false);
  }, []);
  // tab screens stay mounted: reload on every visit, like the web page does
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const isActive = (a: any) => String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE';
  const staff = accounts.filter((a) => normalizeRole(a.role) !== 'CUSTOMER');
  const locked = accounts.filter((a) => !isActive(a));
  const admins = accounts.filter((a) => normalizeRole(a.role) === 'ADMIN' && isActive(a));
  const recentLogs = [...logs].sort((a, b) => timeValue(b) - timeValue(a));
  const last24h = recentLogs.filter((l) => timeValue(l) >= Date.now() - 24 * 3600 * 1000);
  const logins24h = last24h.filter((l) => String(l.action || l.actionType || '').toUpperCase() === 'LOGIN');
  const toAccounts = () => nav.navigate('AdminAccounts');
  const toHistory = () => nav.navigate('AdminHistory');

  return (
    <PortalPage onRefresh={load}>
      <PageTitle title="Tổng quan hệ thống" subtitle={`${dateLabel} · tài khoản, phân quyền và nhật ký hoạt động`}>
        <TitleAction icon="people-outline" title="Quản lý tài khoản" onPress={toAccounts} style={{ flexBasis: '100%' }} />
        <TitleAction variant="outline" icon="time-outline" title="Lịch sử hoạt động" onPress={toHistory} style={{ flexBasis: '100%' }} />
        <TitleAction variant="outline" icon="refresh" title="Làm mới" onPress={load} disabled={loading} style={{ flexBasis: '100%' }} />
      </PageTitle>

      {loading ? <LoadingCard /> : (
        <>
          <KpiStrip>
            <Kpi label="Tổng tài khoản" value={accounts.length} sub={`${staff.length} nhân sự · ${accounts.length - staff.length} khách hàng`} icon="bi-people" onPress={toAccounts} />
            <Kpi label="Tài khoản bị khóa" value={locked.length} sub={locked.length ? 'cần rà soát quyền truy cập' : 'không có tài khoản bị khóa'} icon="bi-lock" tone={locked.length ? 'warning' : 'success'} onPress={toAccounts} />
            <Kpi label="Quản trị viên hoạt động" value={admins.length} sub={admins.length <= 1 ? 'chỉ còn 1 quản trị viên' : 'tài khoản ADMIN đang hoạt động'} icon="bi-shield-check" tone={admins.length <= 1 ? 'warning' : 'success'} onPress={toAccounts} />
            <Kpi label="Thao tác 24 giờ qua" value={last24h.length} sub={`${logins24h.length} lượt đăng nhập`} icon="bi-activity" tone="info" onPress={toHistory} />
          </KpiStrip>

          <WCard>
            <ToolbarTitle icon="time-outline" title="Hoạt động gần đây" right={<OvLink onPress={toHistory}>Xem toàn bộ</OvLink>} />
            {recentLogs.length === 0 ? <EmptyState icon="journal-outline">Chưa có nhật ký hoạt động.</EmptyState> : (
              <RowList>
                {recentLogs.slice(0, 8).map((log, i) => (
                  <RowCard key={log.logId || i}
                    header={logTime(log) ? formatDateTime(logTime(log)) : '—'}
                    lines={[
                      { label: 'Người thực hiện', value: log.account?.fullName || log.performerName || log.account?.username || log.username || 'Hệ thống' },
                      { label: 'Phân hệ', value: log.moduleName || log.targetTable || '—' },
                      { label: 'Hành động', value: log.action || log.actionType || '—' },
                      { label: 'Chi tiết', value: String(log.newValue || log.oldValue || '—') },
                    ]} />
                ))}
              </RowList>
            )}
          </WCard>
        </>
      )}
    </PortalPage>
  );
}
