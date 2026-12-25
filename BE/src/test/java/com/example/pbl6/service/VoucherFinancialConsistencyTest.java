package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.RoomStatus;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.WalkInBookingRequest;
import com.example.pbl6.dto.service.ServiceOrderRequest;
import com.example.pbl6.entity.Invoice;
import com.example.pbl6.entity.Room;
import com.example.pbl6.entity.RoomType;
import com.example.pbl6.entity.Service;
import com.example.pbl6.entity.Voucher;
import com.example.pbl6.repository.InvoiceRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.repository.RoomTypeRepository;
import com.example.pbl6.repository.ServiceRepository;
import com.example.pbl6.repository.VoucherRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:voucher_financial_sync_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "spring.sql.init.mode=never",
        "jwt.secret=voucher-financial-sync-test-secret-key-at-least-32-bytes",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
class VoucherFinancialConsistencyTest {

    @Autowired private CustomerBookingService customerBookingService;
    @Autowired private CustomerBillingService customerBillingService;
    @Autowired private StaffBookingService staffBookingService;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private VoucherRepository voucherRepository;
    @Autowired private InvoiceRepository invoiceRepository;
    @Autowired private ServiceRepository serviceRepository;

    private Room createRoom(String roomNumber, BigDecimal price) {
        RoomType rt = roomTypeRepository.save(RoomType.builder()
                .typeName("Voucher Test Type " + roomNumber)
                .capacity(2)
                .basePrice(price)
                .build());
        return roomRepository.save(Room.builder()
                .roomNumber(roomNumber)
                .roomType(rt)
                .floor(3)
                .status(RoomStatus.AVAILABLE.name())
                .build());
    }

    @Test
    @DisplayName("Online booking áp dụng Voucher giữ nguyên discountAmount trên Invoice DRAFT, LiveFolio và Invoice PAID sau Check-out")
    void onlineBookingPreservesVoucherDiscountAcrossFullLifecycle() {
        Room room = createRoom("VF-101", new BigDecimal("1000000"));
        voucherRepository.save(Voucher.builder()
                .voucherCode("VFIN10PCT")
                .voucherName("Giảm 10% tối đa 200k")
                .discountType("PERCENTAGE")
                .discountValue(new BigDecimal("10"))
                .maxDiscountAmount(new BigDecimal("200000"))
                .minOrderAmount(new BigDecimal("500000"))
                .usageLimit(50)
                .usedCount(0)
                .isActive(true)
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(30))
                .build());

        LocalDate today = LocalDate.now();
        // 2 đêm x 1.000.000 = 2.000.000đ; Voucher 10% = 200.000đ; cọc 30% của 1.800.000 = 540.000đ
        BookingDetailResponse created = customerBookingService.createBooking(
                BookingCreateRequest.builder()
                        .roomId(room.getRoomId())
                        .checkInDate(today)
                        .checkOutDate(today.plusDays(2))
                        .guestCount(2)
                        .fullName("Voucher Online Guest")
                        .phone("0944000001")
                        .voucherCode("VFIN10PCT")
                        .build(),
                null
        );
        assertThat(created.getDepositRequired()).isEqualByComparingTo("540000");

        // Trước khi nộp cọc: LiveFolio vẫn hiển thị giảm giá 200.000đ
        LiveFolioResponse preDepositFolio = customerBillingService.getLiveFolio(created.getBookingCode());
        assertThat(preDepositFolio.getRoomCharge()).isEqualByComparingTo("2000000");
        assertThat(preDepositFolio.getDiscountAmount()).isEqualByComparingTo("200000");
        // Tổng = 2.000.000 + 200.000 (10% VAT) - 200.000 (Voucher) = 2.000.000đ
        assertThat(preDepositFolio.getTotalAmount()).isEqualByComparingTo("2000000");

        // Xác nhận cọc -> Invoice DRAFT phải lưu discountAmount = 200.000đ (không được về 0!)
        customerBookingService.confirmDepositManual(created.getBookingCode(), null);
        Invoice draftInvoice = invoiceRepository.findByBooking_BookingId(created.getBookingId()).get(0);
        assertThat(draftInvoice.getDiscountAmount()).isEqualByComparingTo("200000");

        // Check-in & Check-out -> Invoice PAID phải giữ nguyên discountAmount = 200.000đ & totalAmount = 2.000.000đ
        customerBillingService.checkInGuest(created.getBookingCode(), "receptionist");
        LiveFolioResponse settled = customerBillingService.settleCheckout(
                created.getBookingCode(),
                SettlementRequest.builder().paymentMethod("BANK_TRANSFER").build(),
                "receptionist"
        );
        assertThat(settled.getBookingStatus()).isEqualTo(BookingStatus.CHECKED_OUT.name());
        assertThat(settled.getDiscountAmount()).isEqualByComparingTo("200000");
        assertThat(settled.getTotalAmount()).isEqualByComparingTo("2000000");

        Invoice paidInvoice = invoiceRepository.findByBooking_BookingId(created.getBookingId()).get(0);
        assertThat(paidInvoice.getDiscountAmount()).isEqualByComparingTo("200000");
        assertThat(paidInvoice.getTotalAmount()).isEqualByComparingTo("2000000");
    }

    @Test
    @DisplayName("Walk-in áp dụng Voucher + gọi dịch vụ lưu trú không bị trừ trùng Voucher 2 lần")
    void walkInWithVoucherAndServiceOrderDoesNotDoubleDiscount() {
        Room room = createRoom("VF-102", new BigDecimal("1000000"));
        Service activeService = serviceRepository.findByIsActiveTrue().get(0);
        voucherRepository.save(Voucher.builder()
                .voucherCode("VFIN100K")
                .voucherName("Giảm cố định 100k")
                .discountType("FIXED_AMOUNT")
                .discountValue(new BigDecimal("100000"))
                .minOrderAmount(new BigDecimal("300000"))
                .usageLimit(50)
                .usedCount(0)
                .isActive(true)
                .validFrom(LocalDateTime.now().minusDays(1))
                .validTo(LocalDateTime.now().plusDays(30))
                .build());

        LocalDate today = LocalDate.now();
        WalkInBookingRequest walkInReq = new WalkInBookingRequest();
        walkInReq.setRoomId(room.getRoomId());
        walkInReq.setCheckInDate(today);
        walkInReq.setCheckOutDate(today.plusDays(1));
        walkInReq.setGuestCount(2);
        walkInReq.setFullName("Walkin Voucher Guest");
        walkInReq.setPhone("0944000002");
        walkInReq.setVoucherCode("VFIN100K");
        walkInReq.setCheckInImmediately(true);
        walkInReq.setAmountPaid(BigDecimal.ZERO);
        walkInReq.setPaymentMethod("BANK_TRANSFER");

        BookingDetailResponse walkIn = staffBookingService.createWalkInBooking(walkInReq, "receptionist");

        // Invoice DRAFT lưu roomCharge gốc = 1.000.000đ và discountAmount = 100.000đ riêng biệt
        Invoice draft = invoiceRepository.findByBooking_BookingId(walkIn.getBookingId()).get(0);
        assertThat(draft.getRoomCharge()).isEqualByComparingTo("1000000");
        assertThat(draft.getDiscountAmount()).isEqualByComparingTo("100000");

        // Gọi thêm 1 dịch vụ lưu trú -> đảm bảo roomCharge vẫn là 1.000.000đ và chỉ trừ Voucher 1 lần (100.000đ)
        customerBillingService.orderInStayService(
                ServiceOrderRequest.builder()
                        .bookingCode(walkIn.getBookingCode())
                        .serviceId(activeService.getServiceId())
                        .quantity(1)
                        .build(),
                "receptionist"
        );

        BigDecimal svcPrice = activeService.getUnitPrice();
        BigDecimal expectedSubtotal = new BigDecimal("1000000").add(svcPrice);
        BigDecimal expectedTax = expectedSubtotal.multiply(new BigDecimal("0.10"));
        BigDecimal expectedTotal = expectedSubtotal.add(expectedTax).subtract(new BigDecimal("100000"));

        LiveFolioResponse folio = customerBillingService.getLiveFolio(walkIn.getBookingCode());
        assertThat(folio.getRoomCharge()).isEqualByComparingTo("1000000");
        assertThat(folio.getDiscountAmount()).isEqualByComparingTo("100000");
        assertThat(folio.getTotalAmount()).isEqualByComparingTo(expectedTotal);
    }
}
