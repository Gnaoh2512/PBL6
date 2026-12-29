// Booking payment: the web opens VietQrPaymentModal right after creating a booking. Same here (screen = shell around the modal).
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import PublicHeader from '../../components/layout/PublicHeader';
import VietQrPaymentModal from '../../components/payment/VietQrPaymentModal';
import { RootStackParamList } from '../../navigation/AppNavigator';
import { apiCall } from '../../services/portalApi';
import { useAuthStore } from '../../store/useAuthStore';
import { COLORS } from '../../utils/constants';

type Props = NativeStackScreenProps<RootStackParamList, 'Payment'>;

export default function PaymentScreen({ navigation, route }: Props) {
  const { bookingCode, qrInfo: initialQr, depositRequired: initialDeposit } = route.params as any;
  const user = useAuthStore((st) => st.user);
  const [qrInfo, setQrInfo] = useState<any>(initialQr || null);
  const [amount, setAmount] = useState<number>(Number(initialDeposit || 0));
  const [open, setOpen] = useState(true);

  // Khi mở lại thanh toán cọc từ Lịch sử hoặc Dashboard, lấy đúng qrCode/qrInfo thật từ BE (chuẩn STK SePay + SEVQR)
  useEffect(() => {
    if (qrInfo?.accountNo && amount > 0) return;
    (async () => {
      try {
        let res = await apiCall(`/api/customer/bookings/history/${encodeURIComponent(bookingCode)}`, { silentError: true });
        if (!res?.success || !(res.data?.qrCode || res.data?.qrInfo)) {
          res = await apiCall(`/api/public/bookings/${encodeURIComponent(bookingCode)}`, { silentError: true });
        }
        const data = res?.data;
        const liveQr = data?.qrCode || data?.qrInfo;
        if (liveQr) setQrInfo(liveQr);
        if (!amount && (liveQr?.amount || data?.depositRequired)) {
          setAmount(Number(liveQr?.amount ?? data?.depositRequired ?? 0));
        }
      } catch { /* VietQrPaymentModal tự xử lý tải lại nếu thiếu */ }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const goAfter = () => navigation.navigate('CustomerTabs' as any, { screen: user ? 'MyBookings' : 'Home' } as any);
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <PublicHeader variant="compact" />
      <VietQrPaymentModal isOpen={open} bookingCode={bookingCode} amount={amount || Number(qrInfo?.amount || 0)} type="DEPOSIT" qrInfo={qrInfo}
        onClose={() => { setOpen(false); navigation.goBack(); }} onContinue={() => { setOpen(false); goAfter(); }} />
    </View>
  );
}
