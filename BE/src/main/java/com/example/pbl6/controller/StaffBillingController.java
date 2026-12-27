package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.billing.CancelBookingRequest;
import com.example.pbl6.dto.billing.CancellationRefundResponse;
import com.example.pbl6.dto.billing.ExtendBookingRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.ReconcilePaymentRequest;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.billing.TransferRoomRequest;
import com.example.pbl6.dto.billing.UnmatchedPaymentResponse;
import com.example.pbl6.service.CustomerBillingService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import com.example.pbl6.security.Roles;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/staff/billing")
@RequiredArgsConstructor
@PreAuthorize(Roles.SUPERVISORS)
public class StaffBillingController {

    private final CustomerBillingService billingService;
    private final com.example.pbl6.service.CashierShiftService cashierShiftService;

    /**
     * Lễ tân thực hiện Check-in nhận phòng cho khách
     */
    @PostMapping("/bookings/{bookingCode}/check-in")
    public ResponseEntity<ApiResponse<Void>> checkInGuest(
            @PathVariable String bookingCode,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        billingService.checkInGuest(bookingCode, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok("Check-in thành công cho khách. Phòng đã chuyển sang trạng thái OCCUPIED.", null));
    }

    /**
     * Check-out tại quầy: thu số dư còn lại (mặc định CASH, hỗ trợ tùy chọn chính sách trả sớm / hủy dịch vụ mở / quá hạn), xuất hóa đơn và chuyển phòng sang dọn dẹp.
     */
    @PostMapping("/bookings/{bookingCode}/check-out")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> checkOutGuest(
            @PathVariable String bookingCode,
            @RequestBody(required = false) SettlementRequest requestBody,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String method = (requestBody != null && StringUtils.hasText(requestBody.getPaymentMethod()))
                ? requestBody.getPaymentMethod().trim().toUpperCase()
                : "CASH";
        // Checkout collecting cash requires an open shared cashier shift
        if ("CASH".equalsIgnoreCase(method) && cashierShiftService.findSharedOpenShiftEntity().isEmpty()) {
            throw new IllegalStateException("Chưa mở ca thu ngân. Vui lòng mở ca thu ngân trước khi thực hiện check-out.");
        }
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        SettlementRequest request = SettlementRequest.builder()
                .paymentMethod(method)
                .amount(requestBody != null ? requestBody.getAmount() : null)
                .note((requestBody != null && StringUtils.hasText(requestBody.getNote()))
                        ? requestBody.getNote()
                        : "Thanh toán & check-out tại quầy")
                .earlyCheckoutPolicy(requestBody != null && StringUtils.hasText(requestBody.getEarlyCheckoutPolicy())
                        ? requestBody.getEarlyCheckoutPolicy()
                        : "FULL_STAY")
                .cancelOpenServiceRequests(requestBody != null ? requestBody.getCancelOpenServiceRequests() : Boolean.FALSE)
                .chargeOverstayNights(requestBody != null ? requestBody.getChargeOverstayNights() : Boolean.FALSE)
                .build();
        LiveFolioResponse folio = billingService.settleCheckout(bookingCode, request, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok("Check-out thành công. Phòng đã chuyển sang trạng thái dọn dẹp.", folio));
    }

    /**
     * Gia hạn ngày trả phòng (Extend Stay) cho đơn CONFIRMED hoặc CHECKED_IN
     */
    @PostMapping("/bookings/{bookingCode}/extend")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> extendBooking(
            @PathVariable String bookingCode,
            @Valid @RequestBody ExtendBookingRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        LiveFolioResponse folio = billingService.extendBooking(bookingCode, request, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok("Gia hạn ngày trả phòng thành công đến " + request.getNewCheckOutDate(), folio));
    }

    /**
     * Đổi phòng giữa kỳ lưu trú (Room Transfer) cho đơn đang CHECKED_IN
     */
    @PostMapping("/bookings/{bookingCode}/transfer-room")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> transferRoom(
            @PathVariable String bookingCode,
            @Valid @RequestBody TransferRoomRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        LiveFolioResponse folio = billingService.transferRoom(bookingCode, request, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok("Đổi phòng thành công cho đơn " + bookingCode, folio));
    }

    /**
     * Danh sách giao dịch chuyển khoản SePay sai nội dung mã đơn cần đối soát thủ công
     */
    @GetMapping("/unmatched-payments")
    public ResponseEntity<ApiResponse<List<UnmatchedPaymentResponse>>> getUnmatchedPayments() {
        return ResponseEntity.ok(ApiResponse.ok("Lấy danh sách giao dịch cần đối soát thành công", billingService.getUnmatchedSePayPayments()));
    }

    /**
     * Đối soát và gán giao dịch SePay sai nội dung vào đúng mã đơn đặt phòng
     */
    @PostMapping("/unmatched-payments/{auditLogId}/reconcile")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> reconcileUnmatchedPayment(
            @PathVariable Long auditLogId,
            @Valid @RequestBody ReconcilePaymentRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        LiveFolioResponse folio = billingService.reconcileUnmatchedPayment(auditLogId, request, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok("Đã đối soát và gán giao dịch vào đơn " + request.getBookingCode(), folio));
    }

    /**
     * Hủy đơn đặt phòng và áp dụng chính sách hoàn cọc tự động hoặc bảo lưu linh hoạt (Voucher / Điểm thưởng)
     */
    @PostMapping("/bookings/{bookingCode}/cancel-with-refund")
    public ResponseEntity<ApiResponse<CancellationRefundResponse>> cancelWithRefund(
            @PathVariable String bookingCode,
            @RequestParam(required = false) String reason,
            @RequestBody(required = false) CancelBookingRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        String staffUsername = userDetails != null ? userDetails.getUsername() : "staff";
        if (request == null) {
            request = CancelBookingRequest.builder()
                    .reason(StringUtils.hasText(reason) ? reason : "Khách yêu cầu hủy phòng")
                    .refundOption("CASH_REFUND")
                    .build();
        } else if (StringUtils.hasText(reason) && !StringUtils.hasText(request.getReason())) {
            request.setReason(reason);
        }
        CancellationRefundResponse response = billingService.cancelWithFlexibleOptions(bookingCode, request, staffUsername);
        return ResponseEntity.ok(ApiResponse.ok(response.getMessage(), response));
    }
}
