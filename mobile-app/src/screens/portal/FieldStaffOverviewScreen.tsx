// Port of web pages/portal/FieldStaffOverview.jsx: housekeeping / maintenance / service staff see only their action tables.
import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { AlertBox, Embedded, PageTitle, PortalPage, TitleAction } from '../../components/ui/PortalUI';
import { hhmm, localISODate, settledData } from '../../components/ui/OverviewParts';
import { useAuthStore } from '../../store/useAuthStore';
import { apiCall } from '../../services/portalApi';
import { hasRole } from '../../utils/roles';
import StaffRoomsScreen from '../staff/StaffRoomsScreen';
import StaffMaintenanceScreen from '../staff/StaffMaintenanceScreen';
import StaffRequestsScreen from '../staff/StaffRequestsScreen';
import AdminEquipmentScreen from '../admin/AdminEquipmentScreen';

const pickRole = (role?: string) => ['HOUSEKEEPING', 'MAINTENANCE', 'SERVICE_STAFF'].find((r) => hasRole(role, [r])) || 'SERVICE_STAFF';
const shiftLabel = (s: any) => {
  const raw = String(s.shiftName || s.shift?.shiftName || '').toUpperCase();
  if (raw.includes('MORNING') || raw.includes('SÁNG')) return 'Ca sáng';
  if (raw.includes('AFTERNOON') || raw.includes('CHIỀU')) return 'Ca chiều';
  if (raw.includes('NIGHT') || raw.includes('ĐÊM')) return 'Ca đêm';
  return s.shiftName || s.shift?.shiftName || 'Ca làm việc';
};

export default function FieldStaffOverviewScreen() {
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  const role = pickRole(user?.role);
  const [shifts, setShifts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [today] = useState(() => localISODate());
  const [dateLabel] = useState(() => { const t = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); return t.charAt(0).toUpperCase() + t.slice(1); });

  useEffect(() => {
    let active = true;
    apiCall(`/api/staff/schedules/me?from=${today}&to=${today}`, { silentError: true })
      .then((res) => {
        if (!active) return;
        const sched = settledData({ status: 'fulfilled', value: res }, []);
        setShifts((Array.isArray(sched) ? sched : []).filter((s: any) => !['OFF', 'ABSENT'].includes(String(s.status || '').toUpperCase())));
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [today]);

  const firstName = (user?.fullName || user?.username || '').trim().split(/\s+/).slice(-1)[0];
  const message = loading ? 'Đang kiểm tra ca làm việc…'
    : shifts.length ? shifts.map((s) => `Hôm nay bạn làm ${shiftLabel(s)}, ${hhmm(s.startTime || s.shift?.startTime)} – ${hhmm(s.endTime || s.shift?.endTime)}`).join(' · ')
      : 'Hôm nay bạn không có ca làm việc được xếp.';

  return (
    <PortalPage>
      <PageTitle title={firstName ? `Xin chào, ${firstName}` : 'Việc của tôi'} subtitle={dateLabel} divider={false}>
        {role === 'HOUSEKEEPING' && <TitleAction variant="outline" icon="warning-outline" title="Báo sự cố phòng" onPress={() => nav.navigate('StaffMaintenance')} />}
        <TitleAction icon="calendar-number-outline" title="Lịch làm việc" onPress={() => nav.navigate('StaffSchedules')} style={role === 'HOUSEKEEPING' ? undefined : { flexBasis: '100%' }} />
      </PageTitle>
      <AlertBox tone={shifts.length ? 'success' : 'warning'} icon={shifts.length ? 'time' : 'moon'}>{message}</AlertBox>
      <Embedded>
        {role === 'HOUSEKEEPING' && <StaffRoomsScreen />}
        {role === 'MAINTENANCE' && (<><StaffMaintenanceScreen /><AdminEquipmentScreen /></>)}
        {role === 'SERVICE_STAFF' && <StaffRequestsScreen />}
      </Embedded>
    </PortalPage>
  );
}
