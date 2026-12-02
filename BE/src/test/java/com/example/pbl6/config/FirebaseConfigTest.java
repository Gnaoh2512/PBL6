package com.example.pbl6.config;

import com.google.firebase.messaging.FirebaseMessaging;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class FirebaseConfigTest {

    @Test
    void missingBase64CredentialsDoNotCreateMessagingBeanOrPreventStartup() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(
                    new MapPropertySource("test", Map.of(
                            "firebase.enabled", "true",
                            "firebase.credentials-base64", "")));
            context.register(FirebaseConfig.class);

            context.refresh();

            assertThat(context.getBeansOfType(FirebaseMessaging.class)).isEmpty();
        }
    }
}
