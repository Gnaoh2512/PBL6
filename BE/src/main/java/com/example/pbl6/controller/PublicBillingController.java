package com.example.pbl6.controller;

import com.example.pbl6.exception.ResourceNotFoundException;
import org.springframework.security.access.prepost.PreAuthorize;
import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.service.ServiceOrderRequest;
import com.example.pbl6.dto.service.ServiceResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;
import com.example.pbl6.service.CustomerBillingService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/public")
@RequiredArgsConstructor
public class PublicBillingController {

    private final CustomerBillingService billingService;

    @Value("${hotel.demo.simulate-enabled:false}")
    private boolean simulateEnabled;

    /**
     * Lấy danh mục dịch vụ (Ẩm thực, Nước uống, Giặt ủi...)
     */
    @GetMapping("/services")
    public ResponseEntity<ApiResponse<List<ServiceResponse>>> getServices(
            @RequestParam(required = false) Integer categoryId
    ) {
        List<ServiceResponse> services = billingService.getActiveServices(categoryId);
        return ResponseEntity.ok(ApiResponse.ok("Lấy danh mục dịch vụ thành công", services));
    }

    /**
     * Khách hàng gọi dịch vụ khi đang lưu trú theo mã đơn
     */
    @PostMapping("/services/order")
    @PreAuthorize("hasAnyRole('CUSTOMER','HOUSEKEEPING','MAINTENANCE','MANAGER','RECEPTIONIST','SERVICE_STAFF')")
    public ResponseEntity<ApiResponse<ServiceUsageResponse>> orderInStayService(
            @Valid @RequestBody ServiceOrderRequest request,
            Authentication authentication
    ) {
        String actor = authentication.getName();
        ServiceUsageResponse response = billingService.orderInStayService(request, actor);
        return ResponseEntity.ok(ApiResponse.ok("Gọi dịch vụ phòng thành công! Dịch vụ đã được ghi nhận vào hóa đơn.", response));
    }

    /**
     * Tra cứu Hóa đơn trực tiếp theo thời gian thực (Real-time Live Folio)
     */
    @GetMapping("/bookings/{bookingCode}/folio")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> getLiveFolio(
            @PathVariable String bookingCode,
            Authentication authentication
    ) {
        boolean isCustomer = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_CUSTOMER".equals(a.getAuthority()));
        if (isCustomer && !billingService.isBookingOwnedBy(bookingCode, authentication.getName())) {
            throw new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode);
        }
        LiveFolioResponse folio = billingService.getLiveFolio(bookingCode);
        boolean isAuthenticated = authentication != null && authentication.isAuthenticated();
        if (!isAuthenticated && folio != null && folio.getCustomerPhone() != null) {
            folio.setCustomerPhone(maskPhone(folio.getCustomerPhone()));
        }
        return ResponseEntity.ok(ApiResponse.ok("Tra cứu hóa đơn lưu trú thành công", folio));
    }

    private static String maskPhone(String phone) {
        String trimmed = phone.trim();
        if (trimmed.length() <= 5 || "N/A".equalsIgnoreCase(trimmed)) {
            return trimmed;
        }
        return trimmed.substring(0, 3) + "****" + trimmed.substring(trimmed.length() - 3);
    }

    /**
     * Giả lập thanh toán tất toán qua ngân hàng khi trả phòng (Dùng cho Demo/Kiểm thử)
     */
    @PostMapping("/bookings/{bookingCode}/simulate-settlement")
    public ResponseEntity<ApiResponse<LiveFolioResponse>> simulateSettlement(
            @PathVariable String bookingCode
    ) {
        if (!simulateEnabled) {
            throw new AccessDeniedException("Chức năng giả lập tất toán chỉ khả dụng ở môi trường phát triển/demo");
        }
        SettlementRequest request = SettlementRequest.builder()
                .paymentMethod("BANK_TRANSFER")
                .note("Giả lập thanh toán tất toán qua VietQR Ngân hàng")
                .build();
        LiveFolioResponse response = billingService.settleCheckout(bookingCode, request, "SIMULATOR_BANK");
        return ResponseEntity.ok(ApiResponse.ok("Giả lập tất toán thành công! Hóa đơn đã hoàn tất và khách đã check-out.", response));
    }

}
