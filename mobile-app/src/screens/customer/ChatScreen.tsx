// Port of web AssistantWidget.jsx (AssistantChat) as a full-screen panel.
import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { assistantService, AssistantAction, AssistantCard } from '../../services/assistantService';
import { useAuthStore } from '../../store/useAuthStore';
import { normalizeRole } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const ERRORS: Record<string, string> = {
  AI_NOT_CONFIGURED: 'Trợ lý AI đang tắt trên backend. Bật AI_ASSISTANT_ENABLED và cấu hình token cho Spring Boot cùng AI Service.',
  AI_UNREACHABLE: 'Backend không kết nối được AI Service. Kiểm tra AI_SERVICE_URL và trạng thái AI Service.',
  AI_AUTH_FAILED: 'Token giữa Spring Boot và AI Service không khớp. Kiểm tra AI_SERVICE_TOKEN và AI_SERVICE_AUTH_TOKEN.',
  DEPENDENCY_UNAVAILABLE: 'AI Service chưa sẵn sàng. Kiểm tra Gemini API key, kho dữ liệu và endpoint /ready của AI Service.',
  DATA_UNAVAILABLE: 'Kho dữ liệu trợ lý chưa sẵn sàng. Kiểm tra index và nguồn tri thức đã được nạp.',
  AI_PROTOCOL_ERROR: 'Spring Boot và AI Service đang không tương thích về hợp đồng phản hồi.',
  DEADLINE_EXCEEDED: 'Trợ lý AI mất quá nhiều thời gian để phản hồi. Hãy thử lại.',
  RATE_LIMITED: 'Bạn gửi câu hỏi quá nhanh. Vui lòng chờ vài giây rồi thử lại.',
  FORBIDDEN: 'Nguồn website hiện tại chưa được cho phép trong assistant.origins của backend.',
};
const errorMessage = (e: any) => {
  const code = e?.response?.data?.code || e?.response?.data?.error?.code || e?.code;
  return ERRORS[code] || (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED' ? 'Yêu cầu đã bị hủy hoặc hết thời gian chờ.' : e?.response?.data?.message || e?.message) || 'Không thể xử lý yêu cầu trợ lý lúc này.';
};

const PUBLIC_PILLS = [
  { id: 'rooms', label: 'Giá phòng hiện tại?', prompt: 'Tìm phòng trống và giá hiện tại cho 2 khách', icon: 'bed-outline' },
  { id: 'services', label: 'Các tiện ích khách sạn?', prompt: 'Khách sạn hiện có những dịch vụ nào và giá bao nhiêu?', icon: 'star-outline' },
  { id: 'policy', label: 'Chính sách đặt phòng?', prompt: 'Chính sách hủy đặt phòng hoàn cọc thế nào?', icon: 'document-text-outline' },
];
const GUEST_PILL = { id: 'checkin', label: 'Quy định nhận / trả phòng?', prompt: 'Giờ nhận phòng tiêu chuẩn và phí nhận phòng sớm tính thế nào?', icon: 'time-outline' };
const CUSTOMER_PILL = { id: 'bookings', label: 'Đơn đặt phòng của tôi', prompt: 'Xem danh sách đơn đặt phòng của tôi', icon: 'calendar-outline' };
const BOOKING_STATUS: Record<string, string> = { PENDING_DEPOSIT: 'Chờ cọc', CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Đang lưu trú', CHECKED_OUT: 'Đã trả phòng', CANCELED: 'Đã hủy', EXPIRED: 'Đã hết hạn' };
const ACTION_TYPES = ['open_room_search', 'open_services', 'open_login'];

function formatVnd(raw?: string | number) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const text = String(raw).trim();
  if (!/^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(text)) return text;
  const [i, f] = text.split('.');
  const fi = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return f ? `${fi},${f} VND` : `${fi} VND`;
}
const formatRetrievedAt = (iso?: string) => (typeof iso === 'string' && iso ? iso.replace('T', ' ').replace(/\+07:00$/, ' (GMT+7)') : '');
const cleanAnswer = (t: string) => (typeof t === 'string' ? t.replace(/\[[^\]]*Chính sách demo đã duyệt[^\]]*\]\s*/g, '').trim() : '');

interface Msg { role: 'user' | 'assistant'; text: string; cards?: any[]; actions?: AssistantAction[] }

function Avatar({ size = 44 }: { size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#e8f3f8', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="happy-outline" size={size * 0.55} color="#3c7d8e" /></View>;
}

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const token = useAuthStore((st) => st.token);
  const user = useAuthStore((st) => st.user);
  const isCustomer = !!token && normalizeRole(user?.role) === 'CUSTOMER';
  const pills = [...PUBLIC_PILLS, isCustomer ? CUSTOMER_PILL : GUEST_PILL];
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const conversation = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pending = useRef(false);
  const active = useRef(true);

  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  useEffect(() => { request.current?.abort(); conversation.current = null; setMessages([]); setError(''); setBusy(false); pending.current = false; }, [token, user?.id]);

  const send = async () => {
    const message = input.trim();
    if (!message || pending.current) return;
    pending.current = true; setBusy(true); setError(''); setInput('');
    setMessages((old) => [...old, { role: 'user', text: message }]);
    const controller = new AbortController(); request.current = controller;
    try {
      const data = await assistantService.sendMessage(message, conversation.current, controller.signal);
      if (!active.current || controller.signal.aborted) return;
      conversation.current = data.conversationId;
      setMessages((old) => [...old, { role: 'assistant', text: cleanAnswer(data.answer), cards: data.cards, actions: (data.actions || []).filter((a) => a && ACTION_TYPES.includes(a.type) && typeof a.label === 'string') }]);
    } catch (e: any) {
      if (!active.current) return;
      const errCode = e?.response?.data?.code || e?.response?.data?.error?.code || e?.code;
      if (errCode === 'CONVERSATION_NOT_FOUND') conversation.current = null;
      setError(errorMessage(e));
    } finally { pending.current = false; if (active.current) setBusy(false); }
  };

  const runAction = (a: AssistantAction) => {
    if (a.type === 'open_room_search') nav.navigate('CustomerTabs', { screen: 'Rooms' });
    else if (a.type === 'open_services') nav.navigate('Services');
    else if (a.type === 'open_login') nav.navigate('Auth', { mode: 'login' });
  };
  const chooseRoom = (room: any) => nav.navigate('CustomerTabs', { screen: 'Rooms', params: { ...(Number.isInteger(room?.roomId) && room.roomId > 0 ? { roomId: String(room.roomId) } : {}), ...(room?.checkInDate ? { checkIn: room.checkInDate } : {}), ...(room?.checkOutDate ? { checkOut: room.checkOutDate } : {}), ts: Date.now() } });

  const renderCard = (card: AssistantCard | any, idx: number) => {
    if (!card || typeof card !== 'object' || !card.data || typeof card.data !== 'object') return null;
    const retrieved = card.retrievedAt ? <AppText style={s.cardSmall}>Cập nhật: {formatRetrievedAt(card.retrievedAt)}</AppText> : null;
    if (card.type === 'room') {
      const r = card.data;
      return (
        <View key={`room-${idx}`} style={s.card}>
          <View style={s.cardHead}><AppText style={s.cardTitle}>{r.typeName}</AppText><AppText style={s.cardSmall}>Tối đa {r.capacity} khách</AppText></View>
          <AppText style={s.cardMeta}>{r.checkInDate} → {r.checkOutDate} · {r.nights} đêm</AppText>
          <AppText style={s.cardPrice}>{formatVnd(r.pricePerNight)}/đêm · Tiền phòng dự kiến: <AppText style={s.bold}>{formatVnd(r.totalRoomCharge)}</AppText></AppText>
          <AppText style={s.cardMeta}>Cọc dự kiến ({r.depositPercentage}%): {formatVnd(r.estimatedDeposit)}</AppText>
          <AppText style={s.disclaimer}>Giá phòng dự kiến · Chưa gồm VAT & dịch vụ</AppText>
          <View style={s.cardFoot}>{retrieved}<TouchableOpacity onPress={() => chooseRoom(r)} style={s.link}><AppText style={s.linkText}>Chọn phòng</AppText></TouchableOpacity></View>
        </View>
      );
    }
    if (card.type === 'service') {
      const v = card.data;
      return (
        <View key={`svc-${idx}`} style={s.card}>
          <View style={s.cardHead}><AppText style={s.cardTitle}>{v.serviceName}</AppText><AppText style={s.cardSmall}>{v.categoryName}</AppText></View>
          <AppText style={s.cardPrice}><AppText style={s.bold}>{formatVnd(v.unitPrice)}</AppText> / {v.unit}</AppText>
          {retrieved && <View style={s.cardFoot}>{retrieved}</View>}
        </View>
      );
    }
    if (card.type === 'booking') {
      const b = card.data;
      const hasFin = b.depositRequired != null || b.depositPaid != null || b.totalAmount != null || b.remainingBalance != null;
      return (
        <View key={`bk-${idx}`} style={s.card}>
          <View style={s.cardHead}><AppText style={s.cardTitle}>{b.bookingCode}</AppText><View style={s.statusBadge}><AppText style={s.statusText}>{BOOKING_STATUS[b.bookingStatus] || b.bookingStatus}</AppText></View></View>
          {!!b.roomTypeName && <AppText style={s.cardMeta}>{b.roomTypeName}</AppText>}
          <AppText style={s.cardMeta}>{b.checkInDate} → {b.checkOutDate} · {b.nights} đêm · {b.guestCount} khách</AppText>
          {hasFin && <AppText style={s.cardPrice}>{b.totalAmount != null ? <>Tổng: <AppText style={s.bold}>{formatVnd(b.totalAmount)}</AppText> · </> : null}{b.depositPaid != null ? <>Đã cọc: {formatVnd(b.depositPaid)} · </> : null}{b.remainingBalance != null ? <>Còn lại: <AppText style={s.bold}>{formatVnd(b.remainingBalance)}</AppText></> : null}</AppText>}
          {retrieved && <View style={s.cardFoot}>{retrieved}</View>}
        </View>
      );
    }
    return null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f4f9fb' }}>
      <StatusBar style="light" />
      <View style={[s.header, { paddingTop: 12 + insets.top }]}>
        <View style={s.brand}><View style={s.logo}><Ionicons name="water" size={18} color="#2D7181" /></View><AppText style={s.brandName}>AZURE BAY</AppText></View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity onPress={() => nav.goBack()} accessibilityLabel="Thu gọn trợ lý" style={s.ctrl}><Ionicons name="remove" size={20} color="#fff" /></TouchableOpacity>
          <TouchableOpacity onPress={() => nav.goBack()} accessibilityLabel="Đóng trợ lý" style={s.ctrl}><Ionicons name="close" size={20} color="#fff" /></TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })} keyboardShouldPersistTaps="handled">
          {messages.length === 0 ? (
            <View style={{ gap: 16 }}>
              <View style={s.hero}>
                <Avatar />
                <View style={{ flex: 1 }}><AppText style={s.heroTitle}>Xin chào! 👋</AppText><AppText style={s.heroText}>Tôi là AI Concierge của Azure Bay. Bạn cần hỗ trợ gì hôm nay?</AppText></View>
              </View>
              <View style={{ gap: 10 }}>
                {pills.map((p) => (
                  <TouchableOpacity key={p.id} disabled={busy} onPress={() => { setError(''); setInput(p.prompt); }} style={s.pill} activeOpacity={0.7}>
                    <Ionicons name={p.icon as any} size={17} color={COLORS.primary} /><AppText style={s.pillText}>{p.label}</AppText>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : messages.map((m, i) => (
            <View key={i} style={[s.msg, m.role === 'user' ? s.user : s.assistant]}>
              {m.role === 'assistant' && <View style={s.sender}><Avatar size={22} /><AppText style={s.senderName}>AI Concierge</AppText></View>}
              <AppText style={[s.msgText, m.role === 'user' && { color: '#fff' }]}>{m.text}</AppText>
              {!!m.cards?.length && <View style={{ gap: 8, marginTop: 10 }}>{m.cards.map(renderCard)}</View>}
              {!!m.actions?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{m.actions.map((a, idx) => <TouchableOpacity key={`${a.type}-${idx}`} onPress={() => runAction(a)} style={s.link}><AppText style={s.linkText}>{a.label}</AppText></TouchableOpacity>)}</View>}
            </View>
          ))}
          {busy && (
            <View style={s.loading}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <AppText style={{ color: COLORS.textLight, fontSize: 13 }}>Đang tra cứu…</AppText>
              <TouchableOpacity onPress={() => request.current?.abort()}><AppText style={{ color: COLORS.primary, fontSize: 13, fontFamily: FONTS.family.bodySemiBold }}>Hủy</AppText></TouchableOpacity>
            </View>
          )}
        </ScrollView>

        {!!error && <View style={s.error}><AppText style={{ color: '#842029', fontSize: 13 }}>{error}</AppText></View>}
        <View style={[s.composerWrap, { paddingBottom: 10 + insets.bottom }]}>
          <View style={s.composer}>
            <TextInput value={input} onChangeText={setInput} maxLength={2000} placeholder="Nhập câu hỏi của bạn..." placeholderTextColor={COLORS.textMuted} editable={!busy} style={s.input} onSubmitEditing={send} returnKeyType="send" accessibilityLabel="Câu hỏi" />
            <TouchableOpacity onPress={send} disabled={busy || !input.trim()} accessibilityLabel="Gửi" style={[s.send, (busy || !input.trim()) && { opacity: 0.45 }]}><Ionicons name="send" size={16} color="#fff" /></TouchableOpacity>
          </View>
          <View style={s.trust}><Ionicons name="shield-checkmark-outline" size={13} color={COLORS.textMuted} /><AppText style={{ fontSize: 11, color: COLORS.textMuted }}>Thông tin được trích xuất từ nguồn chính thức của khách sạn</AppText></View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 12, backgroundColor: '#1b5e6b' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  brandName: { color: '#fff', fontFamily: FONTS.family.bodyBold, fontSize: 13, letterSpacing: 2 },
  ctrl: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#fff', borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.borderLight },
  heroTitle: { fontFamily: FONTS.family.bodyBold, fontSize: 16, color: COLORS.text },
  heroText: { marginTop: 2, fontSize: 14, lineHeight: 20, color: COLORS.textLight },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.lg },
  pillText: { fontSize: 14, color: COLORS.text, fontFamily: FONTS.family.bodyMedium },
  msg: { maxWidth: '92%', padding: 12, borderRadius: RADIUS.lg },
  user: { alignSelf: 'flex-end', backgroundColor: COLORS.primary },
  assistant: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight },
  sender: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  senderName: { fontSize: 12, fontFamily: FONTS.family.bodyBold, color: COLORS.primaryDark },
  msgText: { fontSize: 14, lineHeight: 21, color: COLORS.text },
  card: { padding: 12, backgroundColor: '#f4f9fb', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.text, flexShrink: 1 },
  cardSmall: { fontSize: 11, color: COLORS.textMuted },
  cardMeta: { marginTop: 4, fontSize: 12, color: COLORS.textLight },
  cardPrice: { marginTop: 4, fontSize: 13, color: COLORS.text },
  bold: { fontFamily: FONTS.family.bodyBold },
  disclaimer: { marginTop: 4, fontSize: 11, fontStyle: 'italic', color: COLORS.textMuted },
  cardFoot: { marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999, backgroundColor: COLORS.primarySubtle },
  statusText: { fontSize: 11, color: COLORS.primary, fontFamily: FONTS.family.bodySemiBold },
  link: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: COLORS.primary, backgroundColor: '#fff' },
  linkText: { color: COLORS.primary, fontSize: 13, fontFamily: FONTS.family.bodySemiBold },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', padding: 10 },
  error: { marginHorizontal: 16, marginBottom: 8, padding: 10, borderRadius: RADIUS.sm, backgroundColor: '#f8d7da', borderWidth: 1, borderColor: '#f5c2c7' },
  composerWrap: { paddingTop: 10, paddingHorizontal: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: 44, paddingHorizontal: 14, fontSize: 14, color: COLORS.text, backgroundColor: '#f4f9fb', borderWidth: 1, borderColor: COLORS.border, borderRadius: 999 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
});
