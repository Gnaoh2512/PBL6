package com.example.pbl6.controller;

import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.DeviceTokenRepository;
import com.example.pbl6.repository.NotificationRepository;
import com.example.pbl6.security.JwtTokenProvider;
import com.example.pbl6.service.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:notification_test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.sql.init.mode=never",
        "jwt.secret=notification-test-secret-key-at-least-32-bytes-long",
        "firebase.enabled=true",
        "firebase.credentials-base64=",
        "assistant.enabled=false"
})
@Transactional
class NotificationApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private DeviceTokenRepository deviceTokenRepository;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    private Account manager;
    private String token;

    @BeforeEach
    void setUp() {
        manager = accountRepository.findByUsername("manager").orElseThrow();
        token = jwtTokenProvider.generateToken(manager.getUsername(), "ROLE_MANAGER", manager.getAccountId());
    }

    @Test
    void notificationRoutesRequireAuthentication() throws Exception {
        List<RequestBuilder> requests = List.of(
                post("/api/devices").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"dummy\",\"platform\":\"android\"}"),
                delete("/api/devices").param("token", "dummy"),
                get("/api/notifications"),
                get("/api/notifications/unread-count"),
                patch("/api/notifications/1/read"),
                patch("/api/notifications/read-all"),
                get("/api/notifications/stream")
        );

        for (RequestBuilder request : requests) {
            mockMvc.perform(request).andExpect(status().isUnauthorized());
        }
    }

    @Test
    void authenticatedAccountCanRegisterDeviceReadInboxAndMarkNotificationsRead() throws Exception {
        mockMvc.perform(post("/api/devices")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"dummy-fcm-token\",\"platform\":\"android\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/devices")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"dummy-fcm-token\",\"platform\":\"android\"}"))
                .andExpect(status().isOk());
        assertThat(deviceTokenRepository.findByFcmToken("dummy-fcm-token")).isPresent();
        assertThat(deviceTokenRepository.count()).isEqualTo(1);

        notificationService.notify(manager.getAccountId(), "New task", "Task details", "MAINTENANCE", 42L);
        NotificationRecord notification = notificationRepository.findAll().getFirst();
        mockMvc.perform(get("/api/notifications")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].id").value(notification.getNotificationId()));
        mockMvc.perform(get("/api/notifications/unread-count")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(1));
        mockMvc.perform(patch("/api/notifications/{id}/read", notification.getNotificationId())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/notifications/unread-count")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(0));
        mockMvc.perform(delete("/api/devices").param("token", "dummy-fcm-token")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        assertThat(deviceTokenRepository.count()).isZero();
    }

    @Test
    void streamIsAvailableToAuthenticatedAccount() throws Exception {
        mockMvc.perform(get("/api/notifications/stream").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void inboxAndReadUpdatesAreScopedToAuthenticatedAccount() throws Exception {
        notificationService.notify(manager.getAccountId(), "Private", "Manager only", "BOOKING", 51L);
        NotificationRecord notification = notificationRepository.findAll().getFirst();
        Account otherAccount = accountRepository.findByUsername("customer1").orElseThrow();
        String otherToken = jwtTokenProvider.generateToken(
                otherAccount.getUsername(), "ROLE_CUSTOMER", otherAccount.getAccountId());

        mockMvc.perform(get("/api/notifications/unread-count")
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(0));
        mockMvc.perform(patch("/api/notifications/{id}/read", notification.getNotificationId())
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isNotFound());
        assertThat(notificationRepository.findById(notification.getNotificationId()).orElseThrow().getIsRead())
                .isFalse();

        notificationService.notify(manager.getAccountId(), "Second", "Also manager only", "BOOKING", 52L);
        mockMvc.perform(patch("/api/notifications/read-all").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(2));
    }
}
