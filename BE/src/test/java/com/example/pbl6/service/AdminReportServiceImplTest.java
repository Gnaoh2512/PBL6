package com.example.pbl6.service;

import com.example.pbl6.dto.report.AdminReportSummaryResponse;
import com.example.pbl6.entity.*;
import com.example.pbl6.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminReportServiceImplTest {

    @Mock private PaymentRepository paymentRepository;
    @Mock private InvoiceRepository invoiceRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private BookingRoomRepository bookingRoomRepository;
    @Mock private RoomRepository roomRepository;
    @Mock private ServiceUsageRepository serviceUsageRepository;
    @Mock private RoomCleaningRequestRepository cleaningRepository;
    @Mock private MaintenanceRequestRepository maintenanceRepository;
    @Mock private ServiceRequestRepository serviceRequestRepository;
    @Mock private CashierShiftRepository cashierShiftRepository;

    @InjectMocks
    private AdminReportServiceImpl service;

    @BeforeEach
    void setUpDefaults() {
        lenient().when(paymentRepository.findByPaidAtRange(any(), any())).thenReturn(List.of());
        lenient().when(paymentRepository.findByCashierShiftIds(anyCollection())).thenReturn(List.of());
        lenient().when(invoiceRepository.findByIssuedAtRange(any(), any())).thenReturn(List.of());
        lenient().when(bookingRepository.findByCreatedAtRange(any(), any())).thenReturn(List.of());
        lenient().when(bookingRoomRepository.findConfirmedOverlappingBookingRooms(any(), any())).thenReturn(List.of());
        lenient().when(roomRepository.findAll()).thenReturn(List.of());
        lenient().when(serviceUsageRepository.findByUsedAtRangeWithService(any(), any())).thenReturn(List.of());
        lenient().when(cleaningRepository.findByRequestedAtRange(any(), any())).thenReturn(List.of());
        lenient().when(maintenanceRepository.findByReportedAtRange(any(), any())).thenReturn(List.of());
        lenient().when(serviceRequestRepository.findByRequestedAtRange(any(), any())).thenReturn(List.of());
        lenient().when(cashierShiftRepository.findByStartTimeRange(any(), any())).thenReturn(List.of());
    }

    @Test
    void rejectsInvalidDateRangeAndTooLongRange() {
        LocalDate from = LocalDate.of(2026, 11, 20);
        LocalDate to = LocalDate.of(2026, 11, 10);
        assertThrows(IllegalArgumentException.class, () -> service.getSummaryReport(from, to));

        LocalDate longFrom = LocalDate.of(2025, 1, 1);
        LocalDate longTo = LocalDate.of(2026, 2, 1);
        assertThrows(IllegalArgumentException.class, () -> service.getSummaryReport(longFrom, longTo));
    }

    @Test
    void computesNetCashExcludingRefundsCanceledInvoicesAndClampsOccupancyNights() {
        LocalDate from = LocalDate.of(2026, 11, 1);
        LocalDate to = LocalDate.of(2026, 11, 10); // 10 days
        LocalDateTime start = from.atStartOfDay();
        LocalDateTime end = to.plusDays(1).atStartOfDay();
        LocalDateTime prevStart = LocalDate.of(2026, 10, 22).atStartOfDay();
        LocalDateTime prevEnd = start;

        // Rooms: 2 active, 1 OUT_OF_SERVICE -> availableRoomNights = 2 * 10 = 20
        RoomType deluxe = RoomType.builder().roomTypeId(1).typeName("Deluxe Ocean").basePrice(new BigDecimal("1000000")).build();
        Room r1 = Room.builder().roomId(1).roomNumber("101").status("AVAILABLE").roomType(deluxe).build();
        Room r2 = Room.builder().roomId(2).roomNumber("102").status("OCCUPIED").roomType(deluxe).build();
        Room r3 = Room.builder().roomId(3).roomNumber("103").status("OUT_OF_SERVICE").roomType(deluxe).build();
        when(roomRepository.findAll()).thenReturn(List.of(r1, r2, r3));

        // Payments current: +3,000,000 VIETQR deposit, +2,000,000 CASH payment, -500,000 CASH refund -> net = 4,500,000
        CashierShift closedShift = CashierShift.builder()
                .cashierShiftId(10)
                .status("CLOSED")
                .openingCash(new BigDecimal("1000000"))
                .closingCashActual(new BigDecimal("2400000")) // expected: 1,000,000 + 2,000,000 - 500,000 = 2,500,000 -> diff = -100,000
                .startTime(LocalDateTime.of(2026, 11, 5, 8, 0))
                .build();
        Payment p1 = Payment.builder().type("DEPOSIT").method("VIETQR").amount(new BigDecimal("3000000"))
                .paidAt(LocalDateTime.of(2026, 11, 2, 10, 0)).build();
        Payment p2 = Payment.builder().type("PAYMENT").method("CASH").amount(new BigDecimal("2000000"))
                .cashierShift(closedShift).paidAt(LocalDateTime.of(2026, 11, 5, 11, 0)).build();
        Payment p3 = Payment.builder().type("REFUND").method("CASH").amount(new BigDecimal("500000"))
                .cashierShift(closedShift).paidAt(LocalDateTime.of(2026, 11, 5, 14, 0)).build();
        when(paymentRepository.findByPaidAtRange(start, end)).thenReturn(List.of(p1, p2, p3));
        when(paymentRepository.findByCashierShiftIds(anyCollection())).thenReturn(List.of(p2, p3));

        // Previous period payment: 3,000,000 -> change = (4.5M - 3.0M) / 3.0M = +50.0%
        Payment prevPay = Payment.builder().type("PAYMENT").method("CASH").amount(new BigDecimal("3000000"))
                .paidAt(LocalDateTime.of(2026, 10, 25, 10, 0)).build();
        when(paymentRepository.findByPaidAtRange(prevStart, prevEnd)).thenReturn(List.of(prevPay));

        // Invoices: 1 active + 1 canceled (must be excluded)
        Invoice invActive = Invoice.builder()
                .status("PAID")
                .roomCharge(new BigDecimal("4000000"))
                .serviceCharge(new BigDecimal("800000"))
                .taxAmount(new BigDecimal("400000"))
                .discountAmount(new BigDecimal("200000"))
                .loyaltyDiscountAmount(new BigDecimal("100000"))
                .totalAmount(new BigDecimal("4900000"))
                .issuedAt(LocalDateTime.of(2026, 11, 5, 12, 0))
                .build();
        Invoice invCanceled = Invoice.builder()
                .status("CANCELED")
                .roomCharge(new BigDecimal("9999999"))
                .totalAmount(new BigDecimal("9999999"))
                .issuedAt(LocalDateTime.of(2026, 11, 6, 12, 0))
                .build();
        when(invoiceRepository.findByIssuedAtRange(start, end)).thenReturn(List.of(invActive, invCanceled));

        // Bookings: 2 online, 1 walk-in canceled -> cancellationRate = 33.3%
        Booking b1 = Booking.builder().bookingId(100).status("CHECKED_OUT").source("ONLINE").createdAt(LocalDateTime.of(2026, 11, 2, 9, 0)).build();
        Booking b2 = Booking.builder().bookingId(101).status("CONFIRMED").source("ONLINE").createdAt(LocalDateTime.of(2026, 11, 4, 9, 0)).build();
        Booking b3 = Booking.builder().bookingId(102).status("CANCELED").source("WALK_IN").createdAt(LocalDateTime.of(2026, 11, 5, 9, 0)).build();
        when(bookingRepository.findByCreatedAtRange(start, end)).thenReturn(List.of(b1, b2, b3));

        // Overlapping stay: plannedCheckin Oct 30 -> plannedCheckout Nov 5
        // Clamped to [Nov 1, Nov 11) => 4 nights (Nov 1, 2, 3, 4) -> occupancy = 4 / 20 = 20.0%, ADR = 1,200,000
        BookingRoom br = BookingRoom.builder()
                .booking(b1)
                .room(r1)
                .plannedCheckin(LocalDate.of(2026, 10, 30))
                .plannedCheckout(LocalDate.of(2026, 11, 5))
                .priceApplied(new BigDecimal("1200000"))
                .build();
        when(bookingRoomRepository.findConfirmedOverlappingBookingRooms(from, to.plusDays(1))).thenReturn(List.of(br));

        // Operations: 1 completed cleaning (30 min), 1 active cleaning, 1 closed shift with -100,000 discrepancy
        RoomCleaningRequest cl1 = RoomCleaningRequest.builder()
                .status("COMPLETED")
                .requestedAt(LocalDateTime.of(2026, 11, 5, 10, 0))
                .completedAt(LocalDateTime.of(2026, 11, 5, 10, 30))
                .build();
        RoomCleaningRequest cl2 = RoomCleaningRequest.builder()
                .status("PENDING")
                .requestedAt(LocalDateTime.of(2026, 11, 6, 10, 0))
                .build();
        when(cleaningRepository.findByRequestedAtRange(start, end)).thenReturn(List.of(cl1, cl2));
        when(cashierShiftRepository.findByStartTimeRange(start, end)).thenReturn(List.of(closedShift));

        // Top services
        com.example.pbl6.entity.Service spa = com.example.pbl6.entity.Service.builder()
                .serviceId(7).serviceName("Massage toàn thân").build();
        ServiceUsage su1 = ServiceUsage.builder().service(spa).quantity(2).totalPrice(new BigDecimal("800000")).status("COMPLETED").build();
        ServiceUsage suCanceled = ServiceUsage.builder().service(spa).quantity(5).totalPrice(new BigDecimal("999999")).status("CANCELED").build();
        when(serviceUsageRepository.findByUsedAtRangeWithService(start, end)).thenReturn(List.of(su1, suCanceled));

        AdminReportSummaryResponse resp = service.getSummaryReport(from, to);

        assertEquals("DAY", resp.getGranularity());
        assertEquals(10, resp.getRevenueSeries().size());

        // Financial checks
        assertEquals(0, new BigDecimal("4500000").compareTo(resp.getKpis().getNetCashRevenue()));
        assertEquals(0, new BigDecimal("5000000").compareTo(resp.getKpis().getGrossCashInflow()));
        assertEquals(0, new BigDecimal("500000").compareTo(resp.getKpis().getTotalRefund()));
        assertEquals(0, new BigDecimal("50.0").compareTo(resp.getKpis().getNetCashRevenueChangePct()));
        assertEquals(0, new BigDecimal("4900000").compareTo(resp.getKpis().getInvoicedRevenue()));
        assertEquals(0, new BigDecimal("300000").compareTo(resp.getKpis().getTotalDiscount()));

        // Occupancy & ADR & RevPAR checks
        assertEquals(2, resp.getKpis().getActiveRoomCount());
        assertEquals(4L, resp.getKpis().getSoldRoomNights());
        assertEquals(20L, resp.getKpis().getAvailableRoomNights());
        assertEquals(0, new BigDecimal("20.0").compareTo(resp.getKpis().getOccupancyRatePct()));
        assertEquals(0, new BigDecimal("1200000").compareTo(resp.getKpis().getAdr()));
        assertEquals(0, new BigDecimal("240000").compareTo(resp.getKpis().getRevPar()));

        // Bookings
        assertEquals(3L, resp.getKpis().getTotalBookings());
        assertEquals(1L, resp.getKpis().getCanceledBookings());
        assertEquals(0, new BigDecimal("33.3").compareTo(resp.getKpis().getCancellationRatePct()));

        // Top services excludes canceled
        assertEquals(1, resp.getTopServices().size());
        assertEquals(0, new BigDecimal("800000").compareTo(resp.getTopServices().get(0).getTotalRevenue()));

        // Operations & cashier discrepancy
        assertEquals(2L, resp.getOperations().getCleaning().getTotal());
        assertEquals(1L, resp.getOperations().getCleaning().getCompleted());
        assertEquals(0, new BigDecimal("30.0").compareTo(resp.getOperations().getCleaning().getAvgResolutionMinutes()));
        assertEquals(1L, resp.getOperations().getCashierShifts().getShiftsWithDiscrepancy());
        assertEquals(0, new BigDecimal("-100000").compareTo(resp.getOperations().getCashierShifts().getTotalDiscrepancy()));
    }

    @Test
    void switchesToMonthlyGranularityWhenPeriodExceeds31DaysAndHandlesEmptyDataSafely() {
        LocalDate from = LocalDate.of(2026, 1, 1);
        LocalDate to = LocalDate.of(2026, 3, 31); // 90 days -> 3 monthly buckets

        AdminReportSummaryResponse resp = service.getSummaryReport(from, to);

        assertEquals("MONTH", resp.getGranularity());
        assertEquals(3, resp.getRevenueSeries().size());
        assertEquals("2026-01", resp.getRevenueSeries().get(0).getBucketKey());
        assertEquals("03/2026", resp.getRevenueSeries().get(2).getLabel());
        assertEquals(0, BigDecimal.ZERO.compareTo(resp.getKpis().getNetCashRevenue()));
        assertEquals(0, BigDecimal.ZERO.compareTo(resp.getKpis().getOccupancyRatePct()));
        assertEquals(0, BigDecimal.ZERO.compareTo(resp.getKpis().getAdr()));
        assertNull(resp.getOperations().getCleaning().getAvgResolutionMinutes());
    }

    @Test
    void enforcesExactGranularityAndPeriodBoundaries() {
        // 1-day single-day report
        LocalDate d = LocalDate.of(2026, 11, 15);
        AdminReportSummaryResponse oneDay = service.getSummaryReport(d, d);
        assertEquals(1L, oneDay.getPeriodDays());
        assertEquals("DAY", oneDay.getGranularity());
        assertEquals(1, oneDay.getRevenueSeries().size());
        assertEquals(LocalDate.of(2026, 11, 14), oneDay.getPreviousFromDate());
        assertEquals(LocalDate.of(2026, 11, 14), oneDay.getPreviousToDate());

        // 31 days -> DAY
        AdminReportSummaryResponse days31 = service.getSummaryReport(LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31));
        assertEquals(31L, days31.getPeriodDays());
        assertEquals("DAY", days31.getGranularity());

        // 32 days -> MONTH
        AdminReportSummaryResponse days32 = service.getSummaryReport(LocalDate.of(2026, 10, 1), LocalDate.of(2026, 11, 1));
        assertEquals(32L, days32.getPeriodDays());
        assertEquals("MONTH", days32.getGranularity());

        // 366 days -> allowed
        AdminReportSummaryResponse days366 = service.getSummaryReport(LocalDate.of(2026, 1, 1), LocalDate.of(2027, 1, 1));
        assertEquals(366L, days366.getPeriodDays());
        assertEquals("MONTH", days366.getGranularity());

        // 367 days -> rejected
        assertThrows(IllegalArgumentException.class,
                () -> service.getSummaryReport(LocalDate.of(2026, 1, 1), LocalDate.of(2027, 1, 2)));
    }

    @Test
    void handlesNegativeNetCashClockSkewNullFieldsAndCorruptBookingRoomsSafely() {
        LocalDate from = LocalDate.of(2026, 11, 1);
        LocalDate to = LocalDate.of(2026, 11, 5);
        LocalDateTime start = from.atStartOfDay();
        LocalDateTime end = to.plusDays(1).atStartOfDay();
        LocalDateTime prevStart = LocalDate.of(2026, 10, 27).atStartOfDay();

        // Refund exceeds inflow -> negative net cash (-500,000); previous period also negative (-1,000,000) -> +50.0%
        when(paymentRepository.findByPaidAtRange(start, end)).thenReturn(List.of(
                Payment.builder().type("PAYMENT").method("CREDIT_CARD").amount(new BigDecimal("1000000"))
                        .paidAt(LocalDateTime.of(2026, 11, 2, 10, 0)).build(),
                Payment.builder().type("REFUND").method("UNKNOWN_WALLET").amount(new BigDecimal("1500000"))
                        .paidAt(LocalDateTime.of(2026, 11, 3, 10, 0)).build(),
                Payment.builder().type("PAYMENT").method("CASH").amount(null).paidAt(null).build()
        ));
        when(paymentRepository.findByPaidAtRange(prevStart, start)).thenReturn(List.of(
                Payment.builder().type("REFUND").method("CASH").amount(new BigDecimal("1000000"))
                        .paidAt(LocalDateTime.of(2026, 10, 28, 10, 0)).build()
        ));

        // Corrupt booking room (checkout <= checkin) + fallback to roomType.basePrice when priceApplied is null
        RoomType suite = RoomType.builder().roomTypeId(2).typeName("Ocean Suite").basePrice(new BigDecimal("2500000")).build();
        Room r1 = Room.builder().roomId(1).roomNumber("201").status("AVAILABLE").roomType(suite).build();
        when(roomRepository.findAll()).thenReturn(List.of(r1));
        Booking b = Booking.builder().bookingId(200).status("CONFIRMED").build();
        when(bookingRoomRepository.findConfirmedOverlappingBookingRooms(from, to.plusDays(1))).thenReturn(List.of(
                BookingRoom.builder().booking(b).room(r1)
                        .plannedCheckin(LocalDate.of(2026, 11, 3)).plannedCheckout(LocalDate.of(2026, 11, 3))
                        .priceApplied(new BigDecimal("2500000")).build(),
                BookingRoom.builder().booking(b).room(r1)
                        .plannedCheckin(LocalDate.of(2026, 11, 1)).plannedCheckout(LocalDate.of(2026, 11, 3))
                        .priceApplied(null).build()
        ));

        // ServiceUsage with null totalPrice and excessive discount -> clamped to 0 (never negative)
        com.example.pbl6.entity.Service svc = com.example.pbl6.entity.Service.builder()
                .serviceId(9).serviceName("Giặt ủi").build();
        when(serviceUsageRepository.findByUsedAtRangeWithService(start, end)).thenReturn(List.of(
                ServiceUsage.builder().service(svc).quantity(1)
                        .unitPriceApplied(new BigDecimal("100000"))
                        .discountAmount(new BigDecimal("200000"))
                        .totalPrice(null).status("COMPLETED").build()
        ));

        // Clock skew: completedAt before reportedAt -> ignored in avgResolutionMinutes (null, not negative)
        when(maintenanceRepository.findByReportedAtRange(start, end)).thenReturn(List.of(
                MaintenanceRequest.builder().status("CONFIRMED")
                        .reportedAt(LocalDateTime.of(2026, 11, 2, 12, 0))
                        .completedAt(LocalDateTime.of(2026, 11, 2, 11, 0)).build()
        ));

        AdminReportSummaryResponse resp = service.getSummaryReport(from, to);

        assertEquals(0, new BigDecimal("-500000").compareTo(resp.getKpis().getNetCashRevenue()));
        assertEquals(0, new BigDecimal("50.0").compareTo(resp.getKpis().getNetCashRevenueChangePct()));
        assertEquals(2L, resp.getKpis().getSoldRoomNights());
        assertEquals(0, new BigDecimal("2500000").compareTo(resp.getKpis().getAdr()));
        assertEquals(0, BigDecimal.ZERO.compareTo(resp.getTopServices().get(0).getTotalRevenue()));
        assertNull(resp.getOperations().getMaintenance().getAvgResolutionMinutes());
        assertEquals(1L, resp.getOperations().getMaintenance().getCompleted());
    }

    @Test
    void excludesMaintenanceRoomsDraftInvoicesCanceledSegmentsAndClampsEarlyCheckoutNights() {
        LocalDate from = LocalDate.of(2026, 11, 1);
        LocalDate to = LocalDate.of(2026, 11, 5); // 5 days
        LocalDateTime start = from.atStartOfDay();
        LocalDateTime end = to.plusDays(1).atStartOfDay();

        // 1 AVAILABLE room + 1 MAINTENANCE room -> activeRoomCount = 1, availableRoomNights = 5
        RoomType deluxe = RoomType.builder().roomTypeId(1).typeName("Deluxe").basePrice(new BigDecimal("1000000")).build();
        Room r1 = Room.builder().roomId(1).roomNumber("101").status("AVAILABLE").roomType(deluxe).build();
        Room r2 = Room.builder().roomId(2).roomNumber("102").status("MAINTENANCE").roomType(deluxe).build();
        when(roomRepository.findAll()).thenReturn(List.of(r1, r2));

        // 1 PAID invoice (2,200,000) + 1 DRAFT invoice with issuedAt set (must NOT be counted)
        Invoice paidInv = Invoice.builder()
                .status("PAID").roomCharge(new BigDecimal("2000000")).taxAmount(new BigDecimal("200000"))
                .totalAmount(new BigDecimal("2200000")).issuedAt(LocalDateTime.of(2026, 11, 3, 12, 0)).build();
        Invoice draftInv = Invoice.builder()
                .status("DRAFT").roomCharge(new BigDecimal("5000000")).taxAmount(new BigDecimal("500000"))
                .totalAmount(new BigDecimal("5500000")).issuedAt(LocalDateTime.of(2026, 11, 2, 9, 0)).build();
        when(invoiceRepository.findByIssuedAtRange(start, end)).thenReturn(List.of(paidInv, draftInv));

        // Guest 1 booked Nov 1 -> Nov 6 (5 nights) but checked out early on Nov 3 -> counts only 2 nights (Nov 1, 2)
        // Guest 2 re-booked the freed room Nov 3 -> Nov 6 -> counts 3 nights (Nov 3, 4, 5) => total sold = 5/5 = 100.0% (NOT >100%)
        // Plus a CANCELED BookingRoom segment that must be ignored
        Booking b1 = Booking.builder().bookingId(301).status("CHECKED_OUT").build();
        Booking b2 = Booking.builder().bookingId(302).status("CONFIRMED").build();
        BookingRoom earlyOut = BookingRoom.builder()
                .booking(b1).room(r1).status("CHECKED_OUT")
                .plannedCheckin(LocalDate.of(2026, 11, 1)).plannedCheckout(LocalDate.of(2026, 11, 6))
                .actualCheckout(LocalDateTime.of(2026, 11, 3, 11, 0))
                .priceApplied(new BigDecimal("1000000")).build();
        BookingRoom resold = BookingRoom.builder()
                .booking(b2).room(r1).status("CONFIRMED")
                .plannedCheckin(LocalDate.of(2026, 11, 3)).plannedCheckout(LocalDate.of(2026, 11, 6))
                .priceApplied(new BigDecimal("1000000")).build();
        BookingRoom canceledSeg = BookingRoom.builder()
                .booking(b2).room(r1).status("CANCELED")
                .plannedCheckin(LocalDate.of(2026, 11, 1)).plannedCheckout(LocalDate.of(2026, 11, 5))
                .priceApplied(new BigDecimal("1000000")).build();
        when(bookingRoomRepository.findConfirmedOverlappingBookingRooms(from, to.plusDays(1)))
                .thenReturn(List.of(earlyOut, resold, canceledSeg));

        AdminReportSummaryResponse resp = service.getSummaryReport(from, to);

        assertEquals(1, resp.getKpis().getActiveRoomCount());
        assertEquals(5L, resp.getKpis().getAvailableRoomNights());
        assertEquals(5L, resp.getKpis().getSoldRoomNights());
        assertEquals(0, new BigDecimal("100.0").compareTo(resp.getKpis().getOccupancyRatePct()));
        assertEquals(0, new BigDecimal("2200000").compareTo(resp.getKpis().getInvoicedRevenue()));
        assertEquals(0, new BigDecimal("2000000").compareTo(resp.getKpis().getRoomChargeTotal()));
    }
}
