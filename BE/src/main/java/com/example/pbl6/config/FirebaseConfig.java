package com.example.pbl6.config;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Base64;

@Configuration
public class FirebaseConfig {

    @Bean
    @ConditionalOnProperty(name = "firebase.enabled", havingValue = "true", matchIfMissing = true)
    FirebaseMessaging firebaseMessaging(
            @Value("${firebase.credentials-base64:}") String credentialsBase64) throws IOException {
        if (credentialsBase64 == null || credentialsBase64.isBlank()) {
            return null;
        }

        byte[] credentialsJson = Base64.getDecoder().decode(credentialsBase64.trim());
        GoogleCredentials credentials = GoogleCredentials.fromStream(new ByteArrayInputStream(credentialsJson));
        FirebaseApp app = FirebaseApp.getApps().stream()
                .filter(existing -> FirebaseApp.DEFAULT_APP_NAME.equals(existing.getName()))
                .findFirst()
                .orElseGet(() -> FirebaseApp.initializeApp(FirebaseOptions.builder()
                        .setCredentials(credentials)
                        .build()));
        return FirebaseMessaging.getInstance(app);
    }
}
