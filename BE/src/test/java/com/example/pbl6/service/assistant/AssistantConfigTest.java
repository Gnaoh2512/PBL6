package com.example.pbl6.service.assistant;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AssistantConfigTest {
    @Test
    void explicitLocalHttpFlagAllowsOnlyLoopbackWithoutChangingCookieSecurity() {
        var environment = new MockEnvironment().withProperty("assistant.allow-local-http", "true");

        var config = new AssistantConfig(
                true, "production", "service-test", "http://127.0.0.1:8006", "http://localhost:3000", environment);

        assertEquals("http://127.0.0.1:8006/internal/assistant/turn", config.endpoint.toString());
        assertTrue(config.secureCookie);
    }

    @Test
    void rejectsRemoteHttpEvenWhenLocalHttpFlagIsEnabled() {
        var environment = new MockEnvironment().withProperty("assistant.allow-local-http", "true");

        assertThrows(IllegalArgumentException.class, () -> new AssistantConfig(
                true, "production", "service-test", "http://ai.example.com", "http://localhost:3000", environment));
    }

    @Test
    void rejectsLoopbackHttpByDefaultOutsideLocalProfile() {
        var environment = new MockEnvironment();

        assertThrows(IllegalArgumentException.class, () -> new AssistantConfig(
                true, "production", "service-test", "http://127.0.0.1:8006", "http://localhost:3000", environment));
    }
}
