// Port of web StaffWalkInPage.jsx (mobile view).
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WCardBody, WCardHeader, WInput, WLabel, WSwitchRow } from '../../components/ui/WebUI';
import DateField, { addDaysISO, todayISO } from '../../components/ui/DateField';
import SelectField from '../../components/ui/SelectField';
import { PageTitle, PortalPage } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatVND } from '../../services/portalApi';
import { ID_TYPE_OPTIONS } from '../../data/webContent';
import { COLORS } from '../../utils/constants';

const GUEST_OPTS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} khách` }));
const PAYMENT_OPTS = [
  { value: 'CASH', label: 'Tiền mặt (CASH)' },
  { value: 'TRANSFER', label: 'Chuyển khoản (TRANSFER)' },
  { value: 'CARD', label: 'Thẻ ngân hàng (CARD)' },
];

export default function StaffWalkInScreen() {
  const nav = useNavigation<any>();
  const today = todayISO();
  const [availableRooms, setAvailableRooms] = useState<any[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [guestCount, setGuestCount] = useState('2');
  const [checkInDate, setCheckInDate] = useState(today);
  const [checkOutDate, setCheckOutDate] = useState(addDaysISO(today, 1));
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [nationality, setNationality] = useState('Việt Nam');
  const [idType, setIdType] = useState('CCCD');
  const [idNumber, setIdNumber] = useState('');
  const [checkInImmediately, setCheckInImmediately] = useState(true);
  const [createAccount, setCreateAccount] = useState(true);
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAvailableRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await apiCall('/api/public/rooms/available', { method: 'POST', body: { checkInDate, checkOutDate }, silentError: true });
      if (res?.success) {
        const data: any[] = res.data || [];
        setAvailableRooms(data);
        if (data.length > 0 && !roomId) setRoomId(String(data[0].roomId));
      }
    } finally { setLoadingRooms(false); }
  };
  useEffect(() => { loadAvailableRooms(); }, [checkInDate, checkOutDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCheckInChange = (iso: string) => {
    setCheckInDate(iso);
    if (checkOutDate <= iso) setCheckOutDate(addDaysISO(iso, 1));
  };
  const typeName = (r: any) => r?.roomType?.typeName || r?.roomTypeName || 'Chưa rõ loại phòng';
  const price = (r: any) => Number(r?.roomType?.basePrice) || Number(r?.pricePerNight) || 0;
  const roomOptions = availableRooms.length
    ? availableRooms.map((r) => ({ value: String(r.roomId), label: `Phòng ${r.roomNumber} - ${typeName(r)} (${formatVND(price(r))}/đêm)` }))
    : [{ value: '', label: loadingRooms ? 'Đang tải...' : 'Không có phòng trống' }];

  const submit = async () => {
    if (!roomId) { addToast('Vui lòng chọn phòng trống cho khách!', 'warning'); return; }
    if (!fullName.trim() || !phone.trim()) { addToast('Vui lòng điền họ tên và số điện thoại khách hàng!', 'warning'); return; }
    if (createAccount) {
      if (!email.trim()) { addToast('Cần nhập email để tạo tài khoản cho khách!', 'warning'); return; }
      if (email.trim().length > 50) { addToast('Email quá dài (tối đa 50 ký tự) để dùng làm tên đăng nhập!', 'warning'); return; }
      if (phone.trim().length < 6) { addToast('Số điện thoại phải có ít nhất 6 ký tự để làm mật khẩu mặc định!', 'warning'); return; }
    }
    setSubmitting(true);
    const paid = amountPaid ? parseFloat(amountPaid) : 0;
    const payload = {
      roomId: parseInt(roomId, 10), checkInDate, checkOutDate, guestCount: parseInt(guestCount, 10),
      fullName: fullName.trim(), phone: phone.trim(), email: email.trim() || null,
      nationality: nationality || 'Việt Nam', idType, idNumber: idNumber.trim() || null,
      checkInImmediately, createAccount, amountPaid: paid,
      paymentMethod: paid > 0 ? paymentMethod : 'CASH', note: note.trim() || null,
    };
    try {
      const res = await apiCall('/api/staff/bookings/walk-in', { method: 'POST', body: payload });
      if (res?.success) {
        addToast(
          createAccount
            ? `Đặt phòng Walk-in thành công cho khách ${fullName} (Mã: ${res.data.bookingCode}). Đã tạo tài khoản ${email.trim()}, mật khẩu mặc định là số điện thoại.`
            : `Đặt phòng Walk-in thành công cho khách ${fullName} (Mã: ${res.data.bookingCode})!`,
          'success',
        );
        nav.navigate('StaffRooms');
      }
    } catch (e: any) { addToast(e.message || 'Lỗi đặt phòng tại quầy', 'error'); }
    finally { setSubmitting(false); }
  };

  return (
    <PortalPage>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <PageTitle title="Đặt Phòng Tại Quầy (Walk-in Booking)" subtitle="Xử lý khách vãng lai nhận phòng ngay tại sảnh lễ tân với tùy chọn check-in tức thì" divider={false} />
        <WCard>
          <WCardHeader icon="create-outline" title="Phiếu Đăng Ký Lưu Trú Walk-in" />
          <WCardBody>
            <View style={{ marginBottom: 16 }}><WLabel required>Chọn phòng trống</WLabel><SelectField ariaLabel="Chọn phòng trống" icon="enter-outline" value={roomId} onChange={setRoomId} options={roomOptions} /></View>
            <View style={{ marginBottom: 16 }}><WLabel>Số khách</WLabel><SelectField ariaLabel="Số khách" icon="people-outline" value={guestCount} onChange={setGuestCount} options={GUEST_OPTS} /></View>

            <View style={s.pair}>
              <View style={s.half}><WLabel>Ngày nhận phòng</WLabel><DateField ariaLabel="Ngày nhận phòng" value={checkInDate} onChange={handleCheckInChange} min={today} /></View>
              <View style={s.half}><WLabel>Ngày trả phòng</WLabel><DateField ariaLabel="Ngày trả phòng" value={checkOutDate} onChange={setCheckOutDate} min={addDaysISO(checkInDate, 1)} /></View>
            </View>
            <View style={[s.pair, { marginTop: 16 }]}>
              <View style={s.half}><WInput label="Họ và tên khách" required placeholder="Nguyễn Văn A" value={fullName} onChangeText={setFullName} /></View>
              <View style={s.half}><WInput label="Số điện thoại liên hệ" required placeholder="0912345678" keyboardType="phone-pad" value={phone} onChangeText={setPhone} /></View>
            </View>
            <View style={s.pair}>
              <View style={s.half}><WInput label={createAccount ? 'Email *' : 'Email'} placeholder="khach@example.com" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} /></View>
              <View style={s.half}><WInput label="Quốc tịch" value={nationality} onChangeText={setNationality} /></View>
            </View>
            <View style={{ marginBottom: 16 }}><WLabel>Giấy tờ tùy thân</WLabel><SelectField ariaLabel="Giấy tờ tùy thân" icon="id-card-outline" value={idType} onChange={setIdType} options={ID_TYPE_OPTIONS} /></View>
            <WInput label="Số CCCD / Hộ chiếu" placeholder="048201009988" value={idNumber} onChangeText={setIdNumber} />

            <WSwitchRow boxed value={checkInImmediately} onValueChange={setCheckInImmediately} title="Nhận phòng ngay (Check-in tức thì)" hint="Tự động chuyển trạng thái phòng sang ĐANG Ở (OCCUPIED) ngay khi lưu đơn." />
            <WSwitchRow boxed value={createAccount} onValueChange={setCreateAccount} title="Tạo tài khoản cho khách" hint="Tên đăng nhập là email, mật khẩu mặc định là số điện thoại. Bắt buộc nhập email." />

            <WInput label="Số tiền khách đã trả / cọc tại quầy (VNĐ)" placeholder="0" keyboardType="numeric" value={amountPaid} onChangeText={setAmountPaid} />
            <AppText style={s.help}>Được hạch toán vào ca thu ngân hiện tại.</AppText>
            <View style={{ marginBottom: 16 }}><WLabel>Phương thức thanh toán</WLabel><SelectField ariaLabel="Phương thức thanh toán" icon="card-outline" value={paymentMethod} onChange={setPaymentMethod} options={PAYMENT_OPTS} /></View>
            <WInput label="Ghi chú lễ tân" multiline numberOfLines={2} placeholder="Khách nhận phòng trực tiếp..." value={note} onChangeText={setNote} />
            <WButton size="lg" title={submitting ? 'Đang xử lý...' : 'Xác Nhận Đặt Phòng & Nhận Khách →'} loading={submitting} onPress={submit} style={{ marginTop: 8 }} />
          </WCardBody>
        </WCard>
      </KeyboardAvoidingView>
    </PortalPage>
  );
}
const s = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1, minWidth: 0 },
  help: { marginTop: -8, marginBottom: 16, fontSize: 12, color: COLORS.textMuted },
});
