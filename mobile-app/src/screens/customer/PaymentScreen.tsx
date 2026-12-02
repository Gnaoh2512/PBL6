// Booking payment: the web opens VietQrPaymentModal right after creating a booking. Same here (screen = shell around the modal).
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import PublicHeader from '../../components/layout/PublicHeader';
import VietQrPaymentModal from '../../components/payment/VietQrPaymentModal';
import { RootStackParamList } from '../../navigation/AppNavigator';
import { bookingService } from '../../services/bookingService';
import { useAuthStore } from '../../store/useAuthStore';
import { COLORS } from '../../utils/constants';

type Props = NativeStackScreenProps<RootStackParamList, 'Payment'>;

export default function PaymentScreen({ navigation, route }: Props) {
  const { bookingCode, qrInfo: initialQr, depositRequired: initialDeposit } = route.params as any;
  const user = useAuthStore((st) => st.user);
  const [qrInfo, setQrInfo] = useState<any>(initialQr || null);
  const [amount, setAmount] = useState<number>(Number(initialDeposit || 0));
  const [open, setOpen] = useState(true);

  // when the booking was created elsewhere (e.g. "Thanh toán VietQR" on the dashboard) fetch what is missing
  useEffect(() => {
    if (qrInfo && amount) return;
    (async () => {
      try {
        const st: any = await bookingService.getPaymentStatus(bookingCode);
        if (st?.qrInfo) setQrInfo(st.qrInfo);
        if (!amount && st?.depositRequired) setAmount(Number(st.depositRequired));
      } catch { /* the modal still shows transfer instructions */ }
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
