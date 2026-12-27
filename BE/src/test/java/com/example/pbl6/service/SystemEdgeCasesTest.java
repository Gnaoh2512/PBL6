package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.RoomStatus;
import com.example.pbl6.controller.PublicBillingController;
import com.example.pbl6.controller.PublicBookingController;
import com.example.pbl6.dto.adminaccount.AccountCreateRequest;
import com.example.pbl6.dto.adminroom.RoomTypeRequest;
import com.example.pbl6.dto.adminservice.ServiceRequest;
import com.example.pbl6.dto.auth.LoginRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.cleaning.RoomCleaningRequestDto;
import com.example.pbl6.dto.cleaning.RoomCleaningResponse;
import com.example.pbl6.dto.equipment.EquipmentRequest;
import com.example.pbl6.dto.equipment.EquipmentResponse;
import com.example.pbl6.dto.maintenance.ReportMaintenanceDto;
import com.example.pbl6.dto.service.ServiceOrderRequest;
import com.example.pbl6.dto.servicerequest.CreateServiceRequestDto;
import com.example.pbl6.entity.Booking;
import com.example.pbl6.entity.Room;
import com.example.pbl6.entity.RoomType;
import com.example.pbl6.entity.Service;
import com.example.pbl6.entity.Voucher;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.repository.BookingRepository;
import com.example.pbl6.repository.BookingRoomRepository;
import com.example.pbl6.repository.PaymentRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.repository.RoomTypeRepository;
import com.example.pbl6.repository.ServiceRepository;
import com.example.pbl6.repository.VoucherRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:system_edge_cases_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "spring.sql.init.mode=never",
        "jwt.secret=system-edge-cases-test-secret-key-at-least-32-bytes-long",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
class SystemEdgeCasesTest {

    @Autowired private CustomerBookingService customerBookingService;
    @Autowired private CustomerBillingService customerBillingService;
    @Autowired private ServiceRequestService serviceRequestService;
    @Autowired private RoomAdminService roomAdminService;
    @Autowired private ServiceAdminService serviceAdminService;
    @Autowired private AccountAdminService accountAdminService;
    @Autowired private RoomCleaningService roomCleaningService;
    @Autowired private MaintenanceService maintenanceService;
    @Autowired private EquipmentService equipmentService;
    @Autowired private AuthService authService;
    @Autowired private PublicBookingController publicBookingController;
    @Autowired private PublicBillingController publicBillingController;

    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private BookingRoomRepository bookingRoomRepository;
    @Autowired private ServiceRepository serviceRepository;
    @Autowired private VoucherRepository voucherRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private JdbcTemplate jdbcTemplate;

    private Room createRoom(String roomNumber, BigDecimal price) {
        RoomType rt = roomTypeRepository.save(RoomType.builder()
                .typeName("Edge Type " + roomNumber)
                .capacity(2)
                .basePrice(price)
                .build());
        return roomRepository.save(Room.builder()
                .roomNumber(roomNumber)
                .roomType(rt)
                .floor(8)
                .status("AVAILABLE")
                .build());
    }

    @Test
    @DisplayName("EC-12: Hoàn lượt Voucher khi hủy đơn & chặn vượt usage_limit_per_customer")
    void voucherReleaseOnCancelAndPerCustomerLimit() {
        Room r1 = createRoom("EDGE-801A", new BigDecimal("1000000"));
        Room r2 = createRoom("EDGE-801B", new BigDecimal("1000000"));
        Voucher v = voucherRepository.save(Voucher.builder()
                .voucherCode("PERCUST1")
                .voucherName("1 luot/khach")
                .discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("100000"))
                .minOrderAmount(BigDecimal.ZERO)
                .usageLimit(5)
                .usageLimitPerCustomer(1)
                .usedCount(0)
                .isActive(true)
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(30))
                .build());

        BookingDetailResponse first = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(r1.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(10))
                        .checkOutDate(LocalDate.now().plusDays(12))
                        .guestCount(2)
                        .fullName("Per Customer Guest")
                        .phone("0911000001")
                        .voucherCode(v.getVoucherCode())
                        .build(),
                null
        );
        assertThat(voucherRepository.findByCodeIgnoreCase("PERCUST1").orElseThrow().getUsedCount()).isEqualTo(1);

        // Cùng 1 khách đặt thêm đơn thứ 2 dùng cùng voucher -> bị chặn usageLimitPerCustomer
        assertThatThrownBy(() -> customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(r2.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(10))
                        .checkOutDate(LocalDate.now().plusDays(12))
                        .guestCount(2)
                        .fullName("Per Customer Guest")
                        .phone("0911000001")
                        .voucherCode(v.getVoucherCode())
                        .build(),
                null
        )).isInstanceOf(IllegalArgumentException.class);

        // Hủy đơn 1 -> tự động hoàn trả 1 lượt voucher về 0
        customerBookingService.cancelBooking(first.getBookingCode(), "Khách hủy", "receptionist");
        assertThat(voucherRepository.findByCodeIgnoreCase("PERCUST1").orElseThrow().getUsedCount()).isEqualTo(0);
    }

    @Test
    @DisplayName("EC-15: Cronjob markNoShowBookings chuyển đơn CONFIRMED quá ngày check-in sang NO_SHOW")
    void markNoShowBookings_transitionsOverdueConfirmed() {
        Room room = createRoom("EDGE-802", new BigDecimal("1000000"));
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(1))
                        .checkOutDate(LocalDate.now().plusDays(3))
                        .guestCount(2)
                        .fullName("No Show Guest")
                        .phone("0911000002")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);

        // Lùi check_in_date về hôm qua để giả lập khách không đến
        jdbcTemplate.update("UPDATE booking SET check_in_date = ? WHERE booking_code = ?",
                LocalDate.now().minusDays(1), created.getBookingCode());

        int marked = customerBookingService.markNoShowBookings();
        assertThat(marked).isGreaterThanOrEqualTo(1);
        assertThat(bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.NO_SHOW.name());
    }

    @Test
    @DisplayName("EC-17, EC-18, EC-20: Chặn gọi dịch vụ khi chưa CHECKED_IN / IDOR khách khác / hủy đơn đã CHECKED_IN")
    void serviceGuardsAndCancelBookingStateGuard() {
        Room room = createRoom("EDGE-803", new BigDecimal("1000000"));
        Service activeService = serviceRepository.findByIsActiveTrue().get(0);

        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(2))
                        .checkOutDate(LocalDate.now().plusDays(4))
                        .guestCount(2)
                        .fullName("Other Guest")
                        .phone("0911000003")
                        .build(),
                null
        );

        // Chưa CHECKED_IN -> không được gọi dịch vụ
        assertThatThrownBy(() -> customerBillingService.orderInStayService(
                ServiceOrderRequest.builder()
                        .bookingCode(created.getBookingCode())
                        .serviceId(activeService.getServiceId())
                        .quantity(1)
                        .build(),
                "receptionist"
        )).isInstanceOf(IllegalStateException.class);

        customerBookingService.confirmDepositManual(created.getBookingCode(), null);
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");

        // EC-20: Đã CHECKED_IN -> không được gọi cancelBooking
        assertThatThrownBy(() -> customerBookingService.cancelBooking(created.getBookingCode(), "Test", "receptionist"))
                .isInstanceOf(IllegalStateException.class);

        // EC-17: customer1 cố gọi dịch vụ vào booking của người khác -> AccessDeniedException
        assertThatThrownBy(() -> customerBillingService.orderInStayService(
                ServiceOrderRequest.builder()
                        .bookingCode(created.getBookingCode())
                        .serviceId(activeService.getServiceId())
                        .quantity(1)
                        .build(),
                "customer1"
        )).isInstanceOf(AccessDeniedException.class);

        CreateServiceRequestDto srDto = new CreateServiceRequestDto();
        srDto.setBookingId(created.getBookingId());
        srDto.setRoomId(room.getRoomId());
        srDto.setServiceId(activeService.getServiceId());
        srDto.setQuantity(1);
        assertThatThrownBy(() -> serviceRequestService.createRequest(srDto, "customer1"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("EC-21 & EC-22: Giữ nguyên giá phòng đã chốt khi Admin tăng giá & chặn webhook tất toán trên đơn CANCELED")
    void priceAppliedSnapshotAndLateSettlementWebhook() {
        Room room = createRoom("EDGE-804", new BigDecimal("1000000"));
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(LocalDate.now().plusDays(3))
                        .checkOutDate(LocalDate.now().plusDays(5))
                        .guestCount(2)
                        .fullName("Price Lock Guest")
                        .phone("0911000004")
                        .build(),
                null
        );

        // Admin tăng giá hạng phòng từ 1.000.000 lên 2.000.000 sau khi khách đã đặt
        RoomType rt = room.getRoomType();
        rt.setBasePrice(new BigDecimal("2000000"));
        roomTypeRepository.save(rt);

        LiveFolioResponse folio = customerBillingService.getLiveFolio(created.getBookingCode());
        assertThat(folio.getPricePerNight()).isEqualByComparingTo("1000000");
        assertThat(folio.getRoomCharge()).isEqualByComparingTo("2000000");

        // Hủy đơn rồi gửi webhook SETTLE -> không check-out, đánh dấu CẦN HOÀN TIỀN
        customerBookingService.cancelBooking(created.getBookingCode(), "Hủy", "receptionist");
        boolean handled = customerBillingService.processSettlementWebhook(
                created.getBookingCode(), new BigDecimal("500000"), "SEPAY-SETTLE-LATE");
        assertThat(handled).isTrue();
        Booking after = bookingRepository.findByBookingCode(created.getBookingCode()).orElseThrow();
        assertThat(after.getStatus()).isEqualTo(BookingStatus.CANCELED.name());
        assertThat(paymentRepository.findByBooking_BookingId(after.getBookingId()))
                .anyMatch(p -> p.getNote() != null && p.getNote().contains("CẦN HOÀN TIỀN"));
    }

    @Test
    @DisplayName("EC-25, EC-26, EC-27, EC-28: Validate Admin Room/Service/Account, Cleaning delete, Equipment retire & Login Brute-Force")
    void adminGuardsCleaningReleaseEquipmentAndBruteForce() {
        Room room = createRoom("EDGE-805", new BigDecimal("1000000"));

        // EC-25: Giá âm / status phòng không hợp lệ
        RoomTypeRequest badRt = new RoomTypeRequest();
        badRt.setTypeName("Bad");
        badRt.setCapacity(2);
        badRt.setBasePrice(new BigDecimal("-1"));
        assertThatThrownBy(() -> roomAdminService.createRoomType(badRt))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> roomAdminService.updateRoomStatus(room.getRoomId(), "INVALID_STATUS"))
                .isInstanceOf(IllegalArgumentException.class);

        // EC-26: Giá dịch vụ âm & role sai khi tạo tài khoản
        ServiceRequest badSvc = new ServiceRequest();
        badSvc.setServiceName("Negative Service");
        badSvc.setUnitPrice(new BigDecimal("-10000"));
        assertThatThrownBy(() -> serviceAdminService.createService(badSvc))
                .isInstanceOf(IllegalArgumentException.class);

        AccountCreateRequest badAcc = new AccountCreateRequest();
        badAcc.setUsername("badrole_user");
        badAcc.setPassword("123456");
        badAcc.setFullName("Bad Role");
        badAcc.setRole("ROLE_NON_EXISTENT");
        assertThatThrownBy(() -> accountAdminService.createAccount(badAcc))
                .isInstanceOf(IllegalArgumentException.class);

        // EC-27: Xóa phiếu dọn phòng cuối cùng -> phòng trở lại AVAILABLE (không bị treo CLEANING)
        RoomCleaningResponse cleaning = roomCleaningService.createRequest(
                RoomCleaningRequestDto.builder().roomId(room.getRoomId()).priority("MEDIUM").build(),
                "receptionist"
        );
        assertThat(roomRepository.findById(room.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.CLEANING.name());
        roomCleaningService.deleteRequest(cleaning.getCleaningId(), "receptionist");
        assertThat(roomRepository.findById(room.getRoomId()).orElseThrow().getStatus())
                .isEqualTo(RoomStatus.AVAILABLE.name());

        // EC-27: Không cho thanh lý thiết bị đang có phiếu bảo trì OPEN
        EquipmentRequest eqReq = new EquipmentRequest();
        eqReq.setRoomId(room.getRoomId());
        eqReq.setEquipmentName("TV Edge 805");
        EquipmentResponse eq = equipmentService.createEquipment(eqReq);

        ReportMaintenanceDto mntDto = new ReportMaintenanceDto();
        mntDto.setRoomId(room.getRoomId());
        mntDto.setEquipmentId(eq.getEquipmentId());
        mntDto.setTitle("Hỏng màn hình");
        maintenanceService.reportIssue(mntDto, "receptionist");

        assertThatThrownBy(() -> equipmentService.deleteEquipment(eq.getEquipmentId()))
                .isInstanceOf(ConflictException.class);

        // EC-28: Đăng nhập sai 5 lần liên tiếp -> lần 6 bị khóa tạm (IllegalStateException)
        for (int i = 0; i < 5; i++) {
            LoginRequest wrong = new LoginRequest();
            wrong.setUsername("bruteforce_target");
            wrong.setPassword("wrongpass");
            assertThatThrownBy(() -> authService.login(wrong))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        LoginRequest sixth = new LoginRequest();
        sixth.setUsername("bruteforce_target");
        sixth.setPassword("wrongpass");
        assertThatThrownBy(() -> authService.login(sixth))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("EC-15, EC-16, EC-24: Idempotency-Key chống tạo trùng, tắt simulate mặc định (403) & che SĐT public folio")
    void idempotencyKeySimulateDisabledAndPublicFolioPhoneMasking() {
        Room room = createRoom("EDGE-806", new BigDecimal("1000000"));
        BookingCreateRequest req = BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(LocalDate.now().plusDays(18))
                .checkOutDate(LocalDate.now().plusDays(20))
                .guestCount(2)
                .fullName("Idempotent Guest")
                .phone("0911000006")
                .build();

        String idemKey = "idem-booking-edge-806";
        BookingDetailResponse first = customerBookingService.createBooking(req, null, idemKey);
        BookingDetailResponse replay = customerBookingService.createBooking(req, null, idemKey);

        assertThat(replay.getBookingCode()).isEqualTo(first.getBookingCode());
        assertThat(replay.getBookingId()).isEqualTo(first.getBookingId());

        // EC-16: simulate-deposit & simulate-settlement mặc định bị tắt (AccessDeniedException)
        assertThatThrownBy(() -> publicBookingController.simulateDeposit(first.getBookingCode()))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> publicBillingController.simulateSettlement(first.getBookingCode()))
                .isInstanceOf(AccessDeniedException.class);

        // EC-24: Public folio ẩn danh che bớt SĐT khách (091****006)
        LiveFolioResponse publicFolio = publicBillingController.getLiveFolio(first.getBookingCode(), null)
                .getBody().getData();
        assertThat(publicFolio.getCustomerPhone()).isEqualTo("091****006");
    }

    @Test
    @DisplayName("EC-29: Trả phòng sớm (CHECKED_OUT) & dọn xong phải giải phóng lịch ngày còn lại để khách khác đặt")
    void earlyCheckoutReleasesRemainingDates() {
        Room room = createRoom("EDGE-807", new BigDecimal("1000000"));
        LocalDate day1 = LocalDate.now();
        LocalDate day2 = day1.plusDays(1);
        LocalDate day4 = day1.plusDays(3);

        // Khách 1 đặt 3 ngày [day1, day4), xác nhận cọc và check-in
        BookingDetailResponse stay1 = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(day1)
                        .checkOutDate(day4)
                        .guestCount(2)
                        .fullName("Early Checkout Guest")
                        .phone("0911000007")
                        .build(),
                null
        );
        customerBookingService.confirmDepositManual(stay1.getBookingCode(), null);
        customerBillingService.checkInGuest(stay1.getBookingCode(), "receptionist");

        // Khách 1 trả phòng sớm & tất toán chuyển khoản -> đơn thành CHECKED_OUT, phòng thành CLEANING
        customerBillingService.settleCheckout(
                stay1.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").note("Trả phòng sớm").build(),
                "receptionist"
        );
        assertThat(bookingRepository.findByBookingCode(stay1.getBookingCode()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CHECKED_OUT.name());

        // Buồng phòng dọn xong -> phòng chuyển lại AVAILABLE
        roomAdminService.updateRoomStatus(room.getRoomId(), RoomStatus.AVAILABLE.name());

        // Kiểm tra ngày 2–3 [day2, day4) không còn bị coi là trùng lịch và tìm thấy phòng trống
        LocalDateTime threshold = LocalDateTime.now().minusMinutes(15);
        assertThat(bookingRoomRepository.existsOverlappingActiveBooking(room.getRoomId(), day2, day4, threshold))
                .isFalse();
        assertThat(roomRepository.findAvailableRooms(day2, day4, null, 2, null, null, threshold))
                .extracting(Room::getRoomId)
                .contains(room.getRoomId());

        // Khách 2 đặt lại chính phòng đó cho ngày 2–3 thành công
        BookingDetailResponse stay2 = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(day2)
                        .checkOutDate(day4)
                        .guestCount(2)
                        .fullName("Next Day Guest")
                        .phone("0911000008")
                        .build(),
                null
        );
        assertThat(stay2.getBookingCode()).isNotBlank();
    }
}
