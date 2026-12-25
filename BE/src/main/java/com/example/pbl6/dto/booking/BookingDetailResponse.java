package com.example.pbl6.dto.booking;

import com.example.pbl6.dto.room.RoomTypeResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;
import com.example.pbl6.dto.servicerequest.ServiceRequestResponse;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BookingDetailResponse {
    private Integer bookingId;
    private String bookingCode;
    private String status; // PENDING_DEPOSIT, CONFIRMED, CHECKED_IN, CHECKED_OUT, CANCELED, EXPIRED

    // Thông tin khách hàng
    private Integer customerId;
    private String customerName;
    private String customerPhone;
    private String customerEmail;
    private String idNumber;

    // Thông tin phòng (tương thích ngược với đơn 1 phòng; đơn nhiều phòng nối bằng dấu phẩy)
    private Integer roomId;
    private String roomNumber;
    private Integer floor;
    private RoomTypeResponse roomType;

    // Danh sách chi tiết các phòng trong đơn (hỗ trợ đặt nhiều phòng & lịch sử đổi phòng)
    @Builder.Default
    private List<BookingRoomItem> rooms = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BookingRoomItem {
        private Integer bookingRoomId;
        private Integer roomId;
        private String roomNumber;
        private Integer floor;
        private String roomTypeName;
        private BigDecimal priceApplied;
        private LocalDate plannedCheckin;
        private LocalDate plannedCheckout;
        private String status;
    }

    // Chi tiết ngày & khách
    private LocalDate checkInDate;
    private LocalDate checkOutDate;
    private long nights;
    private Integer guestCount;
    private String note;

    // Thông tin tài chính
    private BigDecimal priceAppliedPerNight;
    private BigDecimal totalRoomCharge;
    private BigDecimal depositRequired;
    private BigDecimal depositPaid;

    // Danh sách dịch vụ chi tiết gắn liền với lượt đặt phòng (Guest Portal)
    @Builder.Default
    private List<ServiceUsageResponse> servicesUsed = new ArrayList<>();

    @Builder.Default
    private List<ServiceRequestResponse> serviceRequests = new ArrayList<>();

    // Mã VietQR chuyển khoản (nếu đang ở trạng thái PENDING_DEPOSIT)
    private BankTransferQrResponse qrInfo;

    private LocalDateTime createdAt;
    private LocalDateTime expiredAt;
}
