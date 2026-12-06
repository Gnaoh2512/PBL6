// Port of web ServicesPage.jsx (portal mode, mobile view): room service menu, loyalty benefits and live folio.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WInput, SearchField } from '../../components/ui/WebUI';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge, BookingBadge, ServiceStatusBadge } from '../../components/ui/Badge';
import { CardBody, EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowAction, RowCard, RowList, TableCard, TableCardHeader, TitleAction, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import VietQrPaymentModal from '../../components/payment/VietQrPaymentModal';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDateTime, formatVND, getCategoryName, getCategoryTone } from '../../services/portalApi';
import { benefitTypeLabel } from '../../utils/labels';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const normalizeText = (v = '') => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const isCheckedIn = (b: any) => String(b?.status || b?.bookingStatus || '').toUpperCase() === 'CHECKED_IN';
const uuid = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function GuestServicesScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const queryCode = String(route.params?.bookingCode || '').trim().toUpperCase();
  const [bookingCode, setBookingCode] = useState(queryCode);
  const [myBookings, setMyBookings] = useState<any[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [services, setServices] = useState<any[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [folio, setFolio] = useState<any>(null);
  const [loadingFolio, setLoadingFolio] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const folioReq = useRef(0);
  const [benefits, setBenefits] = useState<any[]>([]);
  const [requestItem, setRequestItem] = useState<any>(null);
  const [quantity, setQuantity] = useState('1');
  const [requestNote, setRequestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadFolio = useCallback(async (code: string) => {
    const trimmed = String(code || '').trim().toUpperCase();
    if (!trimmed) { setFolio(null); return; }
    const id = ++folioReq.current;
    setLoadingFolio(true);
    try {
      const res = await apiCall(`/api/public/bookings/${trimmed}/folio`);
      if (id !== folioReq.current) return;
      if (res?.success) setFolio(res.data); else { setFolio(null); addToast(res?.message || 'Không tìm thấy hóa đơn lưu trú', 'error'); }
    } catch (e: any) { if (id !== folioReq.current) return; setFolio(null); addToast(e.message || 'Không tìm thấy hóa đơn', 'error'); }
    finally { if (id === folioReq.current) setLoadingFolio(false); }
  }, []);
  const reloadBenefits = useCallback(async () => {
    try { const res = await apiCall('/api/customer/loyalty/benefits', { silentError: true }); if (res?.success && res.data) setBenefits(res.data); } catch { /* silent */ }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try { const res = await apiCall('/api/public/services', { silentError: true }); if (!cancelled && res?.success) setServices(res.data || []); } catch { /* silent */ } finally { if (!cancelled) setLoadingServices(false); }
    })();
    (async () => {
      try {
        const b = await apiCall('/api/customer/bookings/history', { silentError: true });
        if (cancelled) return;
        const checkedIn = b?.success && Array.isArray(b.data) ? b.data.filter(isCheckedIn) : [];
        setMyBookings(checkedIn);
        const initial = queryCode || checkedIn[0]?.bookingCode || '';
        if (initial) { setBookingCode(initial); loadFolio(initial); }
      } catch { /* silent */ } finally { if (!cancelled) setLoadingBookings(false); }
    })();
    reloadBenefits();
    return () => { cancelled = true; };
  }, [queryCode, loadFolio, reloadBenefits]);

  const categoryNames = Array.from(new Set(services.map((s) => getCategoryName(s.categoryName || s.category || s)).filter(Boolean)));
  const ns = normalizeText(searchTerm);
  const filteredServices = services.filter((s) => {
    const cat = getCategoryName(s.categoryName || s.category || s);
    if (selectedCategory !== 'ALL' && cat !== selectedCategory) return false;
    return !ns || normalizeText(`${s.serviceName || ''} ${cat || ''} ${s.unit || ''}`).includes(ns);
  });
  const filteredBenefits = benefits.filter((b) => !ns || normalizeText(`${b.benefitName || ''} ${b.description || ''} ${b.tierName || ''}`).includes(ns));
  const remainingBalance = folio ? folio.finalBalance ?? folio.balanceDue ?? folio.remainingBalance ?? 0 : 0;
  const folioCheckedIn = !!folio && String(folio.bookingStatus || '').toUpperCase() === 'CHECKED_IN';
  let blockedReason = '';
  if (!loadingBookings && myBookings.length === 0) blockedReason = 'Bạn cần có ít nhất 1 phòng đã check-in để gọi dịch vụ hoặc dùng đặc quyền.';
  else if (!folio) blockedReason = 'Vui lòng chọn phòng đang lưu trú để gọi dịch vụ.';
  else if (!folioCheckedIn) blockedReason = 'Phòng này chưa check-in nên chưa thể gọi dịch vụ.';
  const canOrder = !blockedReason;
  const showBlocked = !!blockedReason && !loadingBookings && !loadingFolio;

  const selectBooking = (code: string) => { if (code === bookingCode) return; setBookingCode(code); loadFolio(code); };
  const openRequest = (kind: 'SERVICE' | 'BENEFIT', data: any) => {
    if (!canOrder) { addToast(blockedReason, 'warning'); return; }
    if (kind === 'BENEFIT' && data.remainingQuota === 0) { addToast('Ưu đãi này đã hết lượt sử dụng trong kỳ', 'warning'); return; }
    setRequestItem({ kind, data, requestKey: kind === 'BENEFIT' ? uuid() : null }); setQuantity('1'); setRequestNote('');
  };
  const closeRequest = () => setRequestItem(null);
  const submitRequest = async () => {
    if (!requestItem || !canOrder || submitting) return;
    const code = bookingCode.trim().toUpperCase(); const note = requestNote.trim() || null;
    const { kind, data, requestKey } = requestItem;
    setSubmitting(true);
    try {
      let res: any;
      if (kind === 'SERVICE') {
        const qty = Math.min(50, Math.max(1, parseInt(quantity, 10) || 1));
        res = await apiCall('/api/public/services/order', { method: 'POST', body: { bookingCode: code, serviceId: data.serviceId, quantity: qty, note } });
      } else {
        res = await apiCall('/api/customer/loyalty/redeem', { method: 'POST', body: { tierBenefitId: data.tierBenefitId, bookingCode: code, note, idempotencyKey: requestKey } });
      }
      if (res?.success) {
        addToast(kind === 'SERVICE' ? `Đã thêm dịch vụ "${data.serviceName}" vào phòng thành công!` : `Đã gửi yêu cầu đặc quyền "${data.benefitName}"!`, 'success');
        closeRequest(); if (kind === 'BENEFIT') reloadBenefits(); loadFolio(code);
      } else addToast(res?.message || 'Không thể gửi yêu cầu này', 'error');
    } catch (e: any) { addToast(e.message || (kind === 'SERVICE' ? 'Lỗi đặt dịch vụ' : 'Lỗi khi áp dụng ưu đãi'), 'error'); }
    finally { setSubmitting(false); }
  };

  const svcPager = usePaged(filteredServices, 5);
  const benPager = usePaged(filteredBenefits, 5);
  const usages: any[] = folio?.services || folio?.serviceUsages || [];
  const usagePager = usePaged(usages, 5);
  const isBenefitReq = requestItem?.kind === 'BENEFIT';

  return (
    <PortalPage onRefresh={() => loadFolio(bookingCode)}>
      <PageTitle title="Dịch Vụ & Hóa Đơn" subtitle="Gọi món, dùng đặc quyền hội viên và theo dõi chi phí phòng theo thời gian thực.">
        <TitleAction variant="outline" icon="diamond-outline" title="Đặc quyền hội viên" onPress={() => nav.navigate('GuestLoyalty')} />
        <TitleAction variant="outline" icon="calendar-outline" title="Lịch sử đặt phòng" onPress={() => nav.navigate('MyBookings')} />
        <TitleAction variant="outline" icon="home-outline" title="Về trang chủ" onPress={() => nav.navigate('Home')} />
      </PageTitle>

      {myBookings.length > 0 && (
        <View style={s.roomBar}>
          <AppText style={s.roomBarLabel}><Ionicons name="bed-outline" size={13} /> Phòng đang lưu trú:</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {myBookings.map((b) => {
              const active = b.bookingCode === bookingCode;
              return (
                <TouchableOpacity key={b.bookingCode} onPress={() => selectBooking(b.bookingCode)} accessibilityRole="radio" accessibilityState={{ selected: active }} style={[s.roomChip, active && { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}>
                  <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: active ? '#fff' : COLORS.text }}>{b.roomNumber ? `Phòng ${b.roomNumber}` : b.bookingCode}</AppText>
                  <AppText style={{ fontSize: 11, color: active ? 'rgba(255,255,255,0.8)' : COLORS.textMuted }}>#{b.bookingCode}</AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
      {showBlocked && <View style={s.notice}><Ionicons name="information-circle" size={16} color={COLORS.info} /><AppText style={{ flex: 1, fontSize: 13, color: COLORS.text }}>{blockedReason}</AppText></View>}

      <View style={{ gap: 24 }}>
        <WCard>
          <TableCardHeader icon="cafe-outline" title="Menu dịch vụ" />
          <View style={{ padding: 16, gap: 10 }}>
            <SearchField label="Tìm trong menu dịch vụ" placeholder="Tìm món, dịch vụ, ưu đãi..." value={searchTerm} onChangeText={setSearchTerm} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[{ k: 'ALL', l: 'Tất cả', loyalty: false }, { k: 'LOYALTY', l: 'Đặc quyền hội viên', loyalty: true }, ...categoryNames.map((c) => ({ k: c, l: c, loyalty: false }))].map((t) => {
                const active = selectedCategory === t.k;
                return (
                  <TouchableOpacity key={t.k} onPress={() => setSelectedCategory(t.k)} style={[s.cat, t.loyalty && { borderColor: COLORS.warning }, active && { backgroundColor: t.loyalty ? COLORS.warning : COLORS.primary, borderColor: t.loyalty ? COLORS.warning : COLORS.primary }]}>
                    {t.loyalty && <Ionicons name="diamond" size={12} color={active ? '#fff' : COLORS.warning} />}
                    <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: active ? '#fff' : COLORS.textLight }}>{t.l}</AppText>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {selectedCategory === 'LOYALTY' ? (
            filteredBenefits.length === 0 ? (
              <EmptyState icon="shield-checkmark-outline">{searchTerm.trim() ? `Không tìm thấy đặc quyền nào khớp với "${searchTerm.trim()}".` : 'Hạng thẻ hiện tại chưa có đặc quyền sử dụng trực tiếp. Tích lũy thêm điểm lưu trú để nâng hạng và mở khóa ưu đãi.'}</EmptyState>
            ) : (
              <>
                <RowList>
                  {benPager.rows.map((b) => {
                    const exhausted = b.remainingQuota === 0;
                    return (
                      <RowCard key={b.tierBenefitId}
                        header={<View><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{b.benefitName}</AppText><AppText style={s.sub}>{b.description || (b.discountPercent ? `Ưu đãi giảm giá ${b.discountPercent}% chi phí dịch vụ tại resort.` : benefitTypeLabel(b.benefitType))}</AppText></View>}
                        lines={[
                          { label: 'Hạng', value: <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}><Badge tone="primary">{b.tierName}</Badge>{b.discountPercent ? <Badge tone="success">{`Giảm ${b.discountPercent}%`}</Badge> : null}</View> },
                          { label: 'Lượt dùng', value: b.remainingQuota != null ? `Còn ${b.remainingQuota} lượt` : 'Không giới hạn' },
                        ]}
                        actions={<RowAction icon="sparkles-outline" title={exhausted ? 'Hết lượt' : 'Yêu cầu'} disabled={!canOrder || exhausted} onPress={() => openRequest('BENEFIT', b)} />} />
                    );
                  })}
                </RowList>
                <Pager {...benPager} />
              </>
            )
          ) : loadingServices ? <LoadingCard /> : filteredServices.length === 0 ? (
            <EmptyState icon="cafe-outline">{searchTerm.trim() ? `Không tìm thấy dịch vụ nào khớp với "${searchTerm.trim()}".` : 'Chưa có dịch vụ nào trong danh mục này.'}</EmptyState>
          ) : (
            <>
              <RowList>
                {svcPager.rows.map((sv) => {
                  const cat = getCategoryName(sv.categoryName || sv.category || sv);
                  return (
                    <RowCard key={sv.serviceId} onPress={canOrder ? () => openRequest('SERVICE', sv) : undefined}
                      header={<View><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{sv.serviceName}</AppText>{!!sv.description && <AppText style={s.sub}>{sv.description}</AppText>}</View>}
                      lines={[
                        { label: 'Danh mục', value: <Badge tone={getCategoryTone(cat)}>{cat}</Badge>, hide: !cat },
                        { label: 'Đơn giá', value: <View style={{ alignItems: 'flex-end' }}><AppText style={s.price}>{formatVND(sv.unitPrice)}</AppText><AppText style={s.sub}>/ {sv.unit || 'Lần'}</AppText></View> },
                      ]}
                      actions={<RowAction variant="outline" icon="add" title="Thêm vào phòng" disabled={!canOrder} onPress={() => openRequest('SERVICE', sv)} />} />
                  );
                })}
              </RowList>
              <Pager {...svcPager} />
            </>
          )}
        </WCard>

        <WCard>
          <ToolbarTitle icon="receipt-outline" title="Hóa đơn lưu trú" right={<WButton size="sm" variant="outline" fullWidth={false} icon="refresh" title="Làm mới" onPress={() => loadFolio(bookingCode)} disabled={loadingFolio} />} />
          {loadingFolio && !folio ? <LoadingCard /> : !folio ? (
            <EmptyState icon="receipt-outline">{!loadingBookings && myBookings.length === 0 ? 'Bạn chưa có phòng nào đang lưu trú. Hóa đơn sẽ hiển thị sau khi bạn check-in.' : 'Chọn phòng đang lưu trú để xem các khoản phí.'}</EmptyState>
          ) : (
            <CardBody>
              <View style={s.banner}>
                <View style={s.bannerHead}><AppText style={s.code}>{folio.bookingCode}</AppText><BookingBadge status={folio.bookingStatus || 'CHECKED_IN'} /></View>
                <AppText style={s.meta}>Khách hàng: <AppText style={s.strong}>{folio.customerName || '—'}</AppText>   |   Phòng: <AppText style={s.strong}>{folio.roomNumber ? `Phòng ${folio.roomNumber}` : '—'}</AppText></AppText>
              </View>
              <AppText style={s.sectionTitle}>Dịch vụ đã phát sinh</AppText>
              {usages.length === 0 ? <AppText style={s.empty}>Chưa có dịch vụ nào được gọi thêm</AppText> : (
                <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm, marginBottom: 16 }}>
                  {usagePager.rows.map((u, idx) => {
                    const canceled = u.status === 'CANCELED' || u.status === 'CANCELLED'; const isB = Boolean(u.loyaltyBenefit);
                    return (
                      <TableCard key={u.usageId ?? `b-${u.serviceRequestId ?? idx}`} last={idx === usagePager.rows.length - 1}>
                        <View style={s.between}>
                          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}><AppText style={{ fontFamily: FONTS.family.bodyBold }}>{u.serviceName || u.benefitName}</AppText>{isB && <Badge tone="primary">Đặc quyền</Badge>}</View>
                          <ServiceStatusBadge status={u.status} />
                        </View>
                        <AppText style={s.sub}>{formatDateTime(u.orderTime || u.usedAt)}</AppText>
                        <View style={[s.between, { marginTop: 6 }]}>
                          <AppText style={s.sub}>SL {u.quantity} × {isB ? '—' : formatVND(u.unitPrice || u.unitPriceApplied)}</AppText>
                          {canceled ? <AppText style={{ textDecorationLine: 'line-through', color: COLORS.textMuted }}>{isB ? 'Miễn phí' : formatVND(u.totalAmount || u.totalPrice)}</AppText>
                            : isB ? <AppText style={{ color: COLORS.success, fontFamily: FONTS.family.bodySemiBold }}>Miễn phí</AppText>
                              : <AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>{formatVND(u.totalAmount || u.totalPrice)}</AppText>}
                        </View>
                      </TableCard>
                    );
                  })}
                  <Pager {...usagePager} />
                </View>
              )}
              <SumRow label="Tiền phòng lưu trú" value={formatVND(folio.roomCharge ?? 0)} />
              <SumRow label="Tiền dịch vụ phát sinh" value={formatVND(folio.serviceCharge ?? 0)} />
              {Number(folio.discountAmount ?? 0) > 0 && <SumRow success label="Ưu đãi voucher" value={`- ${formatVND(folio.discountAmount)}`} />}
              <SumRow label="Thuế giá trị gia tăng (10%)" value={formatVND(folio.taxAmount ?? 0)} />
              <SumRow bold label="Tổng chi phí" value={formatVND(folio.totalAmount ?? 0)} />
              <SumRow success label="Tiền cọc / Đã trả" value={`- ${formatVND(folio.depositPaid ?? folio.paidAmount ?? 0)}`} last />
              <View style={s.balance}><AppText style={s.balanceLabel}>Số tiền cần thanh toán</AppText><AppText style={s.balanceAmt}>{formatVND(remainingBalance)}</AppText></View>
              {remainingBalance > 0 && <View style={{ marginTop: 12 }}><WButton icon="qr-code-outline" title={`Thanh toán VietQR (${formatVND(remainingBalance)})`} onPress={() => setQrOpen(true)} /></View>}
            </CardBody>
          )}
        </WCard>
      </View>

      {folio && (
        <VietQrPaymentModal isOpen={qrOpen} onClose={() => setQrOpen(false)} bookingCode={folio.bookingCode} amount={remainingBalance} type="SETTLEMENT" title={`Thanh Toán Hóa Đơn #${folio.bookingCode}`} qrInfo={folio.settlementQr} onSuccess={() => loadFolio(folio.bookingCode)} />
      )}

      <WModal isOpen={!!requestItem} onClose={closeRequest} icon={isBenefitReq ? 'diamond-outline' : 'cafe-outline'} title={isBenefitReq ? 'Yêu Cầu Đặc Quyền Hội Viên' : 'Thêm Dịch Vụ Vào Phòng'} subtitle={isBenefitReq ? 'Sử dụng quyền lợi theo hạng hội viên của bạn' : 'Dịch vụ sẽ được ghi vào hóa đơn lưu trú'}
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={closeRequest} /></FooterBtn><FooterBtn><WButton size="sm" title={submitting ? 'Đang gửi...' : isBenefitReq ? 'Gửi yêu cầu' : 'Thêm vào phòng'} disabled={submitting} onPress={submitRequest} /></FooterBtn></>}>
        {requestItem && (
          <View>
            <View style={s.summary}>
              <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 15 }}>{isBenefitReq ? requestItem.data.benefitName : requestItem.data.serviceName}</AppText>
              {isBenefitReq ? (<><View style={{ marginTop: 6, flexDirection: 'row', gap: 8, alignItems: 'center' }}><Badge tone="primary">{requestItem.data.tierName}</Badge><AppText style={s.sub}>{requestItem.data.remainingQuota != null ? `Còn ${requestItem.data.remainingQuota} lượt` : 'Không giới hạn'}</AppText></View></>)
                : <AppText style={s.price}>{formatVND(requestItem.data.unitPrice)} <AppText style={s.sub}>/ {requestItem.data.unit || 'Lần'}</AppText></AppText>}
              <AppText style={[s.sub, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: COLORS.border }]}>{folio?.roomNumber ? `Phòng ${folio.roomNumber}` : bookingCode} ({bookingCode})</AppText>
            </View>
            {!isBenefitReq && <WInput label="Số lượng" keyboardType="numeric" value={quantity} onChangeText={setQuantity} />}
            <WInput label="Ghi chú hoặc yêu cầu đặc biệt" multiline numberOfLines={3} placeholder={isBenefitReq ? 'Ví dụ: Phục vụ lúc 16h00 tại ban công phòng...' : 'Ví dụ: Giao lên phòng lúc 19h30, không cay...'} value={requestNote} onChangeText={setRequestNote} style={{ minHeight: 84 }} />
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

const SumRow = ({ label, value, success, bold, last }: { label: string; value: string; success?: boolean; bold?: boolean; last?: boolean }) => (
  <View style={[s.sum, !last && { borderBottomWidth: 1, borderBottomColor: COLORS.borderLight }]}>
    <AppText style={{ flexShrink: 1, color: success ? COLORS.success : COLORS.textLight, fontSize: 14, fontFamily: bold ? FONTS.family.bodyBold : FONTS.family.body }}>{label}</AppText>
    <AppText style={{ color: success ? COLORS.success : COLORS.text, fontSize: bold ? 16 : 14, fontFamily: FONTS.family.bodyBold }}>{value}</AppText>
  </View>
);

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  price: { marginTop: 8, fontSize: 15, fontFamily: FONTS.family.bodyBold, color: COLORS.primary },
  roomBar: { gap: 8, marginBottom: 16 },
  roomBarLabel: { fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: COLORS.textLight },
  roomChip: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, backgroundColor: COLORS.surface },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, marginBottom: 16, borderRadius: RADIUS.md, backgroundColor: COLORS.infoBackground },
  cat: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, backgroundColor: COLORS.surface },
  banner: { padding: 14, marginBottom: 16, backgroundColor: COLORS.primarySubtle, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  code: { fontSize: 16, fontFamily: FONTS.family.bodyBold, color: COLORS.primary },
  meta: { fontSize: 13, color: COLORS.textLight },
  strong: { fontFamily: FONTS.family.bodyBold, color: COLORS.text },
  sectionTitle: { marginBottom: 8, fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.primaryDark },
  empty: { padding: 16, marginBottom: 16, textAlign: 'center', color: COLORS.textMuted, fontSize: 13, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.border, borderRadius: RADIUS.md },
  sum: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  balance: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 14, backgroundColor: COLORS.primarySubtle, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
  balanceLabel: { fontSize: 14, fontFamily: FONTS.family.bodySemiBold, color: COLORS.primaryDark },
  balanceAmt: { fontSize: 20, fontFamily: FONTS.family.bodyBold, color: COLORS.primary },
  summary: { padding: 14, marginBottom: 16, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md },
});
