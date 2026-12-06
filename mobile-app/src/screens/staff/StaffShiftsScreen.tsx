// Port of web StaffShiftsPage.jsx (mobile view): cashier shift (current + history).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard, WCardBody, WCardHeader, WInput, WLabel, SearchField } from '../../components/ui/WebUI';
import SelectField from '../../components/ui/SelectField';
import { Donut, Kpi, KpiStrip, compactVND } from '../../components/ui/OverviewParts';
import WModal, { FooterBtn } from '../../components/ui/WModal';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingCard, PageTitle, Pager, PortalPage, RowCard, RowList, TabGroup, TableCard, TableCardHeader, ToolbarTitle, usePaged } from '../../components/ui/PortalUI';
import { addToast } from '../../components/common/Toast';
import { apiCall, formatDateTime, formatVND } from '../../services/portalApi';
import { roleLabel } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const FLOAT_PRESETS = [500000, 1000000, 2000000, 3000000, 5000000];
const isBank = (m?: string) => ['BANK_TRANSFER', 'VIETQR', 'TRANSFER'].includes((m || '').toUpperCase());

export default function StaffShiftsScreen() {
  const [activeTab, setActiveTab] = useState('CURRENT');
  const [currentShift, setCurrentShift] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [initialFloat, setInitialFloat] = useState('2000000');
  const [openNotes, setOpenNotes] = useState('Bàn giao tiền mặt đầu ca trực chung');
  const [opening, setOpening] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [actualBalance, setActualBalance] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [closing, setClosing] = useState(false);
  const [txnSearch, setTxnSearch] = useState('');
  const [txnFilter, setTxnFilter] = useState('ALL');
  const [selectedHistory, setSelectedHistory] = useState<any>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('ALL');

  const loadCurrent = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiCall('/api/staff/cashier-shifts/me', { silentError: true });
      setCurrentShift(res?.success && res.data ? res.data : null);
    } catch { setCurrentShift(null); }
    finally { if (!silent) setLoading(false); }
  }, []);
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiCall('/api/staff/cashier-shifts', { silentError: true });
      setHistory(res?.success && Array.isArray(res.data) ? res.data : []);
    } catch { setHistory([]); }
    finally { setLoadingHistory(false); }
  }, []);
  useEffect(() => { loadCurrent(); }, [loadCurrent]);
  useEffect(() => { if (activeTab === 'HISTORY') loadHistory(); }, [activeTab, loadHistory]);
  useEffect(() => {
    if (activeTab !== 'CURRENT') return;
    const t = setInterval(() => loadCurrent(true), 30000);
    return () => clearInterval(t);
  }, [activeTab, loadCurrent]);

  const handleOpen = async () => {
    setOpening(true);
    try {
      const res = await apiCall('/api/staff/cashier-shifts/open', { method: 'POST', body: { openingCash: parseFloat(initialFloat) || 0, scheduleId: null, notes: openNotes } });
      if (res?.success) { addToast('Mở ca thu ngân thành công! Ca dùng chung đã được đồng bộ cho cả Lễ tân và Admin.', 'success'); setCurrentShift(res.data); }
    } catch (e: any) { addToast(e.message || 'Lỗi mở ca thu ngân', 'error'); }
    finally { setOpening(false); }
  };
  const handleClose = async () => {
    if (!currentShift) return;
    setClosing(true);
    try {
      const shiftId = currentShift.cashierShiftId || currentShift.id;
      const res = await apiCall(`/api/staff/cashier-shifts/${shiftId}/close`, { method: 'POST', body: { closingCashActual: parseFloat(actualBalance) || 0, receivedByAccountId: receivedBy ? parseInt(receivedBy, 10) : null, handoverNote: closeNotes } });
      if (res?.success) { addToast('Đã đóng ca và đối soát doanh thu thành công!', 'success'); setCloseOpen(false); loadCurrent(); if (activeTab === 'HISTORY') loadHistory(); }
    } catch (e: any) { addToast(e.message || 'Lỗi đóng ca', 'error'); }
    finally { setClosing(false); }
  };

  const isShiftOpen = currentShift && currentShift.status === 'OPEN';
  const openingCash = Number(currentShift?.openingCash || 0);
  const totalCashRevenue = Number(currentShift?.totalCashRevenue || 0);
  const totalBankRevenue = Number(currentShift?.totalBankRevenue || 0);
  const totalCardRevenue = Number(currentShift?.totalCardRevenue || 0);
  const totalPhysicalFund = openingCash + totalCashRevenue;
  const floatPct = totalPhysicalFund > 0 ? Math.min(100, Math.round((openingCash / totalPhysicalFund) * 100)) : 100;

  const transactions: any[] = currentShift?.transactions || [];
  const filteredTxn = useMemo(() => transactions.filter((t) => {
    const m = (t.method || '').toUpperCase();
    if (txnFilter === 'CASH' && m !== 'CASH') return false;
    if (txnFilter === 'BANK' && !isBank(m)) return false;
    if (txnFilter === 'CARD' && !['CREDIT_CARD', 'CARD'].includes(m)) return false;
    if (txnFilter === 'REFUND' && (t.type || '').toUpperCase() !== 'REFUND') return false;
    if (txnSearch.trim()) {
      const q = txnSearch.trim().toLowerCase();
      if (!`${t.paymentId || ''} ${t.bookingCode || ''} ${t.customerName || ''} ${t.roomNumber || ''} ${t.note || ''} ${t.receivedByFullName || ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [transactions, txnFilter, txnSearch]);
  const hasRefunds = transactions.some((t) => (t.type || '').toUpperCase() === 'REFUND');
  const entered = parseFloat(actualBalance);
  const diff = !isNaN(entered) ? entered - totalPhysicalFund : 0;
  const txnPager = usePaged(filteredTxn, 5);
  const historyQuery = historySearch.trim().toLowerCase();
  const shownHistory = history.filter((sh) => {
    if (historyStatus === 'OPEN' && sh.status !== 'OPEN') return false;
    if (historyStatus === 'CLOSED' && sh.status === 'OPEN') return false;
    return !historyQuery || [sh.accountFullName, sh.receivedByFullName].some((v) => String(v ?? '').toLowerCase().includes(historyQuery));
  });
  const histPager = usePaged(shownHistory, 5);
  const elapsedText = (() => {
    if (!currentShift?.startTime) return '';
    const mins = Math.max(0, Math.floor((Date.now() - new Date(currentShift.startTime).getTime()) / 60000));
    return mins >= 60 ? `Đã mở ${Math.floor(mins / 60)} giờ ${mins % 60} phút` : `Đã mở ${mins} phút`;
  })();
  const detailPager = usePaged(selectedHistory?.transactions || [], 5);

  const TxnType = ({ t }: { t: any }) => {
    const isRef = (t.type || '').toUpperCase() === 'REFUND';
    const label = t.type === 'DEPOSIT' ? 'Đặt cọc' : t.type === 'SETTLEMENT' ? 'Tất toán' : t.type === 'REFUND' ? 'Hoàn tiền' : t.type || 'Thanh toán';
    return <Badge tone={isRef ? 'error' : t.type === 'DEPOSIT' ? 'info' : 'success'}>{label}</Badge>;
  };

  return (
    <PortalPage onRefresh={() => loadCurrent()}>
      <PageTitle divider={false} title="Quản Lý Ca Làm Việc & Thu Ngân" subtitle="Hệ thống ca thu ngân dùng chung đồng bộ giữa Lễ tân và Quản lý (Admin). Tự động ghi nhận mọi giao dịch phòng, cọc và dịch vụ." />
      <TabGroup value={activeTab} onChange={setActiveTab} tabs={[{ value: 'CURRENT', label: 'Ca trực hiện tại', icon: 'wallet-outline' }, { value: 'HISTORY', label: 'Lịch sử các ca', icon: 'time-outline' }]} />

      {activeTab === 'CURRENT' && (loading ? <LoadingCard /> : isShiftOpen ? (
        <View>
          {/* status strip (.sh-status) */}
          <WCard style={s.status}>
            <View style={s.statusDot} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.primaryDark }}>Ca thu ngân</AppText>
                <Badge tone="success">Đang hoạt động</Badge>
              </View>
              <AppText style={{ fontSize: 13, color: COLORS.textLight }}>
                Người mở ca: <AppText style={s.strong}>{currentShift.accountFullName || 'Lễ tân'}</AppText>{currentShift.accountRole ? ` (${roleLabel(currentShift.accountRole, currentShift.accountRole)})` : ''} · Bắt đầu lúc <AppText style={s.strong}>{formatDateTime(currentShift.startTime)}</AppText> · {elapsedText}
              </AppText>
            </View>
          </WCard>

          <KpiStrip>
            <Kpi label="Quỹ tiền mặt trong két" value={formatVND(totalPhysicalFund)} sub="Tiền bàn giao + thu tiền mặt" icon="bi-safe" tone="primary" />
            <Kpi label="Tiền đầu ca (Float)" value={formatVND(openingCash)} sub="Tiền bàn giao khi mở ca" icon="bi-calendar-plus" tone="info" />
            <Kpi label="Tiền mặt thu thêm" value={`+${formatVND(totalCashRevenue)}`} sub="Thu trong ca này" icon="bi-cash-coin" tone="success" />
            <Kpi label="Tổng thu trong ca" value={formatVND(totalCashRevenue + totalBankRevenue + totalCardRevenue)} sub={`${(currentShift.transactions || []).length} giao dịch ghi nhận`} icon="bi-journal-text" tone="primary" />
          </KpiStrip>

          <WCard style={{ marginBottom: 24 }}>
            <TableCardHeader icon="pie-chart-outline" title="Quỹ & doanh thu ca" subtitle="Thu theo phương thức và cấu thành số tiền mặt trong két" />
            <View style={{ padding: 20, gap: 28 }}>
              <View>
                <AppText style={s.donutTitle}>Thu theo phương thức</AppText>
                <Donut centerLabel="Tổng thu" centerValue={compactVND(totalCashRevenue + totalBankRevenue + totalCardRevenue)} format={formatVND}
                  segments={[{ label: 'Tiền mặt', value: totalCashRevenue, color: COLORS.success }, { label: 'Chuyển khoản', value: totalBankRevenue, color: COLORS.primary }, { label: 'Thẻ', value: totalCardRevenue, color: COLORS.info }]} />
              </View>
              <View>
                <AppText style={s.donutTitle}>Cấu thành quỹ két</AppText>
                <Donut centerLabel="Quỹ két" centerValue={compactVND(totalPhysicalFund)} format={formatVND}
                  segments={[{ label: 'Tiền đầu ca (Float)', value: openingCash, color: COLORS.info }, { label: 'Tiền mặt thu thêm', value: totalCashRevenue, color: COLORS.success }]} />
              </View>
            </View>
          </WCard>

          <WCard style={{ marginBottom: 24 }}>
            <TableCardHeader icon="list-outline" title="Giao dịch phát sinh trong ca" onRefresh={() => loadCurrent()} loading={loading}>
              <SearchField label="Tìm giao dịch" placeholder="Tìm theo mã đơn, phòng, khách..." value={txnSearch} onChangeText={setTxnSearch} />
              <SelectField ariaLabel="Lọc phương thức thanh toán" icon="funnel-outline" value={txnFilter} onChange={setTxnFilter}
                options={[{ value: 'ALL', label: 'Tất cả phương thức' }, { value: 'CASH', label: 'Tiền mặt' }, { value: 'BANK', label: 'Chuyển khoản / VietQR' }, { value: 'CARD', label: 'Thẻ tín dụng' }, ...(hasRefunds ? [{ value: 'REFUND', label: 'Hoàn tiền' }] : [])]} />
            </TableCardHeader>
            {filteredTxn.length === 0 ? (
              <EmptyState icon="receipt-outline">{txnSearch.trim() || txnFilter !== 'ALL' ? 'Không tìm thấy giao dịch nào khớp với bộ lọc.' : 'Chưa có giao dịch phát sinh trong ca này. Mọi khoản thu tiền phòng, cọc hoặc dịch vụ sẽ tự động hiển thị ở đây.'}</EmptyState>
            ) : (
              <>
                <RowList>
                  {txnPager.rows.map((t, i) => {
                    const isRef = (t.type || '').toUpperCase() === 'REFUND';
                    const m = (t.method || '').toUpperCase();
                    return (
                      <RowCard key={t.paymentId ?? i} header={`#TXN-${t.paymentId}`}
                        lines={[
                          { label: 'Đơn đặt / Phòng', value: t.bookingCode ? <AppText style={{ textAlign: 'right' }}><AppText style={{ color: COLORS.primary, fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{t.bookingCode}</AppText>{t.roomNumber ? <AppText style={s.hint}> (P.{t.roomNumber})</AppText> : null}</AppText> : <AppText style={{ color: COLORS.textMuted }}>—</AppText> },
                          { label: 'Khách hàng', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, textAlign: 'right' }}>{t.customerName || 'Khách vãng lai'}</AppText>{!!t.note && <AppText style={[s.hint, { textAlign: 'right' }]}>{t.note}</AppText>}</View> },
                          { label: 'Loại giao dịch', value: <TxnType t={t} /> },
                          { label: 'Phương thức', value: <MethodBadge cash={m === 'CASH'} bank={isBank(m)} /> },
                          { label: 'Số tiền', value: <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: isRef ? COLORS.error : COLORS.success }}>{isRef ? '-' : '+'}{formatVND(t.amount)}</AppText> },
                          { label: 'Thời gian', value: formatDateTime(t.paidAt) },
                          { label: 'Người thu', value: <Badge tone="muted">{t.receivedByFullName || 'Hệ thống'}</Badge> },
                        ]} />
                    );
                  })}
                </RowList>
                <Pager {...txnPager} />
              </>
            )}
          </WCard>

          <WCard>
            <WCardHeader icon="document-text-outline" title="Thông Tin Quản Trị Ca Trực" />
            <WCardBody>
              <View style={{ gap: 14 }}>
                <Detail label="Nhân sự phụ trách mở ca:" value={`${currentShift.accountFullName || 'Nhân viên lễ tân'}${currentShift.accountRole ? ` (${roleLabel(currentShift.accountRole, currentShift.accountRole)})` : ''}`} bold />
                <Detail label="Thời gian mở ca:" value={formatDateTime(currentShift.startTime)} bold />
                <Detail label="Ghi chú khi mở ca:" value={currentShift.handoverNote || currentShift.notes || 'Không có ghi chú'} />
                <View><AppText style={s.detailLabel}>Trạng thái hệ thống:</AppText><View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Ionicons name="checkmark-done" size={15} color={COLORS.success} /><AppText style={{ color: COLORS.success, fontFamily: FONTS.family.bodySemiBold, flex: 1 }}>Đang tiếp nhận mọi giao dịch thanh toán</AppText></View></View>
              </View>
              <View style={s.closeFooter}>
                <View style={{ flexDirection: 'row', gap: 6 }}><Ionicons name="information-circle-outline" size={15} color={COLORS.textLight} /><AppText style={{ flex: 1, fontSize: 13, color: COLORS.textLight }}>Cả Lễ tân và Quản lý (Admin) đều có quyền kiểm đếm và đóng ca quyết toán khi kết thúc ca làm việc.</AppText></View>
                <View style={{ gap: 10, marginTop: 12 }}>
                  <WButton variant="outline" icon="refresh" title="Cập nhật số dư" onPress={() => loadCurrent()} />
                  <WButton variant="danger" icon="lock-closed-outline" title="Đóng Ca & Quyết Toán Cuối Ca" onPress={() => { setActualBalance(String(totalPhysicalFund)); setCloseOpen(true); }} />
                </View>
              </View>
            </WCardBody>
          </WCard>
        </View>
      ) : (
        <View style={s.open}>
          <View style={s.openHead}>
            <View style={s.openIcon}><Ionicons name="lock-open-outline" size={24} color="#fff" /></View>
            <View style={{ flex: 1 }}>
              <AppText style={s.openTitle}>Mở Ca Làm Việc Thu Ngân Mới</AppText>
              <AppText style={s.openSub}>Ca thu ngân dùng chung sẽ được khởi tạo cho cả Lễ tân và Admin tiếp nhận giao dịch</AppText>
            </View>
          </View>
          <View style={{ padding: 20 }}>
            <View style={s.note}><Ionicons name="information-circle" size={16} color={COLORS.info} /><AppText style={{ flex: 1, fontSize: 13, color: COLORS.text }}>Vui lòng kiểm đếm tiền mặt thực tế trong két quầy lễ tân để nhập chính xác <AppText style={s.strong}>Tiền đầu ca</AppText> trước khi tiếp nhận thanh toán phòng hoặc check-in.</AppText></View>
            <WLabel required>Tiền mặt bàn giao đầu ca</WLabel>
            <View>
              <WInput keyboardType="numeric" value={initialFloat} onChangeText={setInitialFloat} style={{ fontSize: 21.6, color: COLORS.primaryDark, paddingRight: 64, marginBottom: 0 }} />
              <AppText style={s.unit}>VNĐ</AppText>
            </View>
            <AppText style={s.words}>Bằng chữ số: <AppText style={{ color: COLORS.primary, fontFamily: FONTS.family.bodyBold }}>{formatVND(parseFloat(initialFloat) || 0)}</AppText></AppText>
            <View style={s.chips}>
              {FLOAT_PRESETS.map((a) => {
                const active = parseFloat(initialFloat) === a;
                return (
                  <TouchableOpacity key={a} onPress={() => setInitialFloat(String(a))} style={[s.chip, active && { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}>
                    <AppText style={{ fontSize: 13, color: active ? '#fff' : COLORS.textLight }}>{formatVND(a)}</AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <AppText style={[s.hint, { marginTop: 10, marginBottom: 16 }]}>Số tiền tiền mặt dự trữ hiện có trong két để trả lại khách.</AppText>
            <WInput label="Ghi chú khi mở ca" multiline numberOfLines={3} value={openNotes} onChangeText={setOpenNotes} placeholder="Ví dụ: Nhận bàn giao từ ca trước, két đủ tiền lẻ, máy POS hoạt động tốt..." style={{ minHeight: 84 }} />
            <WButton size="lg" title={opening ? 'Đang mở ca...' : 'Xác Nhận Mở Ca Thu Ngân →'} loading={opening} onPress={handleOpen} style={{ marginTop: 8 }} />
          </View>
        </View>
      ))}

      {activeTab === 'HISTORY' && (
        <WCard>
          <TableCardHeader icon="time-outline" title="Lịch sử đối soát ca thu ngân" count={shownHistory.length} onRefresh={loadHistory} loading={loadingHistory}>
            <SearchField label="Tìm ca thu ngân" placeholder="Tìm theo thu ngân, người nhận bàn giao..." value={historySearch} onChangeText={setHistorySearch} />
            <SelectField ariaLabel="Lọc trạng thái ca" icon="funnel-outline" value={historyStatus} onChange={setHistoryStatus} options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'OPEN', label: 'Đang mở' }, { value: 'CLOSED', label: 'Đã đóng' }]} />
          </TableCardHeader>
          {loadingHistory ? <LoadingCard /> : shownHistory.length === 0 ? <EmptyState icon="file-tray-outline">{history.length === 0 ? 'Chưa có ca thu ngân nào được lưu lại trong lịch sử.' : 'Không có ca thu ngân nào khớp với bộ lọc.'}</EmptyState> : (
            <>
              <RowList>
                {histPager.rows.map((sh, i) => {
                  const opCash = Number(sh.openingCash || 0);
                  const theo = opCash + Number(sh.totalCashRevenue || 0);
                  const act = sh.closingCashActual != null ? Number(sh.closingCashActual) : null;
                  const dv = act != null ? act - theo : 0;
                  const open = sh.status === 'OPEN';
                  return (
                    <RowCard key={sh.cashierShiftId ?? i} onPress={() => setSelectedHistory(sh)}
                      header={<View><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 13 }}>{sh.accountFullName || 'Lễ tân'}</AppText>{!!sh.accountRole && <AppText style={s.hint}>{roleLabel(sh.accountRole, sh.accountRole)}</AppText>}</View>}
                      lines={[
                        { label: 'Thời gian trực', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, textAlign: 'right' }}>{formatDateTime(sh.startTime)}</AppText><AppText style={s.hint}>➔ {sh.endTime ? formatDateTime(sh.endTime) : 'Đang hoạt động'}</AppText></View> },
                        { label: 'Tiền đầu ca', value: formatVND(opCash) },
                        { label: 'Doanh thu ca', value: <View style={{ alignItems: 'flex-end' }}><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.primary }}>{formatVND(sh.totalRevenue || 0)}</AppText><AppText style={s.hint}>{sh.transactionCount || 0} GD</AppText></View> },
                        { label: 'Tiền bàn giao', value: act != null ? formatVND(act) : '—' },
                        { label: 'Chênh lệch', value: act == null ? '—' : dv === 0 ? <Badge tone="success">Khớp 100%</Badge> : dv > 0 ? <Badge tone="info">{`+${formatVND(dv)}`}</Badge> : <Badge tone="error">{`-${formatVND(Math.abs(dv))}`}</Badge> },
                        { label: 'Bàn giao cho', value: sh.receivedByFullName || '—' },
                        { label: 'Trạng thái', value: <Badge tone={open ? 'success' : 'muted'}>{open ? 'ĐANG MỞ' : 'ĐÃ ĐÓNG'}</Badge> },
                      ]} />
                  );
                })}
              </RowList>
              <Pager {...histPager} />
            </>
          )}
        </WCard>
      )}

      {/* close shift */}
      <WModal isOpen={closeOpen} onClose={() => setCloseOpen(false)} title="Đối Soát Doanh Thu & Đóng Ca Thu Ngân" subtitle="Kiểm đếm tiền mặt và xác nhận kết thúc ca" icon="cash-outline"
        footer={<><FooterBtn><WButton size="sm" variant="outline" title="Hủy" onPress={() => setCloseOpen(false)} /></FooterBtn><FooterBtn><WButton size="sm" variant="danger" title={closing ? 'Đang đóng ca...' : 'Xác nhận Đóng Ca'} disabled={closing} onPress={handleClose} /></FooterBtn></>}>
        <View style={s.sumBox}>
          <SumRow label="Tiền mặt bàn giao đầu ca (Float):" value={formatVND(openingCash)} />
          <SumRow label="Tiền mặt thu thêm trong ca:" value={`+${formatVND(totalCashRevenue)}`} color={COLORS.success} />
          <View style={{ height: 1, backgroundColor: COLORS.border, marginVertical: 8 }} />
          <View style={s.between}><AppText style={{ flex: 1, fontFamily: FONTS.family.bodyBold, fontSize: 14 }}>Tiền mặt lý thuyết trong két cần bàn giao:</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 14, color: COLORS.primary }}>{formatVND(totalPhysicalFund)}</AppText></View>
          <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: COLORS.border, gap: 4 }}>
            <SumRow small label="Doanh thu VietQR / Chuyển khoản (Đã vào NH):" value={formatVND(totalBankRevenue)} />
            <SumRow small label="Doanh thu Quẹt thẻ POS:" value={formatVND(totalCardRevenue)} />
          </View>
        </View>
        <WInput label="Tiền mặt thực tế kiểm đếm trong két (VNĐ) *" keyboardType="numeric" value={actualBalance} onChangeText={setActualBalance} />
        {!isNaN(entered) && (
          <View style={[s.diffBox, diff === 0 ? s.match : diff > 0 ? s.surplus : s.shortage]}>
            <AppText style={{ flex: 1, fontSize: 13, color: diff === 0 ? COLORS.success : diff > 0 ? COLORS.info : COLORS.error }}>{diff === 0 ? '✓ Số tiền kiểm đếm khớp hoàn toàn với lý thuyết' : diff > 0 ? '▲ Thừa tiền trong két:' : '▼ Thiếu hụt tiền trong két:'}</AppText>
            <AppText style={{ fontFamily: FONTS.family.bodyBold, color: diff === 0 ? COLORS.success : diff > 0 ? COLORS.info : COLORS.error }}>{diff === 0 ? 'Khớp 100%' : (diff > 0 ? '+' : '') + formatVND(diff)}</AppText>
          </View>
        )}
        <WInput label="Ghi chú bàn giao ca sau" multiline numberOfLines={3} placeholder="Ghi chú về chênh lệch tiền (nếu có), bàn giao két tiền lẻ, chìa khóa..." value={closeNotes} onChangeText={setCloseNotes} style={{ minHeight: 84 }} />
        <WInput label="ID Nhân viên tiếp nhận (Bàn giao cho)" keyboardType="numeric" placeholder="Nhập accountId của nhân viên ca tiếp theo (tùy chọn)" value={receivedBy} onChangeText={setReceivedBy} />
        <AppText style={[s.hint, { marginTop: -8 }]}>Nếu ca sau chưa có mặt, để trống để lưu vào lịch sử.</AppText>
      </WModal>

      {/* history detail */}
      <WModal isOpen={!!selectedHistory} onClose={() => setSelectedHistory(null)} title="Chi Tiết Ca Thu Ngân" icon="cash-outline"
        subtitle={selectedHistory ? `${selectedHistory.accountFullName || 'Thu ngân'} · ${formatDateTime(selectedHistory.startTime)} → ${selectedHistory.endTime ? formatDateTime(selectedHistory.endTime) : 'đang hoạt động'}` : undefined}
        headerExtra={selectedHistory ? <Badge tone={selectedHistory.status === 'OPEN' ? 'success' : 'muted'}>{selectedHistory.status === 'OPEN' ? 'Đang mở' : 'Đã đóng'}</Badge> : undefined}
        footer={<FooterBtn><WButton size="sm" variant="outline" title="Đóng" onPress={() => setSelectedHistory(null)} /></FooterBtn>}>
        {selectedHistory && (
          <View>
            <View style={s.grid}>
              <Cell label="Thu ngân" value={`${selectedHistory.accountFullName || ''} (${roleLabel(selectedHistory.accountRole, 'Lễ tân')})`} />
              <Cell label="Bắt đầu" value={formatDateTime(selectedHistory.startTime)} />
              <Cell label="Kết thúc" value={selectedHistory.endTime ? formatDateTime(selectedHistory.endTime) : 'Đang hoạt động'} />
              <Cell label="Tiền đầu ca" value={formatVND(selectedHistory.openingCash)} />
              <Cell label="Tổng doanh thu" value={formatVND(selectedHistory.totalRevenue || 0)} color={COLORS.primary} />
            </View>
            <AppText style={{ marginTop: 18, marginBottom: 10, fontFamily: FONTS.family.bodyBold, fontSize: 14 }}>Danh Sách Giao Dịch Trong Ca</AppText>
            <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.sm }}>
              {!selectedHistory.transactions || selectedHistory.transactions.length === 0 ? (
                <AppText style={{ padding: 24, textAlign: 'center', color: COLORS.textLight, fontSize: 13 }}>Ca này không ghi nhận giao dịch phát sinh nào.</AppText>
              ) : (
                <>
                  {detailPager.rows.map((t: any, i: number) => (
                    <TableCard key={t.paymentId ?? i} last={i === detailPager.rows.length - 1}>
                      <View style={s.between}><AppText style={{ fontFamily: FONTS.family.bodySemiBold }}>#TXN-{t.paymentId}</AppText><AppText style={{ fontFamily: FONTS.family.bodyBold, color: t.type === 'REFUND' ? COLORS.error : COLORS.success }}>{t.type === 'REFUND' ? '-' : '+'}{formatVND(t.amount)}</AppText></View>
                      <AppText style={s.line}>{t.bookingCode ? t.bookingCode : '—'} · {t.customerName || 'Khách'}</AppText>
                      <View style={s.badges}><Badge tone="muted">{t.method || '—'}</Badge></View>
                      <AppText style={s.hint}>{formatDateTime(t.paidAt)}</AppText>
                    </TableCard>
                  ))}
                  <Pager {...detailPager} />
                </>
              )}
            </View>
          </View>
        )}
      </WModal>
    </PortalPage>
  );
}

const Legend = ({ color, label, value }: { color: string; label: string; value: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <View style={{ width: 12, height: 12, borderRadius: RADIUS.sm, backgroundColor: color }} />
    <View><AppText style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>{label}</AppText><AppText style={{ fontSize: 15, color: '#fff', fontFamily: FONTS.family.bodyBold }}>{value}</AppText></View>
  </View>
);
const MethodBadge = ({ cash, bank }: { cash: boolean; bank: boolean }) => {
  const c = cash ? { bg: '#ecfdf5', fg: '#047857', icon: 'cash-outline', text: 'Tiền mặt' } : bank ? { bg: '#eff6ff', fg: '#1d4ed8', icon: 'qr-code-outline', text: 'VietQR / CK' } : { bg: '#f5f3ff', fg: '#6d28d9', icon: 'card-outline', text: 'Thẻ POS' };
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.bg }}><Ionicons name={c.icon as any} size={11} color={c.fg} /><AppText style={{ fontSize: 11, fontFamily: FONTS.family.bodySemiBold, color: c.fg }}>{c.text}</AppText></View>;
};
const Detail = ({ label, value, bold }: { label: string; value: string; bold?: boolean }) => (
  <View><AppText style={s.detailLabel}>{label}</AppText><AppText style={{ fontSize: bold ? 15 : 14, fontFamily: bold ? FONTS.family.bodyBold : FONTS.family.body, color: COLORS.text }}>{value}</AppText></View>
);
const Cell = ({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) => (
  <View style={{ width: '47%', flexGrow: 1 }}><AppText style={s.hint}>{label}</AppText><AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodySemiBold, color: color || COLORS.text }}>{value}</AppText>{sub ? <AppText style={s.hint}>{sub}</AppText> : null}</View>
);
const SumRow = ({ label, value, color, small }: { label: string; value: string; color?: string; small?: boolean }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: small ? 0 : 6 }}>
    <AppText style={{ flex: 1, color: COLORS.textLight, fontSize: small ? 12 : 13 }}>{label}</AppText>
    <AppText style={{ fontSize: small ? 12 : 13, fontFamily: small ? FONTS.family.body : FONTS.family.bodyBold, color: color || (small ? COLORS.textLight : COLORS.text) }}>{value}</AppText>
  </View>
);

const s = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, paddingHorizontal: 20, marginBottom: 24 },
  statusDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.success, shadowColor: COLORS.success, borderWidth: 5, borderColor: COLORS.successBackground, boxSizing: 'content-box' as any },
  donutTitle: { marginBottom: 14, fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.textLight },
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  strong: { fontFamily: FONTS.family.bodyBold },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  line: { marginTop: 6, fontSize: FONTS.sizes.sm, color: COLORS.text },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: RADIUS.lg, backgroundColor: 'rgba(22,101,52,0.08)', borderWidth: 1, borderColor: 'rgba(22,101,52,0.2)' },
  bannerIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.success, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 16, fontFamily: FONTS.family.headingSemiBold, color: COLORS.text },
  bannerSub: { marginTop: 2, fontSize: 13, lineHeight: 19, color: COLORS.textLight },
  hero: { padding: 22, borderRadius: RADIUS.lg, backgroundColor: COLORS.primary, overflow: 'hidden' },
  heroGlow: { position: 'absolute', top: -60, right: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.08)' },
  heroLabel: { flex: 1, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { marginTop: 6, marginBottom: 14, fontSize: 30, fontFamily: FONTS.family.bodyBold, color: '#fff' },
  bar: { height: 10, flexDirection: 'row', borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.2)' },
  detailLabel: { color: COLORS.textLight, fontSize: 13, marginBottom: 2 },
  closeFooter: { marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  open: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.xl, overflow: 'hidden' },
  openHead: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 20, backgroundColor: COLORS.primarySubtle, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  openIcon: { width: 52, height: 52, borderRadius: RADIUS.lg, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  openTitle: { fontFamily: FONTS.family.headingSemiBold, fontSize: FONTS.sizes.xl, color: COLORS.text },
  openSub: { marginTop: 2, fontSize: 13, color: COLORS.textLight },
  note: { flexDirection: 'row', gap: 10, padding: 12, marginBottom: 18, borderRadius: RADIUS.md, backgroundColor: COLORS.infoBackground },
  unit: { position: 'absolute', right: 14, top: 14, fontSize: 13, color: COLORS.textMuted },
  words: { marginTop: 8, fontSize: 13, color: COLORS.textLight },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, backgroundColor: COLORS.surface },
  sumBox: { padding: 16, marginBottom: 16, borderRadius: RADIUS.md, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  diffBox: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, padding: 12, borderRadius: RADIUS.md, marginTop: -4, marginBottom: 16 },
  match: { backgroundColor: COLORS.successBackground }, surplus: { backgroundColor: COLORS.infoBackground }, shortage: { backgroundColor: COLORS.errorBackground },
});
