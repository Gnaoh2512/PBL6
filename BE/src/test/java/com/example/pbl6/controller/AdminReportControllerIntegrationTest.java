package com.example.pbl6.controller;

import com.example.pbl6.entity.Account;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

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

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    private String tokenFor(String username, String roleCode) {
        Account acc = accountRepository.findByUsername(username).orElseThrow();
        return jwtTokenProvider.generateToken(acc.getUsername(), roleCode, acc.getAccountId());
    }

    @Test
    void enforcesRoleBasedAccessControlOnReportSummary() throws Exception {
        // Unauthenticated -> 401
        mockMvc.perform(get("/api/admin/reports/summary"))
                .andExpect(status().isUnauthorized());

        // Customer -> 403
        mockMvc.perform(get("/api/admin/reports/summary")
                        .header("Authorization", "Bearer " + tokenFor("customer1", "ROLE_CUSTOMER")))
                .andExpect(status().isForbidden());

        // Receptionist -> 403
        mockMvc.perform(get("/api/admin/reports/summary")
                        .header("Authorization", "Bearer " + tokenFor("receptionist", "ROLE_RECEPTIONIST")))
                .andExpect(status().isForbidden());

        // Manager -> 200 with valid payload
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2026-11-01")
                        .param("to", "2026-11-30")
                        .header("Authorization", "Bearer " + tokenFor("manager", "ROLE_MANAGER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.granularity").value("DAY"))
                .andExpect(jsonPath("$.data.periodDays").value(30))
                .andExpect(jsonPath("$.data.revenueSeries.length()").value(30))
                .andExpect(jsonPath("$.data.kpis").exists())
                .andExpect(jsonPath("$.data.operations.cashierShifts").exists());

        // Admin -> 200
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2026-01-01")
                        .param("to", "2026-03-31")
                        .header("Authorization", "Bearer " + tokenFor("admin", "ROLE_ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.granularity").value("MONTH"))
                .andExpect(jsonPath("$.data.revenueSeries.length()").value(3));
    }

    @Test
    void rejectsInvertedDateRangeWithBadRequest() throws Exception {
        mockMvc.perform(get("/api/admin/reports/summary")
                        .param("from", "2026-11-20")
                        .param("to", "2026-11-01")
                        .header("Authorization", "Bearer " + tokenFor("manager", "ROLE_MANAGER")))
                .andExpect(status().isBadRequest());
    }
}
