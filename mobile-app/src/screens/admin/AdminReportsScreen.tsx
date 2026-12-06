// Port of web AdminReportsPage.jsx (mobile view): "Báo cáo & Thống kê".
import React, { useEffect, useMemo, useState } from 'react';
import { View, Share } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppText } from '../../components/common/AppText';
import { WButton, WCard } from '../../components/ui/WebUI';
import DateField from '../../components/ui/DateField';
import { AlertBox, CardBody, PageTitle, PortalPage, RowCard, RowList, TabGroup, TableCardHeader, TitleAction } from '../../components/ui/PortalUI';
import { ColumnChart, DeltaBadge, Donut, Kpi, KpiStrip, Legend, RankRow } from '../../components/ui/OverviewParts';
import { apiCall, formatDate, formatVND } from '../../services/portalApi';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const DONUT_COLORS = ['#1e6b7b', '#2a9d8f', '#d97706', '#6366f1', '#dc2626', '#64748b', '#0ea5e9'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function presetRange(key: string) {
  const today = new Date(), to = iso(today);
  if (key === '7d') { const s = new Date(today); s.setDate(today.getDate() - 6); return { from: iso(s), to }; }
  if (key === 'month') return { from: iso(new Date(today.getFullYear(), today.getMonth(), 1)), to };
  if (key === 'year') return { from: iso(new Date(today.getFullYear(), 0, 1)), to };
  const s = new Date(today); s.setDate(today.getDate() - 29); return { from: iso(s), to };
}
const compact = (value: any) => {
  const n = Number(value || 0), abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)} tỷ`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)} tr`;
  if (abs >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(Math.round(n));
};
const csvCell = (v: any) => { let t = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; if (/[",\n\r]/.test(t)) t = `"${t.replace(/"/g, '""')}"`; return t; };
const PRESETS = [{ key: '7d', label: '7 ngày qua' }, { key: '30d', label: '30 ngày qua' }, { key: 'month', label: 'Tháng này' }, { key: 'year', label: 'Năm nay' }];
const Sub = ({ children }: { children: React.ReactNode }) => <AppText style={{ fontSize: 12, lineHeight: 17, color: COLORS.textLight }}>{children as any}</AppText>;
const B = ({ children }: { children: React.ReactNode }) => <AppText style={{ fontSize: 12, fontFamily: FONTS.family.bodyBold, color: COLORS.text }}>{children as any}</AppText>;
const Empty = ({ children }: { children: string }) => <AppText style={{ paddingVertical: 28, paddingHorizontal: 16, textAlign: 'center', fontSize: 13, color: COLORS.textMuted }}>{children}</AppText>;

export default function AdminReportsScreen() {
  const nav = useNavigation<any>();
  const initial = useMemo(() => presetRange('30d'), []);
  const [activePreset, setActivePreset] = useState('30d');
  const [fromInput, setFromInput] = useState(initial.from);
  const [toInput, setToInput] = useState(initial.to);
  const [applied, setApplied] = useState(initial);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chartMode, setChartMode] = useState<'cash' | 'invoiced'>('cash');
  const [donutTab, setDonutTab] = useState<'payment' | 'status'>('payment');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    apiCall(`/api/admin/reports/summary?from=${applied.from}&to=${applied.to}`, { silentError: true })
      .then((res) => { if (!active) return; if (res?.success) { setReport(res.data); setError(''); } else { setReport(null); setError(res?.message || 'Không thể tải dữ liệu báo cáo.'); } })
      .catch((e) => { if (!active) return; setReport(null); setError(e.message || 'Không thể tải dữ liệu báo cáo.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applied, reloadKey]);

  const handlePreset = (key: string) => { const n = presetRange(key); setActivePreset(key); setFromInput(n.from); setToInput(n.to); setLoading(true); setError(''); setApplied(n); };
  const refresh = () => { setLoading(true); setError(''); setReloadKey((k) => k + 1); };
  const applyCustom = () => {
    if (!fromInput || !toInput) { setError('Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.'); return; }
    if (fromInput > toInput) { setError('Ngày bắt đầu không được sau ngày kết thúc.'); return; }
    setActivePreset('custom'); setLoading(true); setError(''); setApplied({ from: fromInput, to: toInput });
  };

  const kpis = report?.kpis, ops = report?.operations;
  const gran = report?.granularity === 'DAY' ? 'ngày' : 'tháng';
  const series: any[] = report?.revenueSeries || [];
  const maxRoomType = (report?.topRoomTypes || []).reduce((m: number, i: any) => Math.max(m, Number(i.estimatedRoomRevenue || 0)), 0) || 1;
  const maxService = (report?.topServices || []).reduce((m: number, i: any) => Math.max(m, Number(i.totalRevenue || 0)), 0) || 1;
  const sourcesText = useMemo(() => {
    const src = report?.bookingSources || [];
    if (!src.length) return 'Chưa có đơn trong kỳ';
    return src.map((x: any) => `${x.code === 'ONLINE' ? 'Online' : x.code === 'WALK_IN' ? 'Walk-in' : x.label}: ${x.count}`).join(' · ');
  }, [report]);

  const exportCsv = async () => {
    if (!report) return;
    const k = report.kpis;
    const lines: any[][] = [
      ['BÁO CÁO & THỐNG KÊ KHÁCH SẠN AZURE BAY'], ['Kỳ báo cáo', `${report.fromDate} đến ${report.toDate}`, 'So sánh kỳ trước', `${report.previousFromDate} đến ${report.previousToDate}`], [],
      ['TỔNG QUAN CHỈ SỐ (KPI)', 'Giá trị'], ['Thực thu ròng (VND)', k.netCashRevenue], ['Tổng thu gộp (VND)', k.grossCashInflow], ['Tổng hoàn tiền (VND)', k.totalRefund], ['Doanh thu hóa đơn (VND)', k.invoicedRevenue],
      ['Tiền phòng trên hóa đơn (VND)', k.roomChargeTotal], ['Tiền dịch vụ trên hóa đơn (VND)', k.serviceChargeTotal], ['Giảm giá Voucher (VND)', k.voucherDiscountTotal], ['Giảm giá Loyalty (VND)', k.loyaltyDiscountTotal],
      ['Công suất phòng (%)', k.occupancyRatePct], ['Số đêm phòng đã bán', k.soldRoomNights], ['Tổng đêm phòng khả dụng', k.availableRoomNights], ['ADR - Giá phòng TB/đêm (VND)', k.adr], ['RevPAR (VND)', k.revPar],
      ['Tổng lượt đặt phòng', k.totalBookings], ['Số đơn hủy', k.canceledBookings], ['Tỷ lệ hủy (%)', k.cancellationRatePct], [],
      ['CHI TIẾT DOANH THU THEO THỜI GIAN'], ['Kỳ', 'Nhãn', 'Thực thu ròng (VND)', 'Hoàn tiền (VND)', 'Tiền phòng HĐ (VND)', 'Dịch vụ HĐ (VND)', 'Tổng HĐ (VND)', 'Số đơn đặt'],
      ...series.map((r) => [r.bucketKey, r.label, r.netCash, r.refund, r.roomRevenue, r.serviceRevenue, r.invoicedTotal, r.bookingCount]),
    ];
    try { await Share.share({ title: `azure-bay-report-${report.fromDate}-to-${report.toDate}.csv`, message: lines.map((c) => c.map(csvCell).join(',')).join('\r\n') }); } catch { /* dismissed */ }
  };
  const printReport = async () => {
    if (!report) return;
    const k = report.kpis;
    try { await Share.share({ title: 'Báo cáo Azure Bay', message: `BÁO CÁO & THỐNG KÊ AZURE BAY\n${formatDate(report.fromDate)} – ${formatDate(report.toDate)}\n\nThực thu ròng: ${formatVND(k.netCashRevenue)}\nCông suất phòng: ${Number(k.occupancyRatePct || 0).toFixed(1)}%\nLượt đặt phòng: ${k.totalBookings}\nDoanh thu hóa đơn: ${formatVND(k.invoicedRevenue)}` }); } catch { /* dismissed */ }
  };

  const columns = series.map((pt) => ({
    key: pt.bucketKey, top: pt.label,
    parts: chartMode === 'cash' ? [{ name: 'Thực thu ròng', value: Math.max(Number(pt.netCash || 0), 0), color: '#1e6b7b' }]
      : [{ name: 'Tiền phòng', value: Math.max(Number(pt.roomRevenue || 0), 0), color: '#1e6b7b' }, { name: 'Dịch vụ', value: Math.max(Number(pt.serviceRevenue || 0), 0), color: '#2a9d8f' }],
  }));
  const OpsTile = ({ icon, title, main, children }: { icon: string; title: string; main: string; children: React.ReactNode }) => (
    <View style={{ padding: 16, gap: 6, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md, backgroundColor: COLORS.background }}>
      <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, color: COLORS.text }}>{title}</AppText>
      <AppText style={{ fontFamily: FONTS.family.bodyBold, fontSize: 21.6, color: COLORS.primaryDark }}>{main}</AppText>
      {children}
    </View>
  );
  const opsSub = (o: any) => <Sub>{`Hoàn thành: ${Number(o.completionRatePct || 0).toFixed(1)}% · Đang mở: ${o.pendingOrActive}\nTB xử lý: ${o.avgResolutionMinutes != null ? `${o.avgResolutionMinutes} phút` : 'Chưa có dữ liệu'}`}</Sub>;
  const donutItems = donutTab === 'payment' ? report?.paymentMethods : report?.bookingStatuses;

  return (
    <PortalPage onRefresh={refresh} refreshing={loading}>
      <PageTitle title="Báo cáo & Thống kê" subtitle="Tổng hợp thực thu dòng tiền, công suất phòng, cơ cấu doanh thu và hiệu suất vận hành theo kỳ.">
        <TitleAction icon="grid-outline" title="Tổng quan" onPress={() => nav.navigate('AdminOverview')} />
        <TitleAction variant="outline" icon="print-outline" title="In báo cáo" disabled={!report || loading} onPress={printReport} />
        <TitleAction variant="outline" icon="download-outline" title="Xuất CSV (Excel)" disabled={!report || loading} onPress={exportCsv} />
      </PageTitle>

      <View style={{ gap: 24 }}>
        <WCard>
          <TableCardHeader icon="calendar-outline" title="Kỳ báo cáo" onRefresh={refresh} loading={loading}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS.map((p) => <WButton key={p.key} size="sm" fullWidth={false} variant={activePreset === p.key ? 'primary' : 'outline'} title={p.label} onPress={() => handlePreset(p.key)} style={{ flexGrow: 1, flexBasis: '47%', minWidth: 0 }} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}><DateField ariaLabel="Từ ngày" placeholder="Từ ngày" value={fromInput} max={toInput || undefined} onChange={setFromInput} /></View>
              <View style={{ flex: 1, minWidth: 0 }}><DateField ariaLabel="Đến ngày" placeholder="Đến ngày" value={toInput} min={fromInput || undefined} onChange={setToInput} /></View>
            </View>
            <WButton size="sm" variant="outline" title="Áp dụng" onPress={applyCustom} disabled={loading} />
          </TableCardHeader>
          {report ? (
            <View style={{ paddingVertical: 10, paddingHorizontal: 16, backgroundColor: COLORS.background, borderTopWidth: 1, borderTopColor: COLORS.borderLight }}>
              <Sub>{`Từ `}<B>{formatDate(report.fromDate)}</B>{` đến `}<B>{formatDate(report.toDate)}</B>{` (${report.periodDays} ngày, gom theo `}<B>{gran}</B>{`) · So sánh với kỳ trước: ${formatDate(report.previousFromDate)} – ${formatDate(report.previousToDate)}`}</Sub>
            </View>
          ) : null}
        </WCard>

        {error ? <AlertBox tone="error" icon="warning">{error}</AlertBox> : null}
        {loading ? <WCard><Empty>Đang tổng hợp dữ liệu báo cáo…</Empty></WCard> : null}

        {!loading && report && kpis ? (
          <>
            <KpiStrip>
              <Kpi label="Thực thu ròng" right={<DeltaBadge value={kpis.netCashRevenueChangePct} />} value={formatVND(kpis.netCashRevenue)} sub={`Thu gộp: ${formatVND(kpis.grossCashInflow)} · Hoàn tiền: ${formatVND(kpis.totalRefund)}`} />
              <Kpi label="Công suất phòng" right={<DeltaBadge value={kpis.occupancyRateChangePts} unit=" điểm %" />} value={`${Number(kpis.occupancyRatePct || 0).toFixed(1)}%`} sub={`${kpis.soldRoomNights}/${kpis.availableRoomNights} đêm (${kpis.activeRoomCount} phòng) · ADR ${compact(kpis.adr)} · RevPAR ${compact(kpis.revPar)}`} />
              <Kpi label="Lượt đặt phòng" right={<DeltaBadge value={kpis.totalBookingsChangePct} />} value={kpis.totalBookings} sub={`Hủy: ${kpis.canceledBookings} (${Number(kpis.cancellationRatePct || 0).toFixed(1)}%) · ${sourcesText}`} />
              <Kpi label="Hóa đơn & Giảm giá" right={<DeltaBadge value={kpis.totalDiscountChangePct} />} value={formatVND(kpis.invoicedRevenue)} sub={`Phòng: ${compact(kpis.roomChargeTotal)} · DV: ${compact(kpis.serviceChargeTotal)} · Giảm giá: ${compact(kpis.totalDiscount)} (Voucher ${compact(kpis.voucherDiscountTotal)} / Loyalty ${compact(kpis.loyaltyDiscountTotal)})`} />
            </KpiStrip>

            <WCard>
              <TableCardHeader icon="stats-chart-outline" title={`Biểu đồ doanh thu theo ${gran}`} subtitle={chartMode === 'cash' ? 'Tính theo ngày ghi nhận thanh toán (đã trừ giao dịch hoàn tiền)' : 'Tính theo ngày xuất hóa đơn (loại trừ hóa đơn đã hủy)'}
                actions={<View style={{ flexBasis: '100%' }}><TabGroup value={chartMode} onChange={(v) => setChartMode(v as any)} tabs={[{ value: 'cash', label: 'Thực thu ròng' }, { value: 'invoiced', label: 'Phòng & Dịch vụ' }]} /></View>} />
              <CardBody>
                {series.length === 0 ? <Empty>Chưa có dữ liệu doanh thu trong khoảng thời gian đã chọn.</Empty> : (
                  <>
                    <ColumnChart columns={columns} height={260} minWidth={480} showValues={false} format={compact}
                      renderSummary={(sel) => {
                        const pt = sel != null ? series[sel] : null;
                        if (!pt) return <AppText style={{ fontSize: 12, color: COLORS.textLight }}>Chạm vào từng cột để xem chi tiết thực thu, tiền phòng, dịch vụ và số lượt đặt phòng.</AppText>;
                        return (<><Sub>Kỳ: <B>{pt.label}</B></Sub><Sub>Thực thu ròng: <B>{formatVND(pt.netCash)}</B></Sub><Sub>Tiền phòng: <B>{formatVND(pt.roomRevenue)}</B></Sub><Sub>Dịch vụ: <B>{formatVND(pt.serviceRevenue)}</B></Sub><Sub>Đơn mới: <B>{pt.bookingCount}</B></Sub></>);
                      }} />
                    <Legend items={chartMode === 'cash' ? [{ label: 'Thực thu ròng (đã trừ hoàn tiền)', color: '#1e6b7b' }] : [{ label: 'Doanh thu tiền phòng', color: '#1e6b7b' }, { label: 'Doanh thu dịch vụ', color: '#2a9d8f' }]} />
                  </>
                )}
              </CardBody>
            </WCard>

            <WCard>
              <TableCardHeader icon="pie-chart-outline" title={donutTab === 'payment' ? 'Phương thức thanh toán' : 'Trạng thái đặt phòng'} subtitle={donutTab === 'payment' ? 'Tỷ trọng theo tổng tiền thu gộp' : 'Phân bố các đơn tạo trong kỳ'}
                actions={<View style={{ flexBasis: '100%' }}><TabGroup value={donutTab} onChange={(v) => setDonutTab(v as any)} tabs={[{ value: 'payment', label: 'Thanh toán' }, { value: 'status', label: 'Đặt phòng' }]} /></View>} />
              <CardBody>
                {!donutItems || donutItems.length === 0 ? <Empty>Chưa có dữ liệu trong khoảng thời gian này.</Empty> : (
                  <Donut centerLabel={donutTab === 'payment' ? 'Tổng thu' : 'Tổng đơn'} centerValue={donutTab === 'payment' ? compact(kpis.grossCashInflow) : String(kpis.totalBookings)}
                    format={donutTab === 'payment' ? formatVND : (v) => `${v} đơn`}
                    segments={donutItems.map((it: any, i: number) => ({ label: it.label, value: Number(donutTab === 'payment' ? it.inflowAmount : it.count) || 0, color: DONUT_COLORS[i % DONUT_COLORS.length], pct: Number(it.sharePct || 0) }))}
                    pctOf={(sg) => sg.pct ?? 0} />
                )}
              </CardBody>
            </WCard>

            <WCard>
              <TableCardHeader icon="business-outline" title="Hiệu quả theo hạng phòng" subtitle="Theo số đêm phòng thực bán nằm trong kỳ" />
              <CardBody>
                {(report.topRoomTypes || []).length === 0 ? <Empty>Chưa có đêm phòng nào được bán trong kỳ.</Empty> : (
                  <View style={{ gap: 14 }}>
                    {report.topRoomTypes.map((rt: any) => <RankRow key={rt.roomTypeId ?? rt.typeName} name={rt.typeName} pct={(Number(rt.estimatedRoomRevenue || 0) / maxRoomType) * 100}
                      meta={<>{`${rt.soldNights} đêm · ${rt.bookingCount} đơn · `}<B>{formatVND(rt.estimatedRoomRevenue)}</B>{` (${Number(rt.sharePct || 0).toFixed(1)}%)`}</>} />)}
                  </View>
                )}
              </CardBody>
            </WCard>

            <WCard>
              <TableCardHeader icon="cafe-outline" title="Top dịch vụ phát sinh" subtitle="Tổng hợp từ lịch sử sử dụng dịch vụ (loại trừ đơn hủy)" />
              <CardBody>
                {(report.topServices || []).length === 0 ? <Empty>Chưa có dịch vụ nào được sử dụng trong kỳ.</Empty> : (
                  <View style={{ gap: 14 }}>
                    {report.topServices.slice(0, 8).map((sv: any) => <RankRow key={sv.serviceId ?? sv.serviceName} name={sv.serviceName} sub={`(${sv.categoryName})`} color="#2a9d8f" pct={(Number(sv.totalRevenue || 0) / maxService) * 100}
                      meta={<>{`${sv.usageCount} lượt (SL ${sv.totalQuantity}) · `}<B>{formatVND(sv.totalRevenue)}</B></>} />)}
                  </View>
                )}
              </CardBody>
            </WCard>

            {ops ? (
              <WCard>
                <TableCardHeader icon="pulse-outline" title="Vận hành nội bộ & Đối soát ca thu ngân" subtitle="Tỷ lệ hoàn thành, thời gian xử lý trung bình và độ khớp tiền mặt cuối ca" />
                <CardBody style={{ gap: 16 }}>
                  <OpsTile icon="sparkles-outline" title="Buồng phòng" main={`${ops.cleaning.completed}/${ops.cleaning.total}`}>{opsSub(ops.cleaning)}</OpsTile>
                  <OpsTile icon="construct-outline" title="Bảo trì thiết bị" main={`${ops.maintenance.completed}/${ops.maintenance.total}`}>{opsSub(ops.maintenance)}</OpsTile>
                  <OpsTile icon="notifications-outline" title="Yêu cầu dịch vụ" main={`${ops.serviceRequests.completed}/${ops.serviceRequests.total}`}>{opsSub(ops.serviceRequests)}</OpsTile>
                  <OpsTile icon="cash-outline" title="Ca thu ngân" main={`${ops.cashierShifts.closedShifts}/${ops.cashierShifts.totalShifts} đã chốt`}>
                    <Sub>{`Đang mở: ${ops.cashierShifts.openShifts} · Ca lệch két: ${ops.cashierShifts.shiftsWithDiscrepancy}`}</Sub>
                    <Sub>Tổng lệch tiền mặt: <B>{formatVND(ops.cashierShifts.totalDiscrepancy)}</B></Sub>
                  </OpsTile>
                </CardBody>
              </WCard>
            ) : null}

            <WCard>
              <TableCardHeader icon="grid-outline" title={`Bảng chi tiết doanh thu theo ${gran}`} subtitle="Hiển thị toàn bộ các mốc thời gian trong kỳ để đối chiếu khi xuất CSV" />
              <RowList>
                {series.map((r) => (
                  <RowCard key={r.bucketKey} header={r.label} lines={[
                    { label: 'Thực thu ròng', value: formatVND(r.netCash) }, { label: 'Hoàn tiền', value: formatVND(r.refund) }, { label: 'Tiền phòng (HĐ)', value: formatVND(r.roomRevenue) },
                    { label: 'Dịch vụ (HĐ)', value: formatVND(r.serviceRevenue) }, { label: 'Tổng hóa đơn', value: <AppText style={{ fontSize: 13, fontFamily: FONTS.family.bodyBold, textAlign: 'right' }}>{formatVND(r.invoicedTotal)}</AppText> }, { label: 'Đơn mới', value: String(r.bookingCount) },
                  ]} />
                ))}
              </RowList>
            </WCard>
          </>
        ) : null}
      </View>
    </PortalPage>
  );
}
