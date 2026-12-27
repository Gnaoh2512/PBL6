package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.PaymentType;
import com.example.pbl6.common.enums.RoomStatus;
import com.example.pbl6.dto.billing.CancelBookingRequest;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.SePayWebhookPayload;
import com.example.pbl6.dto.booking.WalkInBookingRequest;
import com.example.pbl6.dto.cashier.CashierShiftResponse;
import com.example.pbl6.dto.cashier.CloseCashierShiftRequest;
import com.example.pbl6.dto.cashier.OpenCashierShiftRequest;
import com.example.pbl6.dto.cleaning.RoomCleaningRequestDto;
import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.Booking;
import com.example.pbl6.entity.CashierShift;
import com.example.pbl6.entity.Payment;
import com.example.pbl6.entity.Room;
import com.example.pbl6.entity.RoomType;
import com.example.pbl6.entity.Voucher;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.BookingRepository;
import com.example.pbl6.repository.BookingRoomRepository;
import com.example.pbl6.repository.CashierShiftRepository;
import com.example.pbl6.repository.PaymentRepository;
import com.example.pbl6.repository.RoomCleaningRequestRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.repository.RoomTypeRepository;
import com.example.pbl6.repository.VoucherRepository;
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
        "hotel.bank.sepay-require-api-key=false",
        "spring.datasource.url=jdbc:h2:mem:booking_concurrency_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "spring.sql.init.mode=never",
        "jwt.secret=booking-concurrency-test-secret-key-at-least-32-bytes-long",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
class BookingConcurrencyTest {

    @Autowired
    private CustomerBookingService customerBookingService;

    @Autowired
    private StaffBookingService staffBookingService;

    @Autowired
    private CustomerBillingService customerBillingService;

    @Autowired
    private CashierShiftService cashierShiftService;

    @Autowired
    private RoomCleaningService roomCleaningService;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private CashierShiftRepository cashierShiftRepository;

    @Autowired
    private RoomCleaningRequestRepository roomCleaningRequestRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private RoomTypeRepository roomTypeRepository;

    @Autowired
    private RoomRepository roomRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private BookingRoomRepository bookingRoomRepository;

    @Autowired
    private PaymentRepository paymentRepository;

    @Autowired
    private VoucherRepository voucherRepository;

    private Room createAvailableRoom(String roomNumber) {
        RoomType roomType = roomTypeRepository.save(RoomType.builder()
                .typeName("Concurrency Test Type " + roomNumber)
                .capacity(2)
                .basePrice(new BigDecimal("1000000"))
                .description("Room type for concurrency test")
                .build());

        return roomRepository.save(Room.builder()
                .roomNumber(roomNumber)
                .roomType(roomType)
                .floor(9)
                .status("AVAILABLE")
                .build());
    }

    @Test
    @DisplayName("2 người đặt online cùng 1 phòng, cùng khoảng ngày đồng thời -> chỉ 1 thành công, 1 bị ConflictException")
    void twoConcurrentOnlineBookingsSameRoomSameDates_onlyOneSucceeds() throws Exception {
        Room room = createAvailableRoom("CONC-901");
        LocalDate checkIn = LocalDate.now().plusDays(10);
        LocalDate checkOut = LocalDate.now().plusDays(12);

        BookingCreateRequest req1 = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Nguyen Van A")
                .phone("0901111111")
                .email("a.conc@example.com")
                .build();

        BookingCreateRequest req2 = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Tran Thi B")
                .phone("0902222222")
                .email("b.conc@example.com")
                .build();

        ConcurrentResult result = runConcurrently(
                () -> customerBookingService.createBooking(req1, null),
                () -> customerBookingService.createBooking(req2, null)
        );

        assertThat(result.successes()).hasSize(1);
        assertThat(result.failures()).hasSize(1);
        assertThat(result.failures().get(0)).isInstanceOf(ConflictException.class);
        assertThat(bookingRoomRepository.findByRoom_RoomId(room.getRoomId())).hasSize(1);
    }

    @Test
    @DisplayName("Khách đặt online và lễ tân tạo Walk-in cùng 1 phòng đồng thời -> chỉ 1 thành công, 1 bị ConflictException")
    void concurrentOnlineAndWalkInBookingSameRoom_onlyOneSucceeds() throws Exception {
        Room room = createAvailableRoom("CONC-902");
        LocalDate checkIn = LocalDate.now().plusDays(15);
        LocalDate checkOut = LocalDate.now().plusDays(17);

        BookingCreateRequest onlineReq = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Le Van C")
                .phone("0903333333")
                .email("c.conc@example.com")
                .build();

        WalkInBookingRequest walkInReq = WalkInBookingRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Pham Thi D")
                .phone("0904444444")
                .email("d.conc@example.com")
                .checkInImmediately(false)
                .createAccount(false)
                .amountPaid(BigDecimal.ZERO)
                .build();

        ConcurrentResult result = runConcurrently(
                () -> customerBookingService.createBooking(onlineReq, null),
                () -> staffBookingService.createWalkInBooking(walkInReq, null)
        );

        assertThat(result.successes()).hasSize(1);
        assertThat(result.failures()).hasSize(1);
        assertThat(result.failures().get(0)).isInstanceOf(ConflictException.class);
        assertThat(bookingRoomRepository.findByRoom_RoomId(room.getRoomId())).hasSize(1);
    }

    @Test
    @DisplayName("2 người đặt cùng 1 phòng đồng thời nhưng khác khoảng ngày (nối tiếp) -> cả 2 thành công")
    void twoConcurrentOnlineBookingsSameRoomNonOverlappingDates_bothSucceed() throws Exception {
        Room room = createAvailableRoom("CONC-903");
        LocalDate d1 = LocalDate.now().plusDays(20);
        LocalDate d2 = LocalDate.now().plusDays(22);
        LocalDate d3 = LocalDate.now().plusDays(24);

        BookingCreateRequest req1 = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(d1)
                .checkOutDate(d2)
                .guestCount(2)
                .fullName("Hoang Van E")
                .phone("0905555555")
                .email("e.conc@example.com")
                .build();

        BookingCreateRequest req2 = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(d2)
                .checkOutDate(d3)
                .guestCount(2)
                .fullName("Do Thi F")
                .phone("0906666666")
                .email("f.conc@example.com")
                .build();

        ConcurrentResult result = runConcurrently(
                () -> customerBookingService.createBooking(req1, null),
                () -> customerBookingService.createBooking(req2, null)
        );

        assertThat(result.failures()).isEmpty();
        assertThat(result.successes()).hasSize(2);
        assertThat(bookingRoomRepository.findByRoom_RoomId(room.getRoomId())).hasSize(2);
    }

    @Test
    @DisplayName("Webhook SePay về muộn cho đơn EXPIRED -> không hồi sinh đơn (giữ EXPIRED) và ghi nhận CẦN HOÀN TIỀN")
    void lateWebhookOnExpiredBooking_doesNotResurrectAndMarksRefund() {
        Room room = createAvailableRoom("CONC-904");
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(25))
                        .checkOutDate(LocalDate.now().plusDays(27))
                        .guestCount(2)
                        .fullName("Late Payer")
                        .phone("0907777777")
                        .email("late@example.com")
                        .build(),
                null
        );

        Booking booking = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        booking.setStatus(BookingStatus.EXPIRED.name());
        bookingRepository.save(booking);

        // Duyệt tay trên đơn EXPIRED phải bị chặn với ConflictException
        assertThatThrownBy(() -> customerBookingService.confirmDepositManual(created.getBookingCode(), null))
                .isInstanceOf(ConflictException.class);

        // Webhook tiền về muộn không được hồi sinh đơn lên CONFIRMED
        SePayWebhookPayload payload = new SePayWebhookPayload();
        payload.setId(99001L);
        payload.setTransferType("in");
        payload.setContent("CK " + created.getBookingCode());
        payload.setTransferAmount(created.getDepositRequired());
        payload.setReferenceCode("SEPAY-LATE-001");

        boolean handled = customerBookingService.processSePayWebhook(payload, null);
        assertThat(handled).isTrue();

        Booking afterWebhook = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(afterWebhook.getStatus()).isEqualTo(BookingStatus.EXPIRED.name());

        List<Payment> payments = paymentRepository.findByBooking_BookingId(afterWebhook.getBookingId());
        assertThat(payments).hasSize(1);
        assertThat(payments.get(0).getNote()).contains("CẦN HOÀN TIỀN");
    }

    @Test
    @DisplayName("2 Webhook SePay giống hệt nhau gửi đồng thời -> chỉ ghi nhận đúng 1 bản ghi Payment")
    void duplicateConcurrentSePayWebhooks_recordedOnlyOnce() throws Exception {
        Room room = createAvailableRoom("CONC-905");
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(28))
                        .checkOutDate(LocalDate.now().plusDays(30))
                        .guestCount(2)
                        .fullName("Webhook Retry Guest")
                        .phone("0908888888")
                        .email("retry@example.com")
                        .build(),
                null
        );

        Callable<Boolean> sendWebhook = () -> {
            SePayWebhookPayload payload = new SePayWebhookPayload();
            payload.setId(99002L);
            payload.setTransferType("in");
            payload.setContent("TT " + created.getBookingCode());
            payload.setTransferAmount(created.getDepositRequired());
            payload.setReferenceCode("SEPAY-DUP-002");
            return customerBookingService.processSePayWebhook(payload, null);
        };

        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Callable<Boolean> wrapped = () -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return sendWebhook.call();
            };
            Future<Boolean> f1 = executor.submit(wrapped);
            Future<Boolean> f2 = executor.submit(wrapped);
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            assertThat(f1.get(15, TimeUnit.SECONDS)).isTrue();
            assertThat(f2.get(15, TimeUnit.SECONDS)).isTrue();
        } finally {
            executor.shutdownNow();
        }

        Booking after = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(after.getStatus()).isEqualTo(BookingStatus.CONFIRMED.name());
        assertThat(paymentRepository.findByBooking_BookingId(after.getBookingId())).hasSize(1);
    }

    @Test
    @DisplayName("2 người cùng áp 1 Voucher chỉ còn 1 lượt trên 2 phòng khác nhau đồng thời -> chỉ 1 thành công, usedCount = 1")
    void concurrentVoucherLastSlot_onlyOneSucceeds() throws Exception {
        Room roomA = createAvailableRoom("CONC-906A");
        Room roomB = createAvailableRoom("CONC-906B");

        Voucher voucher = voucherRepository.save(Voucher.builder()
                .voucherCode("LASTSLOT1")
                .voucherName("Voucher 1 luot")
                .discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("100000"))
                .minOrderAmount(BigDecimal.ZERO)
                .usageLimit(1)
                .usedCount(0)
                .isActive(true)
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(30))
                .build());

        LocalDate checkIn = LocalDate.now().plusDays(32);
        LocalDate checkOut = LocalDate.now().plusDays(34);

        BookingCreateRequest reqA = BookingCreateRequest.builder()
                .roomId(roomA.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Voucher User A")
                .phone("0909111111")
                .email("va@example.com")
                .voucherCode(voucher.getVoucherCode())
                .build();

        BookingCreateRequest reqB = BookingCreateRequest.builder()
                .roomId(roomB.getRoomId())
                .checkInDate(checkIn)
                .checkOutDate(checkOut)
                .guestCount(2)
                .fullName("Voucher User B")
                .phone("0909222222")
                .email("vb@example.com")
                .voucherCode(voucher.getVoucherCode())
                .build();

        ConcurrentResult result = runConcurrently(
                () -> customerBookingService.createBooking(reqA, null),
                () -> customerBookingService.createBooking(reqB, null)
        );

        assertThat(result.successes()).hasSize(1);
        assertThat(result.failures()).hasSize(1);
        assertThat(result.failures().get(0)).isInstanceOf(IllegalArgumentException.class);
        Voucher updated = voucherRepository.findByCodeIgnoreCase("LASTSLOT1").orElseThrow();
        assertThat(updated.getUsedCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("Check-in khi phòng đang CLEANING -> bị chặn với ConflictException, đơn giữ nguyên CONFIRMED")
    void checkInWhenRoomNotAvailable_throwsConflict() {
        Room room = createAvailableRoom("CONC-907");
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(1))
                        .checkOutDate(LocalDate.now().plusDays(3))
                        .guestCount(2)
                        .fullName("Checkin Guard Guest")
                        .phone("0909333333")
                        .email("cg@example.com")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);

        // Giả lập phòng đang dọn dẹp (CLEANING)
        room.setStatus(RoomStatus.CLEANING.name());
        roomRepository.save(room);

        assertThatThrownBy(() -> customerBillingService.checkInGuest(created.getBookingCode(), "receptionist"))
                .isInstanceOf(ConflictException.class);

        Booking bookingAfter = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(bookingAfter.getStatus()).isEqualTo(BookingStatus.CONFIRMED.name());
    }

    @Test
    @DisplayName("Đặt phòng ngày quá khứ hoặc vượt sức chứa phòng -> bị từ chối với IllegalArgumentException")
    void bookingPastDateOrExceedCapacity_throwsIllegalArgument() {
        Room room = createAvailableRoom("CONC-908");

        assertThatThrownBy(() -> customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().minusDays(1))
                        .checkOutDate(LocalDate.now().plusDays(1))
                        .guestCount(2)
                        .fullName("Past Date Guest")
                        .phone("0909444444")
                        .build(),
                null
        )).isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(5))
                        .checkOutDate(LocalDate.now().plusDays(7))
                        .guestCount(5) // room capacity = 2
                        .fullName("Too Many Guests")
                        .phone("0909555555")
                        .build(),
                null
        )).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("EC-08: Tất toán Check-out yêu cầu CHECKED_IN + mở ca khi thu CASH + chống bấm đúp đồng thời")
    void concurrentSettleCheckout_onlyOneSucceedsAndRequiresCheckedInAndCashierShift() throws Exception {
        Room room = createAvailableRoom("CONC-909");
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(1))
                        .checkOutDate(LocalDate.now().plusDays(3))
                        .guestCount(2)
                        .fullName("Checkout Guard Guest")
                        .phone("0909666666")
                        .email("checkout@example.com")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);

        // Chưa CHECKED_IN -> phải từ chối
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("CASH").build(),
                "receptionist"
        )).isInstanceOf(IllegalStateException.class);

        // Check-in hợp lệ
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");

        // Đóng toàn bộ ca đang mở (nếu có) để kiểm tra ràng buộc mở ca khi thu CASH
        for (CashierShift open : cashierShiftRepository.findByStatus("OPEN")) {
            open.setStatus("CLOSED");
            cashierShiftRepository.save(open);
        }
        assertThatThrownBy(() -> customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("CASH").build(),
                "receptionist"
        )).isInstanceOf(IllegalArgumentException.class);

        // Mở ca thu ngân rồi chạy 2 luồng tất toán đồng thời
        Account receptionist = accountRepository.findByUsername("receptionist").orElseThrow();
        CashierShiftResponse opened = cashierShiftService.openShift(
                new CustomUserDetails(receptionist),
                openShiftReq(new BigDecimal("1000000"))
        );

        try {
            ExecutorService executor = Executors.newFixedThreadPool(2);
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            List<Object> successes = Collections.synchronizedList(new ArrayList<>());
            List<Throwable> failures = Collections.synchronizedList(new ArrayList<>());
            try {
                Callable<Void> task = () -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    try {
                        successes.add(customerBillingService.settleCheckout(
                                created.getBookingCode(),
                                SettlementRequest.builder().paymentMethod("CASH").build(),
                                "receptionist"
                        ));
                    } catch (Throwable t) {
                        failures.add(t);
                    }
                    return null;
                };
                Future<Void> f1 = executor.submit(task);
                Future<Void> f2 = executor.submit(task);
                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                start.countDown();
                f1.get(15, TimeUnit.SECONDS);
                f2.get(15, TimeUnit.SECONDS);
            } finally {
                executor.shutdownNow();
            }

            assertThat(successes).hasSize(1);
            assertThat(failures).hasSize(1);
            assertThat(failures.get(0)).isInstanceOf(IllegalStateException.class);

            Booking booking = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
            long settlementCount = paymentRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                    .filter(p -> PaymentType.SETTLEMENT.name().equalsIgnoreCase(p.getType()))
                    .count();
            assertThat(settlementCount).isEqualTo(1);
            assertThat(roomCleaningRequestRepository.findByRoom_RoomId(room.getRoomId())).hasSize(1);
        } finally {
            cashierShiftRepository.findById(opened.getCashierShiftId()).ifPresent(s -> {
                s.setStatus("CLOSED");
                cashierShiftRepository.save(s);
            });
        }
    }

    @Test
    @DisplayName("EC-09: Hủy phòng hoàn tiền (CREDIT_VOUCHER) 2 lần đồng thời -> chỉ 1 thành công, chỉ sinh 1 voucher")
    void concurrentCancelWithRefundCreditVoucher_onlyOneSucceeds() throws Exception {
        Room room = createAvailableRoom("CONC-910");
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(12))
                        .checkOutDate(LocalDate.now().plusDays(14))
                        .guestCount(2)
                        .fullName("Cancel Race Guest")
                        .phone("0909777777")
                        .email("cancelrace@example.com")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Object> successes = Collections.synchronizedList(new ArrayList<>());
        List<Throwable> failures = Collections.synchronizedList(new ArrayList<>());
        try {
            Callable<Void> task = () -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                try {
                    successes.add(customerBillingService.cancelWithFlexibleOptions(
                            created.getBookingCode(),
                            CancelBookingRequest.builder()
                                    .refundOption("CREDIT_VOUCHER")
                                    .reason("Thay đổi kế hoạch")
                                    .build(),
                            "receptionist"
                    ));
                } catch (Throwable t) {
                    failures.add(t);
                }
                return null;
            };
            Future<Void> f1 = executor.submit(task);
            Future<Void> f2 = executor.submit(task);
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        assertThat(successes).hasSize(1);
        assertThat(failures).hasSize(1);
        assertThat(failures.get(0)).isInstanceOf(IllegalStateException.class);
        long voucherCount = voucherRepository.findAll().stream()
                .filter(v -> v.getVoucherCode() != null && v.getVoucherCode().startsWith("VCH-RF-" + created.getBookingCode().toUpperCase()))
                .count();
        assertThat(voucherCount).isEqualTo(1);
    }

    @Test
    @DisplayName("EC-10: 2 lễ tân mở ca thu ngân đồng thời -> chỉ 1 ca OPEN; đóng ca đồng thời -> chỉ 1 thành công; chặn tiền âm")
    void concurrentOpenAndCloseCashierShift_onlyOneSucceeds() throws Exception {
        for (CashierShift open : cashierShiftRepository.findByStatus("OPEN")) {
            open.setStatus("CLOSED");
            cashierShiftRepository.save(open);
        }

        Account receptionist = accountRepository.findByUsername("receptionist").orElseThrow();
        CustomUserDetails userDetails = new CustomUserDetails(receptionist);

        assertThatThrownBy(() -> cashierShiftService.openShift(
                userDetails,
                openShiftReq(new BigDecimal("-100"))
        )).isInstanceOf(IllegalArgumentException.class);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch readyOpen = new CountDownLatch(2);
        CountDownLatch startOpen = new CountDownLatch(1);
        List<CashierShiftResponse> openSuccesses = Collections.synchronizedList(new ArrayList<>());
        List<Throwable> openFailures = Collections.synchronizedList(new ArrayList<>());
        try {
            Callable<Void> openTask = () -> {
                readyOpen.countDown();
                startOpen.await(5, TimeUnit.SECONDS);
                try {
                    openSuccesses.add(cashierShiftService.openShift(
                            userDetails,
                            openShiftReq(new BigDecimal("500000"))
                    ));
                } catch (Throwable t) {
                    openFailures.add(t);
                }
                return null;
            };
            Future<Void> f1 = executor.submit(openTask);
            Future<Void> f2 = executor.submit(openTask);
            assertThat(readyOpen.await(5, TimeUnit.SECONDS)).isTrue();
            startOpen.countDown();
            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        assertThat(openSuccesses).hasSize(1);
        assertThat(openFailures).hasSize(1);
        assertThat(openFailures.get(0)).isInstanceOf(ConflictException.class);
        assertThat(cashierShiftRepository.findByStatus("OPEN")).hasSize(1);

        Integer shiftId = openSuccesses.get(0).getCashierShiftId();
        assertThatThrownBy(() -> cashierShiftService.closeShift(
                shiftId,
                userDetails,
                closeShiftReq(new BigDecimal("-50"))
        )).isInstanceOf(IllegalArgumentException.class);

        ExecutorService closeExec = Executors.newFixedThreadPool(2);
        CountDownLatch readyClose = new CountDownLatch(2);
        CountDownLatch startClose = new CountDownLatch(1);
        List<CashierShiftResponse> closeSuccesses = Collections.synchronizedList(new ArrayList<>());
        List<Throwable> closeFailures = Collections.synchronizedList(new ArrayList<>());
        try {
            Callable<Void> closeTask = () -> {
                readyClose.countDown();
                startClose.await(5, TimeUnit.SECONDS);
                try {
                    closeSuccesses.add(cashierShiftService.closeShift(
                            shiftId,
                            userDetails,
                            closeShiftReq(new BigDecimal("500000"))
                    ));
                } catch (Throwable t) {
                    closeFailures.add(t);
                }
                return null;
            };
            Future<Void> c1 = closeExec.submit(closeTask);
            Future<Void> c2 = closeExec.submit(closeTask);
            assertThat(readyClose.await(5, TimeUnit.SECONDS)).isTrue();
            startClose.countDown();
            c1.get(15, TimeUnit.SECONDS);
            c2.get(15, TimeUnit.SECONDS);
        } finally {
            closeExec.shutdownNow();
        }

        assertThat(closeSuccesses).hasSize(1);
        assertThat(closeFailures).hasSize(1);
        assertThat(closeFailures.get(0)).isInstanceOf(ConflictException.class);
    }

    @Test
    @DisplayName("EC-11: Lazy Expiry cho phép đặt lại ngay phòng có đơn PENDING_DEPOSIT đã quá 15 phút dù cronjob chưa chạy")
    void lazyExpiryAllowsRebookingOverduePendingDepositImmediately() {
        Room room = createAvailableRoom("CONC-912");
        LocalDate checkIn = LocalDate.now().plusDays(40);
        LocalDate checkOut = LocalDate.now().plusDays(42);

        BookingDetailResponse stale = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(checkIn)
                        .checkOutDate(checkOut)
                        .guestCount(2)
                        .fullName("Stale Booker")
                        .phone("0909888881")
                        .build(),
                null
        );

        // Lùi created_at về 20 phút trước mà KHÔNG chạy cronjob expireOverdueBookings
        jdbcTemplate.update(
                "UPDATE booking SET created_at = ? WHERE booking_code = ?",
                LocalDateTime.now().minusMinutes(20),
                stale.getBookingCode()
        );

        BookingDetailResponse fresh = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(checkIn)
                        .checkOutDate(checkOut)
                        .guestCount(2)
                        .fullName("Fresh Booker")
                        .phone("0909888882")
                        .build(),
                null
        );

        assertThat(fresh.getBookingCode()).isNotBlank();
        assertThat(fresh.getBookingCode()).isNotEqualTo(stale.getBookingCode());
    }

    @Test
    @DisplayName("EC-14: Chặn tạo trùng yêu cầu dọn phòng khi phòng đã có phiếu PENDING")
    void duplicateCleaningRequestForSameRoom_throwsConflict() {
        Room room = createAvailableRoom("CONC-913");

        roomCleaningService.createRequest(
                RoomCleaningRequestDto.builder()
                        .roomId(room.getRoomId())
                        .priority("HIGH")
                        .note("Dọn lần 1")
                        .build(),
                "receptionist"
        );

        assertThatThrownBy(() -> roomCleaningService.createRequest(
                RoomCleaningRequestDto.builder()
                        .roomId(room.getRoomId())
                        .priority("HIGH")
                        .note("Dọn lần 2 trùng")
                        .build(),
                "receptionist"
        )).isInstanceOf(ConflictException.class);
    }

    private ConcurrentResult runConcurrently(
            Callable<BookingDetailResponse> task1,
            Callable<BookingDetailResponse> task2
    ) throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch readyLatch = new CountDownLatch(2);
        CountDownLatch startLatch = new CountDownLatch(1);
        List<BookingDetailResponse> successes = Collections.synchronizedList(new ArrayList<>());
        List<Throwable> failures = Collections.synchronizedList(new ArrayList<>());

        try {
            List<Callable<Void>> wrapped = List.of(task1, task2).stream()
                    .map(task -> (Callable<Void>) () -> {
                        readyLatch.countDown();
                        startLatch.await(5, TimeUnit.SECONDS);
                        try {
                            BookingDetailResponse response = task.call();
                            successes.add(response);
                        } catch (Throwable t) {
                            failures.add(t);
                        }
                        return null;
                    })
                    .toList();

            Future<Void> f1 = executor.submit(wrapped.get(0));
            Future<Void> f2 = executor.submit(wrapped.get(1));

            assertThat(readyLatch.await(5, TimeUnit.SECONDS)).isTrue();
            startLatch.countDown();

            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
            return new ConcurrentResult(successes, failures);
        } finally {
            executor.shutdownNow();
        }
    }

    private OpenCashierShiftRequest openShiftReq(BigDecimal openingCash) {
        OpenCashierShiftRequest req = new OpenCashierShiftRequest();
        req.setOpeningCash(openingCash);
        return req;
    }

    private CloseCashierShiftRequest closeShiftReq(BigDecimal closingCashActual) {
        CloseCashierShiftRequest req = new CloseCashierShiftRequest();
        req.setClosingCashActual(closingCashActual);
        req.setHandoverNote("Giải trình chênh lệch (test)");
        return req;
    }

    private record ConcurrentResult(
            List<BookingDetailResponse> successes,
            List<Throwable> failures
    ) {}
}
