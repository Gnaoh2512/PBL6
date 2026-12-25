package com.example.pbl6.dto.billing;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SettlementRequest {
    /**
     * Phương thức thanh toán: BANK_TRANSFER, CASH, CREDIT_CARD
     */
    @Builder.Default
    private String paymentMethod = "CASH";

    /**
     * Số tiền thanh toán (nếu null, hệ thống tự động thanh toán toàn bộ số dư còn lại)
     */
    private BigDecimal amount;

    private String note;

    /**
     * Chính sách trả phòng sớm:
     * - FULL_STAY (mặc định): Thanh toán đủ 100% theo số đêm đã đặt ban đầu.
     * - ACTUAL_PLUS_FEE: Tính theo số đêm ở thực tế + 50% phí trả sớm trên các đêm còn lại.
     */
    @Builder.Default
    private String earlyCheckoutPolicy = "FULL_STAY";

    /**
     * Cho phép tự động hủy các ServiceRequest đang PENDING / IN_PROGRESS khi Check-out.
     * Nếu false/null và vẫn còn phiếu mở -> chặn Check-out với 409 Conflict.
     */
    private Boolean cancelOpenServiceRequests;

    /**
     * Nếu khách quá hạn trả phòng (today > checkOutDate) và bật true -> tự cộng thêm số đêm quá hạn vào tiền phòng.
     */
    private Boolean chargeOverstayNights;
}
