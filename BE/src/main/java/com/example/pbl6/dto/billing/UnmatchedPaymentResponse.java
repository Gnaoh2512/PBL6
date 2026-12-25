package com.example.pbl6.dto.billing;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UnmatchedPaymentResponse {
    private Long auditLogId;
    private String referenceCode;
    private BigDecimal amount;
    private String content;
    private String status; // OPEN | RECONCILED
    private String reconciledBookingCode;
    private LocalDateTime loggedAt;
}
