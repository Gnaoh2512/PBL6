package com.example.pbl6.dto.billing;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReconcilePaymentRequest {
    @NotBlank(message = "Mã đơn đặt phòng cần gán không được để trống")
    private String bookingCode;

    /**
     * DEPOSIT (mặc định nếu đơn đang PENDING_DEPOSIT) hoặc SETTLEMENT (nếu đơn đang CHECKED_IN)
     */
    private String paymentType;

    private String note;
}
