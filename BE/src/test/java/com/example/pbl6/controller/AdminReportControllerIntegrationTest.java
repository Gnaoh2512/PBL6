package com.example.pbl6.controller;

import com.example.pbl6.entity.*;
import com.example.pbl6.repository.*;
import com.example.pbl6.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:report_test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.sql.init.mode=never",
        "jwt.secret=report-test-secret-key-at-least-32-bytes-long",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
@Transactional
class AdminReportControllerIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private AccountRepository accountRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private BookingRoomRepository bookingRoomRepository;
    @Autowired private InvoiceRepository invoiceRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    private String tokenFor(String username, String roleCode) {
        Account acc = accountRepository.findByUsername(username).orElseThrow();
        return jwtTokenProvider.generateToken(acc.getUsername(), roleCode, acc.getAccountId());
    }

    @Test
    void enforcesRoleBasedAccessControlAcrossAllSevenRoles() throws Exception {
        // Unauthenticated -> 401
        mockMvc.perform(get("/api/admin/reports/summary"))
                .andExpect(status().isUnauthorized());

        // Non-manager roles (including system ADMIN) -> 403 Forbidden
        Map<String, String> forbiddenRoles = Map.of(
                "admin", "ROLE_ADMIN",
                "customer1", "ROLE_CUSTOMER",
                "receptionist", "ROLE_RECEPTIONIST",
                "housekeeper", "ROLE_HOUSEKEEPING",
                "technician", "ROLE_MAINTENANCE",
                "servicestaff", "ROLE_SERVICE_STAFF"
        );
        for (Map.Entry<String, String> entry : forbiddenRoles.entrySet()) {
            mockMvc.perform(get("/api/admin/reports/summary")
                            .header("Authorization", "Bearer " + tokenFor(entry.getKey(), entry.getValue())))
                    .andExpect(status().isForbidden());
        }

        // Manager -> 200 with default 30-day range when params omitted
        mockMvc.perform(get("/api/admin/reports/summary")
                        .header("Authorization", "Bearer " + tokenFor("manager", "ROLE_MANAGER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.granularity").value("DAY"))
                .andExpect(jsonPath("$.data.periodDays").value(30))
                .andExpect(jsonPath("$.data.revenueSeries.length()").value(30))
                .andExpect(jsonPath("$.data.kpis").exists())
                .andExpect(jsonPath("$.data.operations.cashierShifts").exists());

        // Manager -> 200 with MONTH granularity for > 31 days
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2026-01-01")
                        .param("to", "2026-03-31")
                        .header("Authorization", "Bearer " + tokenFor("manager", "ROLE_MANAGER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.granularity").value("MONTH"))
                .andExpect(jsonPath("$.data.revenueSeries.length()").value(3));
    }

    @Test
    void rejectsInvalidDateRangeTooLongRangeAndMalformedDateParam() throws Exception {
        String managerToken = tokenFor("manager", "ROLE_MANAGER");

        // Inverted range -> 400
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2026-11-20")
                        .param("to", "2026-11-01")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isBadRequest());

        // Range > 366 days -> 400
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2025-01-01")
                        .param("to", "2026-02-01")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isBadRequest());

        // Malformed date string -> 400 (handled by MethodArgumentTypeMismatchException)
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "not-a-date")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aggregatesRealPersistedEntitiesEndToEndInH2() throws Exception {
        Customer customer = customerRepository.findAll().get(0);
        Room room = roomRepository.findAll().get(0);

        // Use a dedicated isolated past month so DataInitializer's current-date demo data does not interfere
        LocalDate from = LocalDate.of(2025, 5, 1);
        LocalDate to = LocalDate.of(2025, 5, 10);

        Booking booking = bookingRepository.saveAndFlush(Booking.builder()
                .bookingCode("BK-RPT-E2E-1")
                .customer(customer)
                .checkInDate(LocalDate.of(2025, 5, 2))
                .checkOutDate(LocalDate.of(2025, 5, 5))
                .guestCount(2)
                .status("CHECKED_OUT")
                .source("ONLINE")
                .build());
        jdbcTemplate.update("UPDATE booking SET created_at = ? WHERE booking_id = ?",
                LocalDateTime.of(2025, 5, 2, 9, 0), booking.getBookingId());

        bookingRoomRepository.saveAndFlush(BookingRoom.builder()
                .booking(booking)
                .room(room)
                .plannedCheckin(LocalDate.of(2025, 5, 2))
                .plannedCheckout(LocalDate.of(2025, 5, 5))
                .priceApplied(new BigDecimal("1500000"))
                .status("CHECKED_OUT")
                .build());

        Invoice activeInv = invoiceRepository.saveAndFlush(Invoice.builder()
                .invoiceNumber("INV-RPT-E2E-1")
                .booking(booking)
                .roomCharge(new BigDecimal("4500000"))
                .serviceCharge(new BigDecimal("500000"))
                .taxAmount(BigDecimal.ZERO)
                .discountAmount(new BigDecimal("250000"))
                .loyaltyDiscountAmount(new BigDecimal("150000"))
                .totalAmount(new BigDecimal("4600000"))
                .status("PAID")
                .issuedAt(LocalDateTime.of(2025, 5, 5, 11, 0))
                .build());

        invoiceRepository.saveAndFlush(Invoice.builder()
                .invoiceNumber("INV-RPT-E2E-CANCEL")
                .booking(booking)
                .roomCharge(new BigDecimal("9000000"))
                .totalAmount(new BigDecimal("9000000"))
                .status("CANCELED")
                .issuedAt(LocalDateTime.of(2025, 5, 5, 10, 0))
                .build());

        Payment pay = paymentRepository.saveAndFlush(Payment.builder()
                .booking(booking)
                .invoice(activeInv)
                .type("PAYMENT")
                .method("VIETQR")
                .amount(new BigDecimal("4600000"))
                .build());
        Payment refund = paymentRepository.saveAndFlush(Payment.builder()
                .booking(booking)
                .invoice(activeInv)
                .type("REFUND")
                .method("CASH")
                .amount(new BigDecimal("600000"))
                .build());
        jdbcTemplate.update("UPDATE payment SET paid_at = ? WHERE payment_id = ?",
                LocalDateTime.of(2025, 5, 5, 11, 5), pay.getPaymentId());
        jdbcTemplate.update("UPDATE payment SET paid_at = ? WHERE payment_id = ?",
                LocalDateTime.of(2025, 5, 6, 12, 0), refund.getPaymentId());

        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", from.toString())
                        .param("to", to.toString())
                        .header("Authorization", "Bearer " + tokenFor("manager", "ROLE_MANAGER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kpis.netCashRevenue").value(4000000))
                .andExpect(jsonPath("$.data.kpis.grossCashInflow").value(4600000))
                .andExpect(jsonPath("$.data.kpis.totalRefund").value(600000))
                .andExpect(jsonPath("$.data.kpis.invoicedRevenue").value(4600000))
                .andExpect(jsonPath("$.data.kpis.totalDiscount").value(400000))
                .andExpect(jsonPath("$.data.kpis.soldRoomNights").value(3))
                .andExpect(jsonPath("$.data.kpis.adr").value(1500000))
                .andExpect(jsonPath("$.data.kpis.totalBookings").value(1))
                .andExpect(jsonPath("$.data.topRoomTypes[0].soldNights").value(3));
    }
}
