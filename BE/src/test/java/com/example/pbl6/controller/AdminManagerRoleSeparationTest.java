package com.example.pbl6.controller;

import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.Room;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.oneOf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies strict RBAC separation between system ADMIN (accounts + audit logs only)
 * and hotel MANAGER (hotel business management + operational supervision).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:rbac_separation_test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.sql.init.mode=never",
        "jwt.secret=rbac-separation-test-secret-key-32-bytes-long",
        "firebase.enabled=false",
        "assistant.enabled=false"
})
@Transactional
class AdminManagerRoleSeparationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    private String bearer(String username, String roleCode) {
        Account acc = accountRepository.findByUsername(username).orElseThrow();
        return "Bearer " + jwtTokenProvider.generateToken(acc.getUsername(), roleCode, acc.getAccountId());
    }

    @Test
    void adminCanAccessSystemEndpointsAndIsForbiddenFromHotelBusinessAndOperations() throws Exception {
        String adminAuth = bearer("admin", "ROLE_ADMIN");

        // Allowed: system administration
        mockMvc.perform(get("/api/admin/accounts").header("Authorization", adminAuth))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/audit-logs").header("Authorization", adminAuth))
                .andExpect(status().isOk());

        // Forbidden: hotel business management, operational staff endpoints, and customer endpoints
        List<String> forbiddenForAdmin = List.of(
                "/api/admin/reports/summary",
                "/api/admin/rooms",
                "/api/admin/services",
                "/api/admin/shifts",
                "/api/admin/schedules",
                "/api/admin/vouchers",
                "/api/admin/equipment",
                "/api/admin/loyalty/customers",
                "/api/admin/staff-members",
                "/api/staff/bookings",
                "/api/staff/cashier-shifts",
                "/api/staff/service-requests",
                "/api/staff/maintenance/requests",
                "/api/staff/room-cleaning",
                "/api/staff/schedules/me",
                "/api/customer/loyalty/profile",
                "/api/customer/service-requests/my-requests"
        );
        for (String endpoint : forbiddenForAdmin) {
            mockMvc.perform(get(endpoint).header("Authorization", adminAuth))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void managerCanAccessHotelBusinessAndStaffDirectoryButIsForbiddenFromSystemAdminEndpoints() throws Exception {
        String managerAuth = bearer("manager", "ROLE_MANAGER");

        // Forbidden: system administration
        mockMvc.perform(get("/api/admin/accounts").header("Authorization", managerAuth))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/audit-logs").header("Authorization", managerAuth))
                .andExpect(status().isForbidden());

        // Allowed: operational staff directory (excludes ADMIN and CUSTOMER)
        mockMvc.perform(get("/api/admin/staff-members").header("Authorization", managerAuth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].role.roleCode", everyItem(not(oneOf("ROLE_ADMIN", "ROLE_CUSTOMER")))));

        // Allowed: hotel business management & operations
        List<String> allowedForManager = List.of(
                "/api/admin/reports/summary",
                "/api/admin/rooms",
                "/api/admin/services",
                "/api/admin/shifts",
                "/api/admin/vouchers",
                "/api/admin/equipment",
                "/api/admin/loyalty/customers",
                "/api/staff/bookings",
                "/api/staff/cashier-shifts",
                "/api/staff/service-requests",
                "/api/staff/maintenance/requests",
                "/api/staff/room-cleaning",
                "/api/staff/schedules/me"
        );
        for (String endpoint : allowedForManager) {
            mockMvc.perform(get(endpoint).header("Authorization", managerAuth))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void onlineBookingCreationRequiresAuthenticatedCustomer() throws Exception {
        Room room = roomRepository.findAll().stream()
                .filter(r -> "AVAILABLE".equalsIgnoreCase(r.getStatus()))
                .findFirst().orElseThrow();
        String body = """
                {
                  "roomId": %d,
                  "checkInDate": "%s",
                  "checkOutDate": "%s",
                  "guestCount": 1,
                  "fullName": "Khach Test",
                  "phone": "0912345678"
                }
                """.formatted(room.getRoomId(), LocalDate.now().plusDays(40), LocalDate.now().plusDays(41));

        // Anonymous -> 401 Unauthorized
        mockMvc.perform(post("/api/public/bookings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());

        // Non-customer roles -> 403 Forbidden
        for (String[] pair : List.of(
                new String[]{"admin", "ROLE_ADMIN"},
                new String[]{"manager", "ROLE_MANAGER"},
                new String[]{"receptionist", "ROLE_RECEPTIONIST"}
        )) {
            mockMvc.perform(post("/api/public/bookings")
                            .header("Authorization", bearer(pair[0], pair[1]))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isForbidden());
        }

        // Customer -> 201 Created
        mockMvc.perform(post("/api/public/bookings")
                        .header("Authorization", bearer("customer1", "ROLE_CUSTOMER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.bookingCode").isNotEmpty());
    }
}
