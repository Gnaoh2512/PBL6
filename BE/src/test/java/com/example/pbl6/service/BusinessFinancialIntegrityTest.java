package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.InvoiceStatus;
import com.example.pbl6.common.enums.RoomStatus;
import com.example.pbl6.dto.adminroom.RoomRequest;
import com.example.pbl6.dto.billing.CancelBookingRequest;
import com.example.pbl6.dto.billing.ExtendBookingRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.billing.TransferRoomRequest;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.SePayWebhookPayload;
import com.example.pbl6.dto.booking.WalkInBookingRequest;
import com.example.pbl6.dto.cashier.OpenCashierShiftRequest;
import com.example.pbl6.dto.servicerequest.CreateServiceRequestDto;
import com.example.pbl6.dto.servicerequest.ServiceRequestResponse;
import com.example.pbl6.dto.voucher.VoucherCreateRequest;
import com.example.pbl6.entity.*;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.repository.*;
import com.example.pbl6.security.CustomUserDetails;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:business_financial_integrity_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "spring.sql.init.mode=never",
        "jwt.secret=business-financial-integrity-test-secret-key-at-least-32-bytes",
        "hotel.bank.sepay-require-api-key=false",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
class BusinessFinancialIntegrityTest {

    @Autowired private CustomerBookingService customerBookingService;
    @Autowired private StaffBookingService staffBookingService;
    @Autowired private CustomerBillingService customerBillingService;
    @Autowired private ServiceRequestService serviceRequestService;
    @Autowired private VoucherService voucherService;
    @Autowired private RoomAdminService roomAdminService;
    @Autowired private LoyaltyService loyaltyService;
    @Autowired private CashierShiftService cashierShiftService;

    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private BookingRoomRepository bookingRoomRepository;
    @Autowired private InvoiceRepository invoiceRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private VoucherRepository voucherRepository;
    @Autowired private ServiceRepository serviceRepository;
    @Autowired private ServiceUsageRepository serviceUsageRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private LoyaltyTransactionRepository loyaltyTransactionRepository;
    @Autowired private CustomerLoyaltyRepository customerLoyaltyRepository;
    @Autowired private JdbcTemplate jdbcTemplate;

    private Room createRoom(String roomNumber, BigDecimal price) {
        RoomType type = roomTypeRepository.save(RoomType.builder()
                .typeName("Integrity Type " + roomNumber)
                .capacity(2)
                .basePrice(price)
                .description("Room type for business/financial integrity test")
                .build());
        return roomRepository.save(Room.builder()
                .roomNumber(roomNumber)
                .roomType(type)
                .floor(7)
                .status(RoomStatus.AVAILABLE.name())
                .build());
    }

    @Test
    @DisplayName("BF-01: Chặn Check-out khi thu thiếu tiền hoặc số tiền âm; chỉ cho chốt PAID khi thu đủ")
    void settleCheckout_rejectsUnderpaymentAndNegativeAmount() {
        Room room = createRoom("BF-101", new BigDecimal("1000000"));
        LocalDate today = LocalDate.now();

        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Underpay Guest")
                        .phone("0977000001")
                        .build(),
                null
        );
        // 2 nights * 1M = 2M, deposit 30% = 600k, VAT 10% = 200k => total = 2.2M, remaining = 1.6M
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");

        // Âm tiền -> bị chặn
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").amount(new BigDecimal("-100000")).build(),
                "receptionist"
        )).isInstanceOf(IllegalArgumentException.class);

        // Trả thiếu (500k < 1.6M) -> bị chặn, đơn vẫn CHECKED_IN, hóa đơn vẫn DRAFT, phòng vẫn OCCUPIED
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").amount(new BigDecimal("500000")).build(),
                "receptionist"
        )).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("nhỏ hơn số dư cần tất toán");

        Booking stillCheckedIn = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(stillCheckedIn.getStatus()).isEqualTo(BookingStatus.CHECKED_IN.name());
        assertThat(roomRepository.findById(room.getRoomId()).orElseThrow().getStatus()).isEqualTo(RoomStatus.OCCUPIED.name());

        Invoice stillDraft = invoiceRepository.findByBooking_BookingId(stillCheckedIn.getBookingId()).get(0);
        assertThat(stillDraft.getStatus()).isEqualTo(InvoiceStatus.DRAFT.name());

        // Trả đúng số dư 1.6M -> chốt PAID thành công
        LiveFolioResponse settled = customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").amount(new BigDecimal("1600000")).build(),
                "receptionist"
        );
        assertThat(settled.getBookingStatus()).isEqualTo(BookingStatus.CHECKED_OUT.name());
        assertThat(settled.getRemainingBalance()).isEqualByComparingTo(BigDecimal.ZERO);
        Invoice paid = invoiceRepository.findByBooking_BookingId(stillCheckedIn.getBookingId()).get(0);
        assertThat(paid.getStatus()).isEqualTo(InvoiceStatus.PAID.name());
        assertThat(paid.getTotalAmount()).isEqualByComparingTo("2200000");
    }

    @Test
    @DisplayName("BF-02: Đặt dịch vụ qua ServiceRequestService đồng bộ ServiceUsage vào LiveFolio, chặn checkout khi DELIVERING & tính tiền đúng khi COMPLETED/CANCELED")
    void serviceRequestCreate_syncsServiceUsageAndBillingAndBlocksWhenDelivering() {
        Room room = createRoom("BF-102", new BigDecimal("1000000"));
        com.example.pbl6.entity.Service activeService = serviceRepository.findByIsActiveTrue().stream()
                .filter(s -> s.getUnitPrice() != null && s.getUnitPrice().compareTo(BigDecimal.ZERO) > 0)
                .findFirst()
                .orElseThrow();
        BigDecimal unitPrice = activeService.getUnitPrice();
        LocalDate today = LocalDate.now();

        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("Service Billing Guest")
                        .phone("0977000002")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");

        // Tạo 2 ServiceRequest (mỗi cái qty=2) qua ServiceRequestService
        CreateServiceRequestDto dto = new CreateServiceRequestDto();
        dto.setBookingId(created.getBookingId());
        dto.setRoomId(room.getRoomId());
        dto.setServiceId(activeService.getServiceId());
        dto.setQuantity(2);
        dto.setNote("Yêu cầu 1");
        ServiceRequestResponse sr1 = serviceRequestService.createRequest(dto, "receptionist");

        CreateServiceRequestDto dto2 = new CreateServiceRequestDto();
        dto2.setBookingId(created.getBookingId());
        dto2.setRoomId(room.getRoomId());
        dto2.setServiceId(activeService.getServiceId());
        dto2.setQuantity(1);
        dto2.setNote("Yêu cầu 2 sẽ hủy");
        ServiceRequestResponse sr2 = serviceRequestService.createRequest(dto2, "receptionist");

        BigDecimal expectedThreeUnits = unitPrice.multiply(BigDecimal.valueOf(3));
        LiveFolioResponse folioBeforeCancel = customerBillingService.getLiveFolio(created.getBookingCode());
        assertThat(folioBeforeCancel.getServiceCharge()).isEqualByComparingTo(expectedThreeUnits);
        assertThat(serviceUsageRepository.findByBooking_BookingId(created.getBookingId())).hasSize(2);

        // Hủy yêu cầu 2 -> serviceCharge giảm xuống còn 2 đơn vị
        serviceRequestService.cancelRequest(sr2.getServiceRequestId(), "receptionist");
        BigDecimal expectedTwoUnits = unitPrice.multiply(BigDecimal.valueOf(2));
        LiveFolioResponse folioAfterCancel = customerBillingService.getLiveFolio(created.getBookingCode());
        assertThat(folioAfterCancel.getServiceCharge()).isEqualByComparingTo(expectedTwoUnits);

        // Chuyển sr1 sang DELIVERING -> vẫn phải chặn checkout 409 Conflict!
        jdbcTemplate.update("UPDATE service_request SET status = 'DELIVERING' WHERE service_request_id = ?", sr1.getServiceRequestId());
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").cancelOpenServiceRequests(false).build(),
                "receptionist"
        )).isInstanceOf(ConflictException.class);

        // Hoàn tất sr1 -> checkout thành công và hóa đơn PAID ghi nhận đúng tiền dịch vụ 2 đơn vị
        serviceRequestService.completeRequest(sr1.getServiceRequestId(), "receptionist");
        LiveFolioResponse checkedOut = customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").build(),
                "receptionist"
        );
        assertThat(checkedOut.getServiceCharge()).isEqualByComparingTo(expectedTwoUnits);
        Invoice paid = invoiceRepository.findByBooking_BookingId(created.getBookingId()).get(0);
        assertThat(paid.getServiceCharge()).isEqualByComparingTo(expectedTwoUnits);
        assertThat(paid.getStatus()).isEqualTo(InvoiceStatus.PAID.name());
    }

    @Test
    @DisplayName("BF-03: Job NO_SHOW phải tự hủy hóa đơn DRAFT và chặn hoàn cọc/đổi voucher trên đơn NO_SHOW")
    void noShowCancelsDraftInvoiceAndBlocksFlexibleCancelRefund() {
        Room room = createRoom("BF-103", new BigDecimal("1000000"));
        LocalDate today = LocalDate.now();

        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("NoShow Refund Tester")
                        .phone("0977000003")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);

        // Đẩy ngày check-in về quá khứ để kích hoạt markNoShowBookings()
        jdbcTemplate.update("UPDATE booking SET check_in_date = ? WHERE booking_id = ?",
                java.sql.Date.valueOf(today.minusDays(1)), created.getBookingId());

        int marked = customerBookingService.markNoShowBookings();
        assertThat(marked).isGreaterThanOrEqualTo(1);

        Booking bookingAfter = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(bookingAfter.getStatus()).isEqualTo(BookingStatus.NO_SHOW.name());

        // Hóa đơn DRAFT phải tự động chuyển CANCELED
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(bookingAfter.getBookingId());
        assertThat(invoices).isNotEmpty();
        assertThat(invoices).allMatch(inv -> InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()));

        // Chặn gọi hủy linh hoạt (CREDIT_VOUCHER / LOYALTY_POINTS / CASH_REFUND) trên đơn NO_SHOW
        for (String opt : List.of("CREDIT_VOUCHER", "LOYALTY_POINTS", "CASH_REFUND")) {
            assertThatThrownBy(() -> customerBillingService.cancelWithFlexibleOptions(
                    created.getBookingCode(),
                    CancelBookingRequest.builder().refundOption(opt).reason("Cố tình hủy sau no-show").build(),
                    "receptionist"
            )).isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("NO_SHOW");
        }

        // Không có voucher bảo lưu cọc nào bị sinh ra
        long rfVouchers = voucherRepository.findAll().stream()
                .filter(v -> v.getVoucherCode() != null && v.getVoucherCode().contains(created.getBookingCode().toUpperCase()))
                .count();
        assertThat(rfVouchers).isZero();
    }

    @Test
    @DisplayName("BF-04: Voucher % tự động tính lại khi gia hạn và trả phòng sớm (ACTUAL_PLUS_FEE) + Đổi phòng khi đang overstay không bị 0 đêm")
    void dynamicPercentageVoucherOnExtendAndEarlyCheckout_andOverstayRoomTransfer() {
        Room roomA = createRoom("BF-104A", new BigDecimal("1000000"));
        Room roomB = createRoom("BF-104B", new BigDecimal("1200000"));
        LocalDate today = LocalDate.now();

        Voucher pct10 = voucherRepository.save(Voucher.builder()
                .voucherCode("BFDYN10")
                .voucherName("Giảm 10% động")
                .discountType("PERCENTAGE")
                .discountValue(new BigDecimal("10"))
                .minOrderAmount(new BigDecimal("1000000"))
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(30))
                .usageLimit(10)
                .usedCount(0)
                .isActive(true)
                .build());

        // Đặt 4 đêm = 4,000,000đ -> giảm 10% = 400,000đ
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(roomA.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(4))
                        .guestCount(2)
                        .fullName("Dynamic Voucher Guest")
                        .phone("0977000004")
                        .voucherCode(pct10.getVoucherCode())
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");

        // 1. Gia hạn thêm 1 đêm (tổng 5 đêm = 5,000,000đ) -> DRAFT invoice & LiveFolio phải đồng bộ discount = 500,000đ
        LiveFolioResponse extendedFolio = customerBillingService.extendBooking(
                created.getBookingCode(),
                ExtendBookingRequest.builder().newCheckOutDate(today.plusDays(5)).note("Ở thêm 1 đêm").build(),
                "receptionist"
        );
        assertThat(extendedFolio.getRoomCharge()).isEqualByComparingTo("5000000");
        assertThat(extendedFolio.getDiscountAmount()).isEqualByComparingTo("500000");

        Invoice draftAfterExtend = invoiceRepository.findByBooking_BookingId(created.getBookingId()).get(0);
        assertThat(draftAfterExtend.getRoomCharge()).isEqualByComparingTo("5000000");
        assertThat(draftAfterExtend.getDiscountAmount()).isEqualByComparingTo("500000");

        // 2. Trả phòng sớm ngay ngày 1 theo ACTUAL_PLUS_FEE: 1 đêm ở (1M) + 50% * 4 đêm chưa ở (2M) = 3,000,000đ
        // Voucher 10% phải tính lại trên 3,000,000đ = 300,000đ (không đóng băng ở 400k hay 500k!)
        LiveFolioResponse earlySettled = customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder()
                        .paymentMethod("BANK_TRANSFER")
                        .earlyCheckoutPolicy("ACTUAL_PLUS_FEE")
                        .build(),
                "receptionist"
        );
        assertThat(earlySettled.getRoomCharge()).isEqualByComparingTo("3000000");
        assertThat(earlySettled.getDiscountAmount()).isEqualByComparingTo("300000");
        assertThat(earlySettled.getTotalAmount()).isEqualByComparingTo("3000000"); // 3M + 300k VAT - 300k voucher

        // 3. Kịch bản đổi phòng khi khách đang ở quá hạn (overstay: checkOutDate = hôm qua)
        roomAdminService.updateRoomStatus(roomA.getRoomId(), RoomStatus.AVAILABLE.name());
        BookingDetailResponse overstayBooking = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(roomA.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("Overstay Transfer Guest")
                        .phone("0977000005")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(overstayBooking.getBookingCode(), null);
        customerBillingService.checkInGuest(overstayBooking.getBookingCode(), "receptionist");

        // Đẩy planned dates lùi về quá khứ (checkIn = today-2, checkOut = today-1 -> đang overstay)
        jdbcTemplate.update("UPDATE booking SET check_in_date = ?, check_out_date = ? WHERE booking_id = ?",
                java.sql.Date.valueOf(today.minusDays(2)), java.sql.Date.valueOf(today.minusDays(1)), overstayBooking.getBookingId());
        jdbcTemplate.update("UPDATE booking_room SET planned_checkin = ?, planned_checkout = ? WHERE booking_id = ?",
                java.sql.Date.valueOf(today.minusDays(2)), java.sql.Date.valueOf(today.minusDays(1)), overstayBooking.getBookingId());

        LiveFolioResponse transferred = customerBillingService.transferRoom(
                overstayBooking.getBookingCode(),
                TransferRoomRequest.builder().targetRoomId(roomB.getRoomId()).reason("Đổi phòng khi đang ở lố ngày").build(),
                "receptionist"
        );
        // Chặng cũ (2 đêm roomA = 2M) + chặng mới (1 đêm roomB = 1.2M) = 3.2M (không bị 0 đêm!)
        assertThat(transferred.getRoomCharge()).isEqualByComparingTo("3200000");

        // Phòng cũ đã TRANSFERRED (đang CLEANING) phải được phép chuyển về AVAILABLE sau khi dọn, không bị chặn oan
        Room releasedOld = roomAdminService.updateRoomStatus(roomA.getRoomId(), RoomStatus.AVAILABLE.name());
        assertThat(releasedOld.getStatus()).isEqualTo(RoomStatus.AVAILABLE.name());
    }

    @Test
    @DisplayName("BF-05: 5 tài khoản đồng thời tranh 1 lượt Voucher cuối (chỉ 1 thành công) + Chống hoàn lượt Voucher 2 lần khi hết hạn đồng thời")
    void fiveWayConcurrentVoucherLastSlot_andConcurrentExpirySingleVoucherRelease() throws Exception {
        // --- Phần A: 5 tài khoản đồng thời tranh 1 lượt voucher cuối cùng ---
        Voucher lastSlot = voucherRepository.save(Voucher.builder()
                .voucherCode("BFCONC1")
                .voucherName("1 lượt duy nhất cho 5 người tranh")
                .discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("200000"))
                .minOrderAmount(new BigDecimal("500000"))
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(10))
                .usageLimit(1)
                .usedCount(0)
                .isActive(true)
                .build());

        List<Room> rooms = new ArrayList<>();
        for (int i = 1; i <= 5; i++) {
            rooms.add(createRoom("BF-V5-" + i, new BigDecimal("1000000")));
        }

        LocalDate checkIn = LocalDate.now().plusDays(15);
        LocalDate checkOut = LocalDate.now().plusDays(17);

        ExecutorService pool = Executors.newFixedThreadPool(5);
        CountDownLatch ready = new CountDownLatch(5);
        CountDownLatch start = new CountDownLatch(1);
        List<BookingDetailResponse> successes = Collections.synchronizedList(new ArrayList<>());
        List<Throwable> failures = Collections.synchronizedList(new ArrayList<>());

        try {
            List<Future<Void>> futures = new ArrayList<>();
            for (int i = 0; i < 5; i++) {
                final int idx = i;
                final Room targetRoom = rooms.get(i);
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    try {
                        BookingDetailResponse res = customerBookingService.createBooking(
                                BookingCreateRequest.builder()
                                        .roomId(targetRoom.getRoomId())
                                        .checkInDate(checkIn)
                                        .checkOutDate(checkOut)
                                        .guestCount(2)
                                        .fullName("Racer " + idx)
                                        .phone("098800000" + idx)
                                        .email("racer" + idx + "@example.com")
                                        .voucherCode("bfconc1") // kiểm tra luôn chuẩn hóa chữ thường -> chữ hoa khớp index
                                        .build(),
                                null
                        );
                        successes.add(res);
                    } catch (Throwable t) {
                        failures.add(t);
                    }
                    return null;
                }));
            }
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            for (Future<Void> f : futures) {
                f.get(15, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(successes).hasSize(1);
        assertThat(failures).hasSize(4);
        assertThat(failures).allSatisfy(t -> assertThat(t).isInstanceOf(IllegalArgumentException.class));
        assertThat(voucherRepository.findById(lastSlot.getVoucherId()).orElseThrow().getUsedCount()).isEqualTo(1);

        // --- Phần B: Chống trừ trùng usedCount khi getPaymentStatus & expireOverdueBookings chạy song song ---
        Voucher expVoucher = voucherRepository.save(Voucher.builder()
                .voucherCode("BFEXP2")
                .voucherName("Test chống trừ trùng lượt khi hết hạn")
                .discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("100000"))
                .minOrderAmount(new BigDecimal("500000"))
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(10))
                .usageLimit(2)
                .usedCount(1) // Giả sử đã có 1 đơn khác đang giữ 1 lượt
                .isActive(true)
                .build());

        Room expRoom = createRoom("BF-EXP-1", new BigDecimal("1000000"));
        BookingDetailResponse expBooking = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(expRoom.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(20))
                        .checkOutDate(LocalDate.now().plusDays(21))
                        .guestCount(2)
                        .fullName("Expiry Race Guest")
                        .phone("0988111111")
                        .voucherCode(expVoucher.getVoucherCode())
                        .build(),
                null
        );
        // Lúc này usedCount = 2 (1 đơn cũ + 1 đơn expBooking)
        assertThat(voucherRepository.findById(expVoucher.getVoucherId()).orElseThrow().getUsedCount()).isEqualTo(2);

        // Lùi created_at về 30 phút trước để quá hạn cọc
        jdbcTemplate.update("UPDATE booking SET created_at = ? WHERE booking_id = ?",
                java.sql.Timestamp.valueOf(LocalDateTime.now().minusMinutes(30)), expBooking.getBookingId());

        ExecutorService expPool = Executors.newFixedThreadPool(3);
        CountDownLatch expReady = new CountDownLatch(3);
        CountDownLatch expStart = new CountDownLatch(1);
        try {
            Callable<Void> pollTask = () -> {
                expReady.countDown();
                expStart.await(5, TimeUnit.SECONDS);
                customerBookingService.getPaymentStatus(expBooking.getBookingCode());
                return null;
            };
            Callable<Void> jobTask = () -> {
                expReady.countDown();
                expStart.await(5, TimeUnit.SECONDS);
                customerBookingService.expireOverdueBookings();
                return null;
            };
            Future<Void> f1 = expPool.submit(pollTask);
            Future<Void> f2 = expPool.submit(pollTask);
            Future<Void> f3 = expPool.submit(jobTask);
            assertThat(expReady.await(5, TimeUnit.SECONDS)).isTrue();
            expStart.countDown();
            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
            f3.get(15, TimeUnit.SECONDS);
        } finally {
            expPool.shutdownNow();
        }

        // Đơn đã EXPIRED và usedCount chỉ giảm ĐÚNG 1 lượt (từ 2 về 1, KHÔNG bị trừ 2 lần về 0!)
        assertThat(bookingRepository.findByBookingCode(expBooking.getBookingCode()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.EXPIRED.name());
        assertThat(voucherRepository.findById(expVoucher.getVoucherId()).orElseThrow().getUsedCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("BF-06: Chặn Walk-in nhận phòng ngay cho ngày tương lai, chặn tiền âm, cảnh báo thu dư & webhook muộn không gắn ca tiền mặt")
    void walkInGuardsOverpaymentAlert_andLateWebhookNotAttachedToCashShift() {
        Room room = createRoom("BF-106", new BigDecimal("1000000"));
        LocalDate today = LocalDate.now();

        // 1. Walk-in checkInImmediately = true cho ngày mai -> bị chặn
        assertThatThrownBy(() -> staffBookingService.createWalkInBooking(
                WalkInBookingRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today.plusDays(1))
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Future WalkIn")
                        .phone("0977000006")
                        .checkInImmediately(true)
                        .amountPaid(BigDecimal.ZERO)
                        .paymentMethod("BANK_TRANSFER")
                        .build(),
                "receptionist"
        )).isInstanceOf(IllegalArgumentException.class);

        // 2. Walk-in amountPaid âm -> bị chặn
        assertThatThrownBy(() -> staffBookingService.createWalkInBooking(
                WalkInBookingRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("Negative WalkIn")
                        .phone("0977000007")
                        .checkInImmediately(true)
                        .amountPaid(new BigDecimal("-50000"))
                        .paymentMethod("BANK_TRANSFER")
                        .build(),
                "receptionist"
        )).isInstanceOf(IllegalArgumentException.class);

        // 3. Walk-in thu dư (2,000,000đ trên tổng 1,100,000đ) -> DRAFT totalAmount = 0 & tạo AuditLog OVERPAYMENT_NEEDS_REFUND
        BookingDetailResponse walkInOverpaid = staffBookingService.createWalkInBooking(
                WalkInBookingRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(1))
                        .guestCount(2)
                        .fullName("Overpaid WalkIn")
                        .phone("0977000008")
                        .checkInImmediately(true)
                        .amountPaid(new BigDecimal("2000000"))
                        .paymentMethod("BANK_TRANSFER")
                        .build(),
                "receptionist"
        );
        Invoice walkInDraft = invoiceRepository.findByBooking_BookingId(walkInOverpaid.getBookingId()).get(0);
        assertThat(walkInDraft.getTotalAmount()).isEqualByComparingTo(BigDecimal.ZERO);
        boolean hasWalkInOverpayLog = auditLogRepository
                .findByModuleNameAndActionTypeOrderByLoggedAtDesc("CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND")
                .stream()
                .anyMatch(l -> Long.valueOf(walkInOverpaid.getBookingId()).equals(l.getTargetId()));
        assertThat(hasWalkInOverpayLog).isTrue();

        // 4. Mở ca thu ngân tiền mặt, sau đó nhận webhook BANK_TRANSFER muộn cho đơn EXPIRED -> Payment.cashierShift phải NULL
        Account receptionist = accountRepository.findByUsername("receptionist").orElseThrow();
        if (cashierShiftService.findSharedOpenShiftEntity().isEmpty()) {
            OpenCashierShiftRequest openReq = new OpenCashierShiftRequest();
            openReq.setOpeningCash(new BigDecimal("1000000"));
            cashierShiftService.openShift(new CustomUserDetails(receptionist), openReq);
        }

        Room roomLate = createRoom("BF-106B", new BigDecimal("1000000"));
        BookingDetailResponse lateBk = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(roomLate.getRoomId())
                        .checkInDate(today.plusDays(5))
                        .checkOutDate(today.plusDays(6))
                        .guestCount(2)
                        .fullName("Late Bank Guest")
                        .phone("0977000009")
                        .build(),
                null
        );
        jdbcTemplate.update("UPDATE booking SET status = 'EXPIRED' WHERE booking_id = ?", lateBk.getBookingId());

        SePayWebhookPayload latePayload = new SePayWebhookPayload();
        latePayload.setId(887766L);
        latePayload.setTransferType("in");
        latePayload.setContent("CK " + lateBk.getBookingCode());
        latePayload.setTransferAmount(lateBk.getDepositRequired());
        latePayload.setReferenceCode("SEPAY-LATE-SHIFT-NULL");
        customerBookingService.processSePayWebhook(latePayload, null);

        List<Payment> latePayments = paymentRepository.findByBooking_BookingId(lateBk.getBookingId());
        assertThat(latePayments).hasSize(1);
        assertThat(latePayments.get(0).getCashierShift()).isNull();
    }

    @Test
    @DisplayName("BF-07: Chặn RoomAdmin.updateRoom ghi đè phòng có khách CHECKED_IN + Validate Voucher tạo mới + Chống cộng trùng điểm Loyalty")
    void roomUpdateGuard_voucherValidation_andLoyaltyIdempotency() {
        Room room = createRoom("BF-107", new BigDecimal("1000000"));
        LocalDate today = LocalDate.now();

        BookingDetailResponse stay = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Room Guard Guest")
                        .phone("0977000010")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay.getBookingCode(), null);
        customerBillingService.checkInGuest(stay.getBookingCode(), "receptionist");

        // 1. updateRoom đổi phòng đang có khách sang AVAILABLE -> bị chặn ConflictException
        RoomRequest badStatusChange = new RoomRequest();
        badStatusChange.setRoomNumber(room.getRoomNumber());
        badStatusChange.setRoomTypeId(room.getRoomType().getRoomTypeId());
        badStatusChange.setFloor(room.getFloor());
        badStatusChange.setStatus("AVAILABLE");
        assertThatThrownBy(() -> roomAdminService.updateRoom(room.getRoomId(), badStatusChange))
                .isInstanceOf(ConflictException.class);

        // Trạng thái không hợp lệ -> IllegalArgumentException
        badStatusChange.setStatus("INVALID_STATE");
        assertThatThrownBy(() -> roomAdminService.updateRoom(room.getRoomId(), badStatusChange))
                .isInstanceOf(IllegalArgumentException.class);

        // 2. VoucherService.createVoucher validate đầy đủ các giá trị bất hợp lý
        assertThatThrownBy(() -> voucherService.createVoucher(VoucherCreateRequest.builder()
                .code("BADPCT").voucherName("Bad %").discountType("PERCENTAGE")
                .discountValue(new BigDecimal("120")).build()))
                .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> voucherService.createVoucher(VoucherCreateRequest.builder()
                .code("BADDATE").voucherName("Bad Dates").discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("50000"))
                .startDate(today.plusDays(5)).endDate(today.plusDays(2)).build()))
                .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> voucherService.createVoucher(VoucherCreateRequest.builder()
                .code("BADLIMIT").voucherName("Bad Per Cust").discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("50000"))
                .usageLimit(5).usageLimitPerCustomer(0).build()))
                .isInstanceOf(IllegalArgumentException.class);

        // Tạo voucher hợp lệ có usageLimitPerCustomer
        var createdVoucher = voucherService.createVoucher(VoucherCreateRequest.builder()
                .code("GOODVCH").voucherName("Valid Voucher").discountType("PERCENTAGE")
                .discountValue(new BigDecimal("15"))
                .startDate(today).endDate(today.plusDays(10))
                .usageLimit(50).usageLimitPerCustomer(2).build());
        assertThat(voucherRepository.findById(createdVoucher.getVoucherId()).orElseThrow().getUsageLimitPerCustomer())
                .isEqualTo(2);

        // 3. Checkout & kiểm chứng LoyaltyService.recordStayAndEarnPoints idempotent (gọi lại lần 2 không cộng điểm lần 2)
        customerBillingService.settleCheckout(
                stay.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").build(),
                "receptionist"
        );
        Booking bookingEntity = bookingRepository.findByBookingCode(stay.getBookingCode()).orElseThrow();
        Invoice paidInvoice = invoiceRepository.findByBooking_BookingId(bookingEntity.getBookingId()).get(0);
        Integer customerId = bookingEntity.getCustomer().getCustomerId();

        BigDecimal scoreAfterFirst = customerLoyaltyRepository.findByCustomer_CustomerId(customerId)
                .orElseThrow().getTotalScore();
        long earnTxnsAfterFirst = loyaltyTransactionRepository.findByCustomer_CustomerIdOrderByCreatedAtDesc(customerId).stream()
                .filter(t -> t.getInvoice() != null && paidInvoice.getInvoiceId().equals(t.getInvoice().getInvoiceId()))
                .count();
        assertThat(earnTxnsAfterFirst).isEqualTo(1);

        // Gọi lại lần 2 -> không được tạo thêm giao dịch EARN và điểm không đổi
        loyaltyService.recordStayAndEarnPoints(paidInvoice);
        BigDecimal scoreAfterSecond = customerLoyaltyRepository.findByCustomer_CustomerId(customerId)
                .orElseThrow().getTotalScore();
        long earnTxnsAfterSecond = loyaltyTransactionRepository.findByCustomer_CustomerIdOrderByCreatedAtDesc(customerId).stream()
                .filter(t -> t.getInvoice() != null && paidInvoice.getInvoiceId().equals(t.getInvoice().getInvoiceId()))
                .count();
        assertThat(scoreAfterSecond).isEqualByComparingTo(scoreAfterFirst);
        assertThat(earnTxnsAfterSecond).isEqualTo(1);
    }
}
