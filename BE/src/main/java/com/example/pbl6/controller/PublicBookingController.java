package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.PaymentStatusResponse;
import com.example.pbl6.dto.booking.SePayWebhookPayload;
import com.example.pbl6.security.Roles;
import com.example.pbl6.service.CustomerBookingService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Slf4j
@RestController
@RequiredArgsConstructor
public class PublicBookingController {

    private final CustomerBookingService customerBookingService;

    @Value("${hotel.demo.simulate-enabled:false}")
    private boolean simulateEnabled;

    /**
     * Khách hàng đã đăng nhập (ROLE_CUSTOMER) đặt phòng trực tuyến & nhận mã VietQR nộp cọc
     */
    @PostMapping("/api/public/bookings")
    @PreAuthorize(Roles.CUSTOMER_ONLY)
    public ResponseEntity<ApiResponse<BookingDetailResponse>> createBooking(
            @Valid @RequestBody BookingCreateRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            Authentication authentication) {

        String currentUsername = authentication != null && authentication.isAuthenticated()
                ? authentication.getName()
                : null;

        BookingDetailResponse response = customerBookingService.createBooking(request, currentUsername, idempotencyKey);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Khởi tạo đơn đặt phòng thành công. Vui lòng chuyển khoản tiền cọc để giữ phòng!", response));
    }

    /**
     * Kiểm tra trạng thái nộp cọc theo thời gian thực (Polling API mỗi 3 giây)
     */
    @GetMapping("/api/public/bookings/{bookingCode}/payment-status")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> getPaymentStatus(@PathVariable String bookingCode) {
        PaymentStatusResponse response = customerBookingService.getPaymentStatus(bookingCode);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    /**
     * Cổng tiếp nhận Webhook tự động từ dịch vụ SePay / VietQR khi có tiền về
     */
    @PostMapping({
            "/api/public/bookings/sepay-webhook",
            "/api/public/sepay-webhook",
            "/api/v1/webhooks/sepay"
    })
    public ResponseEntity<Map<String, Object>> handleSePayWebhook(
            @RequestBody SePayWebhookPayload payload,
            @RequestHeader(value = "Authorization", required = false) String authHeader) {

        boolean success = customerBookingService.processSePayWebhook(payload, authHeader);
        return ResponseEntity.ok(Map.of(
                "success", success,
                "message", success ? "Xử lý webhook thành công" : "Bỏ qua hoặc không khớp giao dịch"
        ));
    }

    /**
     * Giả lập nộp tiền cọc thành công (Dành riêng cho dev / demo thuyết trình đồ án)
     */
    @PostMapping("/api/public/bookings/{bookingCode}/simulate-deposit")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> simulateDeposit(@PathVariable String bookingCode) {
        if (!simulateEnabled) {
            throw new AccessDeniedException("Chức năng giả lập thanh toán chỉ khả dụng ở môi trường phát triển/demo");
        }
        PaymentStatusResponse response = customerBookingService.simulateDeposit(bookingCode);
        return ResponseEntity.ok(ApiResponse.ok("Giả lập nộp cọc thành công!", response));
    }
}
