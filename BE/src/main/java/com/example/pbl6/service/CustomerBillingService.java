package com.example.pbl6.service;

import com.example.pbl6.dto.billing.CancelBookingRequest;
import com.example.pbl6.dto.billing.CancellationRefundResponse;
import com.example.pbl6.dto.billing.ExtendBookingRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.ReconcilePaymentRequest;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.billing.TransferRoomRequest;
import com.example.pbl6.dto.billing.UnmatchedPaymentResponse;
import com.example.pbl6.dto.service.ServiceOrderRequest;
import com.example.pbl6.dto.service.ServiceResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;

import java.math.BigDecimal;
import java.util.List;

public interface CustomerBillingService {

    /**
     * Lấy danh mục dịch vụ đang hoạt động của khách sạn (F&B, Giặt là, Spa...)
     */
    List<ServiceResponse> getActiveServices(Integer categoryId);

    /**
     * Gọi dịch vụ phòng trong thời gian lưu trú
     */
    ServiceUsageResponse orderInStayService(ServiceOrderRequest request, String username);

    /**
     * Lấy chi tiết Hóa đơn trực tiếp theo thời gian thực (Live Folio)
     * Tiền phòng + Dịch vụ + 10% VAT - Tiền cọc đã nộp = Số tiền còn lại + Mã VietQR tất toán
     */
    LiveFolioResponse getLiveFolio(String bookingCode);

    boolean isBookingOwnedBy(String bookingCode, String username);

    /**
     * Thực hiện Check-in cho khách (Đổi phòng sang OCCUPIED, đơn sang CHECKED_IN)
     */
    void checkInGuest(String bookingCode, String staffUsername);

    /**
     * Tất toán hóa đơn và Checkout (CASH hoặc BANK_TRANSFER)
     */
    LiveFolioResponse settleCheckout(String bookingCode, SettlementRequest request, String cashierUsername);

    /**
     * Xử lý webhook thanh toán tất toán từ SePay/Ngân hàng
     */
    boolean processSettlementWebhook(String bookingCode, BigDecimal amount, String referenceCode);

    /**
     * Hủy đặt phòng theo chính sách hoàn cọc linh hoạt (hoàn tiền, đổi sang Voucher hoặc Điểm thưởng)
     */
    CancellationRefundResponse cancelWithFlexibleOptions(String bookingCode, CancelBookingRequest request, String username);

    /**
     * Gia hạn ngày trả phòng (Extend Stay) cho đơn CONFIRMED hoặc CHECKED_IN sau khi kiểm tra không trùng lịch
     */
    LiveFolioResponse extendBooking(String bookingCode, ExtendBookingRequest request, String staffUsername);

    /**
     * Đổi phòng giữa kỳ lưu trú (Room Transfer) cho đơn đang CHECKED_IN
     */
    LiveFolioResponse transferRoom(String bookingCode, TransferRoomRequest request, String staffUsername);

    /**
     * Danh sách các giao dịch chuyển khoản SePay sai nội dung mã đơn cần đối soát thủ công
     */
    List<UnmatchedPaymentResponse> getUnmatchedSePayPayments();

    /**
     * Lễ tân/Quản lý đối soát và gán giao dịch SePay sai nội dung vào đúng mã đơn đặt phòng
     */
    LiveFolioResponse reconcileUnmatchedPayment(Long auditLogId, ReconcilePaymentRequest request, String staffUsername);
}
