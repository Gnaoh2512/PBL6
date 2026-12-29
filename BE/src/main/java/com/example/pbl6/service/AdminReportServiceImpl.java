package com.example.pbl6.service;

import com.example.pbl6.dto.report.AdminReportSummaryResponse;
import com.example.pbl6.dto.report.AdminReportSummaryResponse.*;
import com.example.pbl6.entity.*;
import com.example.pbl6.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
public class AdminReportServiceImpl implements AdminReportService {

    private static final int DEFAULT_PERIOD_DAYS = 30;
    private static final int MAX_PERIOD_DAYS = 366;
    private static final int DAILY_GRANULARITY_THRESHOLD_DAYS = 31;
    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final DateTimeFormatter DAY_LABEL_FMT = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter MONTH_LABEL_FMT = DateTimeFormatter.ofPattern("MM/yyyy");
    private static final DateTimeFormatter MONTH_KEY_FMT = DateTimeFormatter.ofPattern("yyyy-MM");

    private final PaymentRepository paymentRepository;
    private final InvoiceRepository invoiceRepository;
    private final BookingRepository bookingRepository;
    private final BookingRoomRepository bookingRoomRepository;
    private final RoomRepository roomRepository;
    private final ServiceUsageRepository serviceUsageRepository;
    private final RoomCleaningRequestRepository cleaningRepository;
    private final MaintenanceRequestRepository maintenanceRepository;
    private final ServiceRequestRepository serviceRequestRepository;
    private final CashierShiftRepository cashierShiftRepository;

    @Override
    @Transactional(readOnly = true)
    public AdminReportSummaryResponse getSummaryReport(LocalDate from, LocalDate to) {
        LocalDate effectiveTo = to != null ? to : LocalDate.now();
        LocalDate effectiveFrom = from != null ? from : effectiveTo.minusDays(DEFAULT_PERIOD_DAYS - 1L);

        if (effectiveFrom.isAfter(effectiveTo)) {
            throw new IllegalArgumentException("Ngày bắt đầu không được sau ngày kết thúc");
        }

        long periodDays = ChronoUnit.DAYS.between(effectiveFrom, effectiveTo) + 1;
        if (periodDays > MAX_PERIOD_DAYS) {
            throw new IllegalArgumentException("Khoảng thời gian báo cáo tối đa là " + MAX_PERIOD_DAYS + " ngày");
        }

        LocalDate prevTo = effectiveFrom.minusDays(1);
        LocalDate prevFrom = prevTo.minusDays(periodDays - 1);

        LocalDateTime startDt = effectiveFrom.atStartOfDay();
        LocalDateTime endDt = effectiveTo.plusDays(1).atStartOfDay();
        LocalDateTime prevStartDt = prevFrom.atStartOfDay();
        LocalDateTime prevEndDt = prevTo.plusDays(1).atStartOfDay();

        boolean dailyGranularity = periodDays <= DAILY_GRANULARITY_THRESHOLD_DAYS;
        String granularity = dailyGranularity ? "DAY" : "MONTH";

        // Current period data
        List<Payment> payments = paymentRepository.findByPaidAtRange(startDt, endDt);
        List<Invoice> invoices = invoiceRepository.findByIssuedAtRange(startDt, endDt);
        List<Booking> bookings = bookingRepository.findByCreatedAtRange(startDt, endDt);
        List<BookingRoom> overlappingRooms = bookingRoomRepository
                .findConfirmedOverlappingBookingRooms(effectiveFrom, effectiveTo.plusDays(1));
        List<Room> allRooms = roomRepository.findAll();
        List<ServiceUsage> serviceUsages = serviceUsageRepository.findByUsedAtRangeWithService(startDt, endDt);

        // Previous period data for period-over-period comparisons
        List<Payment> prevPayments = paymentRepository.findByPaidAtRange(prevStartDt, prevEndDt);
        List<Invoice> prevInvoices = invoiceRepository.findByIssuedAtRange(prevStartDt, prevEndDt);
        List<Booking> prevBookings = bookingRepository.findByCreatedAtRange(prevStartDt, prevEndDt);
        List<BookingRoom> prevOverlappingRooms = bookingRoomRepository
                .findConfirmedOverlappingBookingRooms(prevFrom, prevTo.plusDays(1));

        // Operations data
        List<RoomCleaningRequest> cleanings = cleaningRepository.findByRequestedAtRange(startDt, endDt);
        List<MaintenanceRequest> maintenances = maintenanceRepository.findByReportedAtRange(startDt, endDt);
        List<ServiceRequest> serviceRequests = serviceRequestRepository.findByRequestedAtRange(startDt, endDt);
        List<CashierShift> cashierShifts = cashierShiftRepository.findByStartTimeRange(startDt, endDt);

        int activeRoomCount = (int) allRooms.stream()
                .filter(r -> {
                    if (r.getStatus() == null) return true;
                    String st = r.getStatus().trim().toUpperCase();
                    return !"OUT_OF_SERVICE".equals(st) && !"MAINTENANCE".equals(st);
                })
                .count();
        long availableRoomNights = (long) activeRoomCount * periodDays;

        // 1. Financial metrics — Cashflow (Payments)
        CashflowTotals currentCash = summarizePayments(payments);
        CashflowTotals prevCash = summarizePayments(prevPayments);

        // 2. Financial metrics — Invoices (exclude CANCELED)
        InvoiceTotals currentInvoice = summarizeInvoices(invoices);
        InvoiceTotals prevInvoice = summarizeInvoices(prevInvoices);

        // 3. Occupancy, ADR, RevPAR & Top Room Types
        OccupancyTotals currentOccupancy = summarizeOccupancy(overlappingRooms, effectiveFrom, effectiveTo.plusDays(1));
        OccupancyTotals prevOccupancy = summarizeOccupancy(prevOverlappingRooms, prevFrom, prevTo.plusDays(1));

        BigDecimal occupancyRatePct = ratioPct(currentOccupancy.soldNights, availableRoomNights);
        BigDecimal prevOccupancyRatePct = ratioPct(prevOccupancy.soldNights, availableRoomNights);
        BigDecimal occupancyRateChangePts = occupancyRatePct.subtract(prevOccupancyRatePct).setScale(1, RoundingMode.HALF_UP);

        BigDecimal adr = currentOccupancy.soldNights > 0
                ? currentOccupancy.estimatedRoomRevenue.divide(BigDecimal.valueOf(currentOccupancy.soldNights), 0, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal revPar = availableRoomNights > 0
                ? currentOccupancy.estimatedRoomRevenue.divide(BigDecimal.valueOf(availableRoomNights), 0, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        // 4. Bookings, cancellation rate, status & source breakdown
        long totalBookings = bookings.size();
        long prevTotalBookings = prevBookings.size();
        long canceledBookings = bookings.stream()
                .filter(b -> isCanceledStatus(b.getStatus()))
                .count();
        BigDecimal cancellationRatePct = ratioPct(canceledBookings, totalBookings);

        KpiMetrics kpis = KpiMetrics.builder()
                .netCashRevenue(currentCash.netCash)
                .grossCashInflow(currentCash.grossInflow)
                .totalRefund(currentCash.refund)
                .netCashRevenueChangePct(percentChange(currentCash.netCash, prevCash.netCash))
                .invoicedRevenue(currentInvoice.totalAmount)
                .roomChargeTotal(currentInvoice.roomCharge)
                .serviceChargeTotal(currentInvoice.serviceCharge)
                .taxTotal(currentInvoice.taxAmount)
                .voucherDiscountTotal(currentInvoice.voucherDiscount)
                .loyaltyDiscountTotal(currentInvoice.loyaltyDiscount)
                .totalDiscount(currentInvoice.totalDiscount())
                .totalDiscountChangePct(percentChange(currentInvoice.totalDiscount(), prevInvoice.totalDiscount()))
                .totalBookings(totalBookings)
                .totalBookingsChangePct(percentChange(BigDecimal.valueOf(totalBookings), BigDecimal.valueOf(prevTotalBookings)))
                .canceledBookings(canceledBookings)
                .cancellationRatePct(cancellationRatePct)
                .activeRoomCount(activeRoomCount)
                .soldRoomNights(currentOccupancy.soldNights)
                .availableRoomNights(availableRoomNights)
                .occupancyRatePct(occupancyRatePct)
                .occupancyRateChangePts(occupancyRateChangePts)
                .adr(adr)
                .revPar(revPar)
                .build();

        List<RevenueSeriesPoint> series = buildRevenueSeries(
                effectiveFrom, effectiveTo, dailyGranularity, payments, invoices, bookings);
        List<PaymentMethodBreakdown> paymentMethods = buildPaymentMethodBreakdown(payments, currentCash.grossInflow);
        List<StatusCountItem> bookingStatuses = buildBookingStatusBreakdown(bookings);
        List<StatusCountItem> bookingSources = buildBookingSourceBreakdown(bookings);
        List<RoomTypeReportItem> topRoomTypes = buildTopRoomTypes(currentOccupancy);
        List<ServiceReportItem> topServices = buildTopServices(serviceUsages);
        OperationsSummary operations = buildOperationsSummary(cleanings, maintenances, serviceRequests, cashierShifts);

        return AdminReportSummaryResponse.builder()
                .fromDate(effectiveFrom)
                .toDate(effectiveTo)
                .previousFromDate(prevFrom)
                .previousToDate(prevTo)
                .periodDays(periodDays)
                .granularity(granularity)
                .kpis(kpis)
                .revenueSeries(series)
                .paymentMethods(paymentMethods)
                .bookingStatuses(bookingStatuses)
                .bookingSources(bookingSources)
                .topRoomTypes(topRoomTypes)
                .topServices(topServices)
                .operations(operations)
                .build();
    }

    private CashflowTotals summarizePayments(List<Payment> payments) {
        BigDecimal inflow = BigDecimal.ZERO;
        BigDecimal refund = BigDecimal.ZERO;
        for (Payment p : payments) {
            BigDecimal amount = nonNull(p.getAmount());
            if ("REFUND".equalsIgnoreCase(safeTrim(p.getType()))) {
                refund = refund.add(amount);
            } else {
                inflow = inflow.add(amount);
            }
        }
        return new CashflowTotals(inflow, refund, inflow.subtract(refund));
    }

    private InvoiceTotals summarizeInvoices(List<Invoice> invoices) {
        BigDecimal room = BigDecimal.ZERO;
        BigDecimal service = BigDecimal.ZERO;
        BigDecimal tax = BigDecimal.ZERO;
        BigDecimal voucherDiscount = BigDecimal.ZERO;
        BigDecimal loyaltyDiscount = BigDecimal.ZERO;
        BigDecimal total = BigDecimal.ZERO;

        for (Invoice inv : invoices) {
            if (!"PAID".equalsIgnoreCase(safeTrim(inv.getStatus()))) {
                continue;
            }
            room = room.add(nonNull(inv.getRoomCharge()));
            service = service.add(nonNull(inv.getServiceCharge()));
            tax = tax.add(nonNull(inv.getTaxAmount()));
            voucherDiscount = voucherDiscount.add(nonNull(inv.getDiscountAmount()));
            loyaltyDiscount = loyaltyDiscount.add(nonNull(inv.getLoyaltyDiscountAmount()));
            total = total.add(nonNull(inv.getTotalAmount()));
        }
        return new InvoiceTotals(room, service, tax, voucherDiscount, loyaltyDiscount, total);
    }

    private OccupancyTotals summarizeOccupancy(List<BookingRoom> bookingRooms, LocalDate start, LocalDate endExclusive) {
        long soldNights = 0;
        BigDecimal estimatedRoomRevenue = BigDecimal.ZERO;
        Map<Integer, RoomTypeAccumulator> byRoomType = new LinkedHashMap<>();

        for (BookingRoom br : bookingRooms) {
            if (isCanceledStatus(br.getStatus())) {
                continue;
            }
            LocalDate plannedIn = br.getPlannedCheckin();
            LocalDate plannedOut = br.getActualCheckout() != null
                    ? br.getActualCheckout().toLocalDate() : br.getPlannedCheckout();
            if (plannedIn == null || plannedOut == null || !plannedOut.isAfter(plannedIn)) {
                continue;
            }

            // Nếu phòng đã CHECKED_OUT sớm hơn ngày dự kiến, cắt theo ngày thực trả (tối thiểu 1 đêm) để không đếm trùng khi bán lại phòng
            LocalDate effectiveOut = plannedOut;
            if ("CHECKED_OUT".equalsIgnoreCase(safeTrim(br.getStatus())) && br.getActualCheckout() != null) {
                LocalDate actualOutDate = br.getActualCheckout().toLocalDate();
                if (actualOutDate.isBefore(plannedOut)) {
                    effectiveOut = actualOutDate.isAfter(plannedIn) ? actualOutDate : plannedIn.plusDays(1);
                }
            }

            LocalDate overlapStart = plannedIn.isAfter(start) ? plannedIn : start;
            LocalDate overlapEnd = effectiveOut.isBefore(endExclusive) ? effectiveOut : endExclusive;
            long nights = ChronoUnit.DAYS.between(overlapStart, overlapEnd);
            if (nights <= 0) {
                continue;
            }

            RoomType rt = br.getRoom() != null ? br.getRoom().getRoomType() : null;
            BigDecimal nightlyRate = br.getPriceApplied() != null
                    ? br.getPriceApplied()
                    : (rt != null && rt.getBasePrice() != null ? rt.getBasePrice() : BigDecimal.ZERO);
            BigDecimal stayRevenue = nightlyRate.multiply(BigDecimal.valueOf(nights));

            soldNights += nights;
            estimatedRoomRevenue = estimatedRoomRevenue.add(stayRevenue);

            Integer rtId = rt != null ? rt.getRoomTypeId() : -1;
            String rtName = rt != null && rt.getTypeName() != null ? rt.getTypeName() : "Chưa phân loại";
            RoomTypeAccumulator acc = byRoomType.computeIfAbsent(rtId, id -> new RoomTypeAccumulator(rtId, rtName));
            acc.soldNights += nights;
            acc.estimatedRevenue = acc.estimatedRevenue.add(stayRevenue);
            if (br.getBooking() != null && br.getBooking().getBookingId() != null) {
                acc.bookingIds.add(br.getBooking().getBookingId());
            }
        }
        return new OccupancyTotals(soldNights, estimatedRoomRevenue, byRoomType);
    }

    private List<RevenueSeriesPoint> buildRevenueSeries(LocalDate from,
                                                        LocalDate to,
                                                        boolean daily,
                                                        List<Payment> payments,
                                                        List<Invoice> invoices,
                                                        List<Booking> bookings) {
        Map<String, SeriesBucket> buckets = new LinkedHashMap<>();
        if (daily) {
            for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
                String key = d.toString();
                buckets.put(key, new SeriesBucket(key, d.format(DAY_LABEL_FMT)));
            }
        } else {
            YearMonth startYm = YearMonth.from(from);
            YearMonth endYm = YearMonth.from(to);
            for (YearMonth ym = startYm; !ym.isAfter(endYm); ym = ym.plusMonths(1)) {
                String key = ym.format(MONTH_KEY_FMT);
                buckets.put(key, new SeriesBucket(key, ym.format(MONTH_LABEL_FMT)));
            }
        }

        for (Payment p : payments) {
            if (p.getPaidAt() == null) continue;
            SeriesBucket b = buckets.get(bucketKey(p.getPaidAt().toLocalDate(), daily));
            if (b == null) continue;
            BigDecimal amt = nonNull(p.getAmount());
            if ("REFUND".equalsIgnoreCase(safeTrim(p.getType()))) {
                b.refund = b.refund.add(amt);
                b.netCash = b.netCash.subtract(amt);
            } else {
                b.netCash = b.netCash.add(amt);
            }
        }

        for (Invoice inv : invoices) {
            if (inv.getIssuedAt() == null || !"PAID".equalsIgnoreCase(safeTrim(inv.getStatus()))) continue;
            SeriesBucket b = buckets.get(bucketKey(inv.getIssuedAt().toLocalDate(), daily));
            if (b == null) continue;
            b.roomRevenue = b.roomRevenue.add(nonNull(inv.getRoomCharge()));
            b.serviceRevenue = b.serviceRevenue.add(nonNull(inv.getServiceCharge()));
            b.invoicedTotal = b.invoicedTotal.add(nonNull(inv.getTotalAmount()));
        }

        for (Booking bk : bookings) {
            if (bk.getCreatedAt() == null) continue;
            SeriesBucket b = buckets.get(bucketKey(bk.getCreatedAt().toLocalDate(), daily));
            if (b != null) {
                b.bookingCount++;
            }
        }

        List<RevenueSeriesPoint> result = new ArrayList<>(buckets.size());
        for (SeriesBucket b : buckets.values()) {
            result.add(RevenueSeriesPoint.builder()
                    .bucketKey(b.key)
                    .label(b.label)
                    .netCash(b.netCash)
                    .refund(b.refund)
                    .roomRevenue(b.roomRevenue)
                    .serviceRevenue(b.serviceRevenue)
                    .invoicedTotal(b.invoicedTotal)
                    .bookingCount(b.bookingCount)
                    .build());
        }
        return result;
    }

    private List<PaymentMethodBreakdown> buildPaymentMethodBreakdown(List<Payment> payments, BigDecimal totalInflow) {
        Map<String, PaymentMethodAccumulator> map = new LinkedHashMap<>();
        map.put("CASH", new PaymentMethodAccumulator("CASH", "Tiền mặt"));
        map.put("VIETQR", new PaymentMethodAccumulator("VIETQR", "VietQR"));
        map.put("BANK_TRANSFER", new PaymentMethodAccumulator("BANK_TRANSFER", "Chuyển khoản"));
        map.put("CARD", new PaymentMethodAccumulator("CARD", "Thẻ"));
        map.put("OTHER", new PaymentMethodAccumulator("OTHER", "Khác"));

        for (Payment p : payments) {
            String key = normalizePaymentMethod(p.getMethod());
            PaymentMethodAccumulator acc = map.get(key);
            BigDecimal amt = nonNull(p.getAmount());
            acc.transactionCount++;
            if ("REFUND".equalsIgnoreCase(safeTrim(p.getType()))) {
                acc.refundAmount = acc.refundAmount.add(amt);
            } else {
                acc.inflowAmount = acc.inflowAmount.add(amt);
            }
        }

        List<PaymentMethodBreakdown> items = new ArrayList<>();
        for (PaymentMethodAccumulator acc : map.values()) {
            if (acc.transactionCount == 0) continue;
            BigDecimal share = totalInflow.compareTo(BigDecimal.ZERO) > 0
                    ? acc.inflowAmount.multiply(HUNDRED).divide(totalInflow, 1, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;
            items.add(PaymentMethodBreakdown.builder()
                    .method(acc.method)
                    .label(acc.label)
                    .inflowAmount(acc.inflowAmount)
                    .refundAmount(acc.refundAmount)
                    .netAmount(acc.inflowAmount.subtract(acc.refundAmount))
                    .transactionCount(acc.transactionCount)
                    .sharePct(share)
                    .build());
        }
        items.sort(Comparator.comparing(PaymentMethodBreakdown::getNetAmount).reversed());
        return items;
    }

    private List<StatusCountItem> buildBookingStatusBreakdown(List<Booking> bookings) {
        long total = bookings.size();
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("CHECKED_OUT", 0L);
        counts.put("CHECKED_IN", 0L);
        counts.put("CONFIRMED", 0L);
        counts.put("PENDING_DEPOSIT", 0L);
        counts.put("CANCELED", 0L);
        counts.put("EXPIRED", 0L);
        counts.put("NO_SHOW", 0L);

        for (Booking b : bookings) {
            String raw = safeTrim(b.getStatus()).toUpperCase();
            String key = switch (raw) {
                case "CANCELLED", "CANCELED" -> "CANCELED";
                case "PENDING", "PENDING_DEPOSIT" -> "PENDING_DEPOSIT";
                case "CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "EXPIRED", "NO_SHOW" -> raw;
                default -> raw.isEmpty() ? "PENDING_DEPOSIT" : raw;
            };
            counts.merge(key, 1L, Long::sum);
        }

        List<StatusCountItem> items = new ArrayList<>();
        for (Map.Entry<String, Long> e : counts.entrySet()) {
            if (e.getValue() == 0) continue;
            items.add(StatusCountItem.builder()
                    .code(e.getKey())
                    .label(bookingStatusLabel(e.getKey()))
                    .count(e.getValue())
                    .sharePct(ratioPct(e.getValue(), total))
                    .build());
        }
        return items;
    }

    private List<StatusCountItem> buildBookingSourceBreakdown(List<Booking> bookings) {
        long total = bookings.size();
        long online = 0;
        long walkIn = 0;
        long other = 0;

        for (Booking b : bookings) {
            String src = safeTrim(b.getSource()).toUpperCase();
            if (src.contains("WALK") || src.contains("DESK") || src.contains("RECEPTION") || src.contains("STAFF")) {
                walkIn++;
            } else if (src.isEmpty() || src.contains("ONLINE") || src.contains("WEB") || src.contains("MOBILE") || src.contains("CUSTOMER")) {
                online++;
            } else {
                other++;
            }
        }

        List<StatusCountItem> items = new ArrayList<>();
        if (online > 0) {
            items.add(StatusCountItem.builder().code("ONLINE").label("Trực tuyến (Online)").count(online).sharePct(ratioPct(online, total)).build());
        }
        if (walkIn > 0) {
            items.add(StatusCountItem.builder().code("WALK_IN").label("Tại quầy (Walk-in)").count(walkIn).sharePct(ratioPct(walkIn, total)).build());
        }
        if (other > 0) {
            items.add(StatusCountItem.builder().code("OTHER").label("Nguồn khác").count(other).sharePct(ratioPct(other, total)).build());
        }
        return items;
    }

    private List<RoomTypeReportItem> buildTopRoomTypes(OccupancyTotals occupancy) {
        BigDecimal totalRev = occupancy.estimatedRoomRevenue;
        List<RoomTypeReportItem> items = new ArrayList<>();
        for (RoomTypeAccumulator acc : occupancy.byRoomType.values()) {
            BigDecimal share = totalRev.compareTo(BigDecimal.ZERO) > 0
                    ? acc.estimatedRevenue.multiply(HUNDRED).divide(totalRev, 1, RoundingMode.HALF_UP)
                    : ratioPct(acc.soldNights, occupancy.soldNights);
            items.add(RoomTypeReportItem.builder()
                    .roomTypeId(acc.roomTypeId)
                    .typeName(acc.typeName)
                    .soldNights(acc.soldNights)
                    .bookingCount(acc.bookingIds.size())
                    .estimatedRoomRevenue(acc.estimatedRevenue)
                    .sharePct(share)
                    .build());
        }
        items.sort(Comparator.comparing(RoomTypeReportItem::getEstimatedRoomRevenue).reversed()
                .thenComparing(Comparator.comparing(RoomTypeReportItem::getSoldNights).reversed()));
        return items;
    }

    private List<ServiceReportItem> buildTopServices(List<ServiceUsage> usages) {
        Map<Integer, ServiceAccumulator> map = new LinkedHashMap<>();
        for (ServiceUsage su : usages) {
            if (isCanceledStatus(su.getStatus()) || su.getService() == null) {
                continue;
            }
            com.example.pbl6.entity.Service svc = su.getService();
            Integer id = svc.getServiceId();
            String name = svc.getServiceName() != null ? svc.getServiceName() : "Dịch vụ #" + id;
            String catName = svc.getCategory() != null ? svc.getCategory().getCategoryName() : "Khác";
            int qty = su.getQuantity() != null && su.getQuantity() > 0 ? su.getQuantity() : 1;
            BigDecimal rev = su.getTotalPrice() != null
                    ? su.getTotalPrice()
                    : nonNull(su.getUnitPriceApplied()).multiply(BigDecimal.valueOf(qty)).subtract(nonNull(su.getDiscountAmount()));

            ServiceAccumulator acc = map.computeIfAbsent(id, k -> new ServiceAccumulator(id, name, catName));
            acc.usageCount++;
            acc.totalQuantity += qty;
            acc.totalRevenue = acc.totalRevenue.add(rev.max(BigDecimal.ZERO));
        }

        List<ServiceReportItem> items = new ArrayList<>();
        for (ServiceAccumulator acc : map.values()) {
            items.add(ServiceReportItem.builder()
                    .serviceId(acc.serviceId)
                    .serviceName(acc.serviceName)
                    .categoryName(acc.categoryName)
                    .usageCount(acc.usageCount)
                    .totalQuantity(acc.totalQuantity)
                    .totalRevenue(acc.totalRevenue)
                    .build());
        }
        items.sort(Comparator.comparing(ServiceReportItem::getTotalRevenue).reversed()
                .thenComparing(Comparator.comparing(ServiceReportItem::getUsageCount).reversed()));
        return items;
    }

    private OperationsSummary buildOperationsSummary(List<RoomCleaningRequest> cleanings,
                                                     List<MaintenanceRequest> maintenances,
                                                     List<ServiceRequest> serviceRequests,
                                                     List<CashierShift> shifts) {
        // Cleaning
        long cleanTotal = cleanings.size();
        long cleanCompleted = 0;
        long cleanCanceled = 0;
        long cleanDurationSum = 0;
        long cleanDurationCount = 0;
        for (RoomCleaningRequest r : cleanings) {
            String st = safeTrim(r.getStatus()).toUpperCase();
            if ("COMPLETED".equals(st)) {
                cleanCompleted++;
                Long mins = minutesBetween(r.getRequestedAt(), r.getCompletedAt());
                if (mins != null) {
                    cleanDurationSum += mins;
                    cleanDurationCount++;
                }
            } else if (isCanceledStatus(st)) {
                cleanCanceled++;
            }
        }

        // Maintenance
        long maintTotal = maintenances.size();
        long maintCompleted = 0;
        long maintCanceled = 0;
        long maintDurationSum = 0;
        long maintDurationCount = 0;
        for (MaintenanceRequest m : maintenances) {
            String st = safeTrim(m.getStatus()).toUpperCase();
            if ("DONE".equals(st) || "CONFIRMED".equals(st)) {
                maintCompleted++;
                Long mins = minutesBetween(m.getReportedAt(), m.getCompletedAt());
                if (mins != null) {
                    maintDurationSum += mins;
                    maintDurationCount++;
                }
            } else if (isCanceledStatus(st)) {
                maintCanceled++;
            }
        }

        // Service requests
        long svcTotal = serviceRequests.size();
        long svcCompleted = 0;
        long svcCanceled = 0;
        long svcDurationSum = 0;
        long svcDurationCount = 0;
        for (ServiceRequest sr : serviceRequests) {
            String st = safeTrim(sr.getStatus()).toUpperCase();
            if ("COMPLETED".equals(st)) {
                svcCompleted++;
                Long mins = minutesBetween(sr.getRequestedAt(), sr.getCompletedAt());
                if (mins != null) {
                    svcDurationSum += mins;
                    svcDurationCount++;
                }
            } else if (isCanceledStatus(st)) {
                svcCanceled++;
            }
        }

        // Cashier shifts
        CashierShiftSummary shiftSummary = buildCashierShiftSummary(shifts);

        return OperationsSummary.builder()
                .cleaning(toDepartmentMetric(cleanTotal, cleanCompleted, cleanCanceled, cleanDurationSum, cleanDurationCount))
                .maintenance(toDepartmentMetric(maintTotal, maintCompleted, maintCanceled, maintDurationSum, maintDurationCount))
                .serviceRequests(toDepartmentMetric(svcTotal, svcCompleted, svcCanceled, svcDurationSum, svcDurationCount))
                .cashierShifts(shiftSummary)
                .build();
    }

    private CashierShiftSummary buildCashierShiftSummary(List<CashierShift> shifts) {
        long total = shifts.size();
        long closed = 0;
        long open = 0;
        List<CashierShift> closedWithActual = new ArrayList<>();
        List<Integer> closedShiftIds = new ArrayList<>();

        for (CashierShift cs : shifts) {
            String st = safeTrim(cs.getStatus()).toUpperCase();
            if ("CLOSED".equals(st)) {
                closed++;
                if (cs.getClosingCashActual() != null && cs.getCashierShiftId() != null) {
                    closedWithActual.add(cs);
                    closedShiftIds.add(cs.getCashierShiftId());
                }
            } else if ("OPEN".equals(st)) {
                open++;
            }
        }

        Map<Integer, BigDecimal> cashNetByShift = new HashMap<>();
        if (!closedShiftIds.isEmpty()) {
            List<Payment> shiftPayments = paymentRepository.findByCashierShiftIds(closedShiftIds);
            for (Payment p : shiftPayments) {
                if (p.getCashierShift() == null || p.getCashierShift().getCashierShiftId() == null) continue;
                if (!"CASH".equalsIgnoreCase(safeTrim(p.getMethod()))) continue;
                Integer shiftId = p.getCashierShift().getCashierShiftId();
                BigDecimal amt = nonNull(p.getAmount());
                BigDecimal signed = "REFUND".equalsIgnoreCase(safeTrim(p.getType())) ? amt.negate() : amt;
                cashNetByShift.merge(shiftId, signed, BigDecimal::add);
            }
        }

        long shiftsWithDiscrepancy = 0;
        BigDecimal totalDiscrepancy = BigDecimal.ZERO;
        for (CashierShift cs : closedWithActual) {
            BigDecimal opening = nonNull(cs.getOpeningCash());
            BigDecimal cashNet = cashNetByShift.getOrDefault(cs.getCashierShiftId(), BigDecimal.ZERO);
            BigDecimal expectedCash = opening.add(cashNet).max(BigDecimal.ZERO);
            BigDecimal diff = cs.getClosingCashActual().subtract(expectedCash);
            if (diff.abs().compareTo(BigDecimal.ONE) >= 0) {
                shiftsWithDiscrepancy++;
                totalDiscrepancy = totalDiscrepancy.add(diff);
            }
        }

        return CashierShiftSummary.builder()
                .totalShifts(total)
                .closedShifts(closed)
                .openShifts(open)
                .shiftsWithDiscrepancy(shiftsWithDiscrepancy)
                .totalDiscrepancy(totalDiscrepancy)
                .build();
    }

    private DepartmentMetric toDepartmentMetric(long total, long completed, long canceled, long durationSum, long durationCount) {
        long active = Math.max(0L, total - completed - canceled);
        long actionable = total - canceled;
        BigDecimal completionRate = ratioPct(completed, actionable);
        BigDecimal avgMins = durationCount > 0
                ? BigDecimal.valueOf(durationSum).divide(BigDecimal.valueOf(durationCount), 1, RoundingMode.HALF_UP)
                : null;
        return DepartmentMetric.builder()
                .total(total)
                .completed(completed)
                .pendingOrActive(active)
                .canceled(canceled)
                .completionRatePct(completionRate)
                .avgResolutionMinutes(avgMins)
                .build();
    }

    private String bucketKey(LocalDate date, boolean daily) {
        return daily ? date.toString() : YearMonth.from(date).format(MONTH_KEY_FMT);
    }

    private String normalizePaymentMethod(String method) {
        String m = safeTrim(method).toUpperCase();
        if ("CASH".equals(m)) return "CASH";
        if ("VIETQR".equals(m)) return "VIETQR";
        if ("BANK_TRANSFER".equals(m) || "TRANSFER".equals(m)) return "BANK_TRANSFER";
        if ("CARD".equals(m) || "CREDIT_CARD".equals(m)) return "CARD";
        return "OTHER";
    }

    private String bookingStatusLabel(String status) {
        return switch (status) {
            case "CHECKED_OUT" -> "Đã trả phòng";
            case "CHECKED_IN" -> "Đang lưu trú";
            case "CONFIRMED" -> "Đã xác nhận";
            case "PENDING_DEPOSIT" -> "Chờ đặt cọc";
            case "CANCELED" -> "Đã hủy";
            case "EXPIRED" -> "Hết hạn";
            case "NO_SHOW" -> "Không đến (No-show)";
            default -> status;
        };
    }

    private boolean isCanceledStatus(String status) {
        String s = safeTrim(status).toUpperCase();
        return "CANCELED".equals(s) || "CANCELLED".equals(s);
    }

    private Long minutesBetween(LocalDateTime start, LocalDateTime end) {
        if (start == null || end == null || end.isBefore(start)) {
            return null;
        }
        return Duration.between(start, end).toMinutes();
    }

    private BigDecimal ratioPct(long numerator, long denominator) {
        if (denominator <= 0) {
            return BigDecimal.ZERO.setScale(1, RoundingMode.HALF_UP);
        }
        return BigDecimal.valueOf(numerator)
                .multiply(HUNDRED)
                .divide(BigDecimal.valueOf(denominator), 1, RoundingMode.HALF_UP);
    }

    private BigDecimal percentChange(BigDecimal current, BigDecimal previous) {
        BigDecimal cur = nonNull(current);
        BigDecimal prev = nonNull(previous);
        if (prev.compareTo(BigDecimal.ZERO) == 0) {
            return cur.compareTo(BigDecimal.ZERO) == 0 ? BigDecimal.ZERO.setScale(1, RoundingMode.HALF_UP) : null;
        }
        return cur.subtract(prev)
                .multiply(HUNDRED)
                .divide(prev.abs(), 1, RoundingMode.HALF_UP);
    }

    private BigDecimal nonNull(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private String safeTrim(String value) {
        return value != null ? value.trim() : "";
    }

    private record CashflowTotals(BigDecimal grossInflow, BigDecimal refund, BigDecimal netCash) {}

    private record InvoiceTotals(BigDecimal roomCharge,
                                 BigDecimal serviceCharge,
                                 BigDecimal taxAmount,
                                 BigDecimal voucherDiscount,
                                 BigDecimal loyaltyDiscount,
                                 BigDecimal totalAmount) {
        BigDecimal totalDiscount() {
            return voucherDiscount.add(loyaltyDiscount);
        }
    }

    private record OccupancyTotals(long soldNights,
                                   BigDecimal estimatedRoomRevenue,
                                   Map<Integer, RoomTypeAccumulator> byRoomType) {}

    private static class SeriesBucket {
        final String key;
        final String label;
        BigDecimal netCash = BigDecimal.ZERO;
        BigDecimal refund = BigDecimal.ZERO;
        BigDecimal roomRevenue = BigDecimal.ZERO;
        BigDecimal serviceRevenue = BigDecimal.ZERO;
        BigDecimal invoicedTotal = BigDecimal.ZERO;
        long bookingCount = 0;

        SeriesBucket(String key, String label) {
            this.key = key;
            this.label = label;
        }
    }

    private static class PaymentMethodAccumulator {
        final String method;
        final String label;
        BigDecimal inflowAmount = BigDecimal.ZERO;
        BigDecimal refundAmount = BigDecimal.ZERO;
        long transactionCount = 0;

        PaymentMethodAccumulator(String method, String label) {
            this.method = method;
            this.label = label;
        }
    }

    private static class RoomTypeAccumulator {
        final Integer roomTypeId;
        final String typeName;
        long soldNights = 0;
        BigDecimal estimatedRevenue = BigDecimal.ZERO;
        final Set<Integer> bookingIds = new HashSet<>();

        RoomTypeAccumulator(Integer roomTypeId, String typeName) {
            this.roomTypeId = roomTypeId;
            this.typeName = typeName;
        }
    }

    private static class ServiceAccumulator {
        final Integer serviceId;
        final String serviceName;
        final String categoryName;
        long usageCount = 0;
        long totalQuantity = 0;
        BigDecimal totalRevenue = BigDecimal.ZERO;

        ServiceAccumulator(Integer serviceId, String serviceName, String categoryName) {
            this.serviceId = serviceId;
            this.serviceName = serviceName;
            this.categoryName = categoryName;
        }
    }
}
