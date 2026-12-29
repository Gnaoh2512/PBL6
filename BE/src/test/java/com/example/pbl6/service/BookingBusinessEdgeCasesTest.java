package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.RoomStatus;
import com.example.pbl6.dto.billing.ExtendBookingRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.ReconcilePaymentRequest;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.billing.TransferRoomRequest;
import com.example.pbl6.dto.billing.UnmatchedPaymentResponse;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.SePayWebhookPayload;
import com.example.pbl6.dto.servicerequest.CreateServiceRequestDto;
import com.example.pbl6.entity.Booking;
import com.example.pbl6.entity.Room;
import com.example.pbl6.entity.RoomType;
import com.example.pbl6.entity.Service;
import com.example.pbl6.entity.ServiceRequest;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.repository.AuditLogRepository;
import com.example.pbl6.repository.BookingRepository;
import com.example.pbl6.repository.RoomCleaningRequestRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.repository.RoomTypeRepository;
import com.example.pbl6.repository.ServiceRepository;
import com.example.pbl6.repository.ServiceRequestRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@TestPropertySource(properties = {
        "hotel.bank.sepay-require-api-key=false",
        "spring.datasource.url=jdbc:h2:mem:booking_edge_cases_6_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "spring.sql.init.mode=never",
        "jwt.secret=booking-edge-cases-6-test-secret-key-at-least-32-bytes",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
class BookingBusinessEdgeCasesTest {

    @Autowired private CustomerBookingService customerBookingService;
    @Autowired private CustomerBillingService customerBillingService;
    @Autowired private ServiceRequestService serviceRequestService;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private ServiceRepository serviceRepository;
    @Autowired private ServiceRequestRepository serviceRequestRepository;
    @Autowired private RoomCleaningRequestRepository roomCleaningRequestRepository;
    @Autowired private AuditLogRepository auditLogRepository;

    private Room createRoom(String roomNumber, BigDecimal price, int capacity, String status) {
        RoomType rt = roomTypeRepository.save(RoomType.builder()
                .typeName("Type " + roomNumber)
                .capacity(capacity)
                .basePrice(price)
                .build());
        return roomRepository.save(Room.builder()
                .roomNumber(roomNumber)
                .roomType(rt)
                .floor(5)
                .status(status)
                .build());
    }

    @Test
    @DisplayName("Case 1: Cho phép đặt trước tương lai với phòng hôm nay đang OCCUPIED, nhưng vẫn chặn phòng MAINTENANCE")
    void futureBookingAllowedWhenOccupiedTodayButMaintenanceBlocked() {
        Room occupiedRoom = createRoom("B6-101", new BigDecimal("800000"), 2, RoomStatus.AVAILABLE.name());
        Room maintenanceRoom = createRoom("B6-102", new BigDecimal("800000"), 2, RoomStatus.MAINTENANCE.name());

        LocalDate today = LocalDate.now();
        BookingDetailResponse todayStay = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(occupiedRoom.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("Today Guest")
                        .phone("0933000001")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(todayStay.getBookingCode(), null);
        customerBillingService.checkInGuest(todayStay.getBookingCode(), "receptionist");
        assertThat(roomRepository.findById(occupiedRoom.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.OCCUPIED.name());

        // Tìm phòng cho tuần sau: phòng OCCUPIED hôm nay vẫn phải hiện trống, phòng MAINTENANCE bị ẩn
        LocalDate nextWeekIn = today.plusDays(6);
        LocalDate nextWeekOut = today.plusDays(8);
        List<Room> availableNextWeek = roomRepository.findAvailableRooms(
                nextWeekIn, nextWeekOut, null, 2, null, null, LocalDateTime.now().minusMinutes(15));
        assertThat(availableNextWeek).extracting(Room::getRoomId)
                .contains(occupiedRoom.getRoomId())
                .doesNotContain(maintenanceRoom.getRoomId());

        // Đặt trước phòng OCCUPIED cho tuần sau thành công
        BookingDetailResponse futureBooking = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(occupiedRoom.getRoomId())
                        .checkInDate(nextWeekIn)
                        .checkOutDate(nextWeekOut)
                        .guestCount(2)
                        .fullName("Future Guest")
                        .phone("0933000002")
                        .build(),
                null
        );
        assertThat(futureBooking.getBookingCode()).isNotBlank();

        // Đặt phòng đang MAINTENANCE bị chặn
        assertThatThrownBy(() -> customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(maintenanceRoom.getRoomId())
                        .checkInDate(nextWeekIn)
                        .checkOutDate(nextWeekOut)
                        .guestCount(2)
                        .fullName("Maint Guest")
                        .phone("0933000003")
                        .build(),
                null
        )).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Case 2: Gia hạn ngày trả phòng (Extend Stay) khi trống & chặn 409 khi trùng khách kế tiếp")
    void extendStaySucceedsWhenFreeAndRejectsOnConflict() {
        Room room = createRoom("B6-201", new BigDecimal("1000000"), 2, RoomStatus.AVAILABLE.name());
        LocalDate today = LocalDate.now();

        BookingDetailResponse stay1 = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Extend Guest")
                        .phone("0933000010")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay1.getBookingCode(), null);
        customerBillingService.checkInGuest(stay1.getBookingCode(), "receptionist");

        // Gia hạn từ +2 lên +4 -> thành công
        LiveFolioResponse extended = customerBillingService.extendBooking(
                stay1.getBookingCode(),
                ExtendBookingRequest.builder().newCheckOutDate(today.plusDays(4)).note("Ở thêm 2 đêm").build(),
                "receptionist"
        );
        assertThat(extended.getCheckOutDate()).isEqualTo(today.plusDays(4));
        assertThat(extended.getNights()).isEqualTo(4);
        assertThat(extended.getRoomCharge()).isEqualByComparingTo("4000000");

        // Khách 2 đặt nối đuôi từ +4 đến +6
        BookingDetailResponse stay2 = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today.plusDays(4))
                        .checkOutDate(today.plusDays(6))
                        .guestCount(2)
                        .fullName("Next Guest")
                        .phone("0933000011")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay2.getBookingCode(), null);

        // Khách 1 đòi gia hạn thêm sang +5 -> đụng Khách 2 -> 409 Conflict
        assertThatThrownBy(() -> customerBillingService.extendBooking(
                stay1.getBookingCode(),
                ExtendBookingRequest.builder().newCheckOutDate(today.plusDays(5)).build(),
                "receptionist"
        )).isInstanceOf(ConflictException.class);
    }

    @Test
    @DisplayName("Case 3: Chặn Check-out khi còn ServiceRequest đang mở & cho phép hủy tự động khi xác nhận")
    void checkoutBlockedByOpenServiceRequestUntilAutoCancelConfirmed() {
        Room room = createRoom("B6-301", new BigDecimal("1000000"), 2, RoomStatus.AVAILABLE.name());
        Service activeService = serviceRepository.findByIsActiveTrue().get(0);
        LocalDate today = LocalDate.now();

        BookingDetailResponse stay = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Open Service Guest")
                        .phone("0933000020")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay.getBookingCode(), null);
        customerBillingService.checkInGuest(stay.getBookingCode(), "receptionist");

        // Tạo 1 ServiceRequest đang PENDING
        CreateServiceRequestDto dto = new CreateServiceRequestDto();
        dto.setBookingId(stay.getBookingId());
        dto.setRoomId(room.getRoomId());
        dto.setServiceId(activeService.getServiceId());
        dto.setQuantity(1);
        dto.setNote("Mang lên phòng giúp");
        serviceRequestService.createRequest(dto, "receptionist");

        LiveFolioResponse folio = customerBillingService.getLiveFolio(stay.getBookingCode());
        assertThat(folio.getOpenServiceRequestsCount()).isEqualTo(1);

        // Chưa xác nhận hủy -> bị chặn 409 Conflict
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                stay.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").cancelOpenServiceRequests(false).build(),
                "receptionist"
        )).isInstanceOf(ConflictException.class);

        // Xác nhận tự động hủy các phiếu mở -> Check-out thành công & phiếu chuyển CANCELED
        LiveFolioResponse settled = customerBillingService.settleCheckout(
                stay.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").cancelOpenServiceRequests(true).build(),
                "receptionist"
        );
        assertThat(settled.getBookingStatus()).isEqualTo(BookingStatus.CHECKED_OUT.name());
        Booking bookingEntity = bookingRepository.findByBookingCode(stay.getBookingCode()).orElseThrow();
        List<ServiceRequest> requests = serviceRequestRepository.findByBooking_BookingId(bookingEntity.getBookingId());
        assertThat(requests).allMatch(sr -> "CANCELED".equalsIgnoreCase(sr.getStatus()));
    }

    @Test
    @DisplayName("Case 4: Đổi phòng giữa kỳ (Room Transfer) & Trả phòng sớm tính phí 50% các đêm còn lại")
    void roomTransferMidStayAndEarlyCheckoutWith50PercentFee() {
        Room stdRoom = createRoom("B6-401", new BigDecimal("1000000"), 2, RoomStatus.AVAILABLE.name());
        Room dlxRoom = createRoom("B6-402", new BigDecimal("2000000"), 2, RoomStatus.AVAILABLE.name());
        LocalDate today = LocalDate.now();

        BookingDetailResponse stay = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(stdRoom.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(3))
                        .guestCount(2)
                        .fullName("Transfer Guest")
                        .phone("0933000030")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay.getBookingCode(), null);
        customerBillingService.checkInGuest(stay.getBookingCode(), "receptionist");

        // Đổi sang phòng Deluxe ngay ngày đầu tiên
        LiveFolioResponse afterTransfer = customerBillingService.transferRoom(
                stay.getBookingCode(),
                TransferRoomRequest.builder().targetRoomId(dlxRoom.getRoomId()).reason("Nâng hạng phòng").build(),
                "receptionist"
        );
        assertThat(roomRepository.findById(stdRoom.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.CLEANING.name());
        assertThat(roomRepository.findById(dlxRoom.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.OCCUPIED.name());
        assertThat(afterTransfer.getRoomNumber()).isEqualTo("B6-402");
        assertThat(afterTransfer.isEarlyCheckoutEligible()).isTrue();
        // 3 đêm x 2tr = 6tr; trả sớm ngay sau 1 đêm: ở 1 đêm (2tr) + 50% của 2 đêm còn lại (2tr) = 4tr
        assertThat(afterTransfer.getEarlyCheckoutFeeEstimate()).isEqualByComparingTo("2000000");
        assertThat(afterTransfer.getEarlyCheckoutRoomChargeEstimate()).isEqualByComparingTo("4000000");

        // Check-out sớm với chế độ ACTUAL_PLUS_FEE (50%)
        LiveFolioResponse checkedOut = customerBillingService.settleCheckout(
                stay.getBookingCode(),
                SettlementRequest.builder()
                        .paymentMethod("BANK_TRANSFER")
                        .earlyCheckoutPolicy("ACTUAL_PLUS_FEE")
                        .build(),
                "receptionist"
        );
        assertThat(checkedOut.getBookingStatus()).isEqualTo(BookingStatus.CHECKED_OUT.name());
        assertThat(checkedOut.getRoomCharge()).isEqualByComparingTo("4000000");
        assertThat(roomRepository.findById(dlxRoom.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.CLEANING.name());
        assertThat(roomCleaningRequestRepository.findByRoom_RoomId(stdRoom.getRoomId())).isNotEmpty();
    }

    @Test
    @DisplayName("Case 5: Đặt nhiều phòng trong cùng 1 đơn (Multi-room) tính tổng giá, Check-in & Check-out đồng bộ")
    void multiRoomGroupBookingLifecycle() {
        Room r1 = createRoom("B6-501", new BigDecimal("500000"), 2, RoomStatus.AVAILABLE.name());
        Room r2 = createRoom("B6-502", new BigDecimal("800000"), 2, RoomStatus.AVAILABLE.name());
        LocalDate today = LocalDate.now();

        // Truyền ngược thứ tự roomIds [r2, r1] để kiểm tra khóa tăng dần chống deadlock
        BookingDetailResponse groupBooking = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomIds(List.of(r2.getRoomId(), r1.getRoomId()))
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(4)
                        .fullName("Family Group")
                        .phone("0933000040")
                        .build(),
                null
        );

        // Tổng tiền phòng = (500k + 800k) * 2 đêm = 2,600,000; cọc 30% = 780,000
        assertThat(groupBooking.getRooms()).hasSize(2);
        assertThat(groupBooking.getTotalRoomCharge()).isEqualByComparingTo("2600000");
        assertThat(groupBooking.getDepositRequired()).isEqualByComparingTo("780000");
        assertThat(groupBooking.getRoomNumber()).contains("B6-501").contains("B6-502");

        customerBookingService.confirmDepositManual(groupBooking.getBookingCode(), null);
        customerBillingService.checkInGuest(groupBooking.getBookingCode(), "receptionist");

        assertThat(roomRepository.findById(r1.getRoomId()).orElseThrow().getStatus()).isEqualTo(RoomStatus.OCCUPIED.name());
        assertThat(roomRepository.findById(r2.getRoomId()).orElseThrow().getStatus()).isEqualTo(RoomStatus.OCCUPIED.name());

        LiveFolioResponse folio = customerBillingService.getLiveFolio(groupBooking.getBookingCode());
        assertThat(folio.getRoomCharge()).isEqualByComparingTo("2600000");

        customerBillingService.settleCheckout(
                groupBooking.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").build(),
                "receptionist"
        );
        assertThat(roomRepository.findById(r1.getRoomId()).orElseThrow().getStatus()).isEqualTo(RoomStatus.CLEANING.name());
        assertThat(roomRepository.findById(r2.getRoomId()).orElseThrow().getStatus()).isEqualTo(RoomStatus.CLEANING.name());
    }

    @Test
    @DisplayName("Case 6: Lưu giao dịch SePay sai nội dung để đối soát thủ công & cảnh báo chuyển khoản dư tiền (Overpayment)")
    void unmatchedSePayReconciliationAndOverpaymentAlert() {
        Room room = createRoom("B6-601", new BigDecimal("1000000"), 2, RoomStatus.AVAILABLE.name());
        LocalDate today = LocalDate.now();

        BookingDetailResponse stay = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("SePay Typo Guest")
                        .phone("0933000050")
                        .build(),
                null
        );

        // 1. Gửi webhook SePay sai nội dung mã đơn (không khớp đơn nào)
        SePayWebhookPayload wrongPayload = new SePayWebhookPayload();
        wrongPayload.setId(998877L);
        wrongPayload.setTransferType("in");
        wrongPayload.setTransferAmount(new BigDecimal("300000"));
        wrongPayload.setReferenceCode("FT-TYPO-998877");
        wrongPayload.setContent("SEVQR PBL6 BK-WRONG-CODE");

        boolean matched = customerBookingService.processSePayWebhook(wrongPayload, null);
        assertThat(matched).isFalse();

        List<UnmatchedPaymentResponse> unmatchedList = customerBillingService.getUnmatchedSePayPayments();
        UnmatchedPaymentResponse entry = unmatchedList.stream()
                .filter(u -> "FT-TYPO-998877".equals(u.getReferenceCode()))
                .findFirst()
                .orElseThrow();
        assertThat(entry.getStatus()).isEqualTo("OPEN");
        assertThat(entry.getAmount()).isEqualByComparingTo("300000");

        // 2. Lễ tân đối soát gán giao dịch sai nội dung vào đúng đơn -> đơn tự chuyển CONFIRMED
        LiveFolioResponse afterReconcile = customerBillingService.reconcileUnmatchedPayment(
                entry.getAuditLogId(),
                ReconcilePaymentRequest.builder()
                        .bookingCode(stay.getBookingCode())
                        .paymentType("DEPOSIT")
                        .note("Khách đưa biên lai tại quầy")
                        .build(),
                "receptionist"
        );
        assertThat(afterReconcile.getBookingStatus()).isEqualTo(BookingStatus.CONFIRMED.name());
        assertThat(afterReconcile.getDepositPaid()).isEqualByComparingTo("300000");

        // Không cho đối soát lại cùng 1 bản ghi lần 2
        assertThatThrownBy(() -> customerBillingService.reconcileUnmatchedPayment(
                entry.getAuditLogId(),
                ReconcilePaymentRequest.builder().bookingCode(stay.getBookingCode()).build(),
                "receptionist"
        )).isInstanceOf(IllegalStateException.class);

        // 3. Check-in rồi chuyển khoản DƯ tiền (tổng hóa đơn 1.100.000đ, cọc 300k, chuyển thêm 1.500.000đ -> dư 700.000đ)
        customerBillingService.checkInGuest(stay.getBookingCode(), "receptionist");
        LiveFolioResponse overpaidFolio = customerBillingService.settleCheckout(
                stay.getBookingCode(),
                SettlementRequest.builder()
                        .paymentMethod("BANK_TRANSFER")
                        .amount(new BigDecimal("1500000"))
                        .note("Khách chuyển dư")
                        .build(),
                "receptionist"
        );
        assertThat(overpaidFolio.getOverpaidAmount()).isEqualByComparingTo("700000");
        assertThat(auditLogRepository.findByModuleNameAndActionTypeOrderByLoggedAtDesc("CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND"))
                .isNotEmpty();
    }
}
