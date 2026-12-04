package com.example.pbl6.dto.report;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminReportSummaryResponse {

    private LocalDate fromDate;
    private LocalDate toDate;
    private LocalDate previousFromDate;
    private LocalDate previousToDate;
    private long periodDays;
    private String granularity; // DAY | MONTH

    private KpiMetrics kpis;
    private List<RevenueSeriesPoint> revenueSeries;
    private List<PaymentMethodBreakdown> paymentMethods;
    private List<StatusCountItem> bookingStatuses;
    private List<StatusCountItem> bookingSources;
    private List<RoomTypeReportItem> topRoomTypes;
    private List<ServiceReportItem> topServices;
    private OperationsSummary operations;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class KpiMetrics {
        private BigDecimal netCashRevenue;
        private BigDecimal grossCashInflow;
        private BigDecimal totalRefund;
        private BigDecimal netCashRevenueChangePct;

        private BigDecimal invoicedRevenue;
        private BigDecimal roomChargeTotal;
        private BigDecimal serviceChargeTotal;
        private BigDecimal taxTotal;
        private BigDecimal voucherDiscountTotal;
        private BigDecimal loyaltyDiscountTotal;
        private BigDecimal totalDiscount;
        private BigDecimal totalDiscountChangePct;

        private long totalBookings;
        private BigDecimal totalBookingsChangePct;
        private long canceledBookings;
        private BigDecimal cancellationRatePct;

        private int activeRoomCount;
        private long soldRoomNights;
        private long availableRoomNights;
        private BigDecimal occupancyRatePct;
        private BigDecimal occupancyRateChangePts;
        private BigDecimal adr;
        private BigDecimal revPar;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RevenueSeriesPoint {
        private String bucketKey;
        private String label;
        private BigDecimal netCash;
        private BigDecimal refund;
        private BigDecimal roomRevenue;
        private BigDecimal serviceRevenue;
        private BigDecimal invoicedTotal;
        private long bookingCount;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PaymentMethodBreakdown {
        private String method;
        private String label;
        private BigDecimal netAmount;
        private BigDecimal inflowAmount;
        private BigDecimal refundAmount;
        private long transactionCount;
        private BigDecimal sharePct;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StatusCountItem {
        private String code;
        private String label;
        private long count;
        private BigDecimal sharePct;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RoomTypeReportItem {
        private Integer roomTypeId;
        private String typeName;
        private long soldNights;
        private long bookingCount;
        private BigDecimal estimatedRoomRevenue;
        private BigDecimal sharePct;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ServiceReportItem {
        private Integer serviceId;
        private String serviceName;
        private String categoryName;
        private long usageCount;
        private long totalQuantity;
        private BigDecimal totalRevenue;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class OperationsSummary {
        private DepartmentMetric cleaning;
        private DepartmentMetric maintenance;
        private DepartmentMetric serviceRequests;
        private CashierShiftSummary cashierShifts;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DepartmentMetric {
        private long total;
        private long completed;
        private long pendingOrActive;
        private long canceled;
        private BigDecimal completionRatePct;
        private BigDecimal avgResolutionMinutes;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CashierShiftSummary {
        private long totalShifts;
        private long closedShifts;
        private long openShifts;
        private long shiftsWithDiscrepancy;
        private BigDecimal totalDiscrepancy;
    }
}
