package com.example.pbl6.service;

import com.example.pbl6.dto.notification.NotificationDto;
import com.example.pbl6.entity.DeviceToken;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.DeviceTokenRepository;
import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.BatchResponse;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.MessagingErrorCode;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.SendResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
@Slf4j
public class NotificationDispatcher {

    private final SseRegistry sseRegistry;
    private final DeviceTokenRepository deviceTokenRepository;
    private final Optional<FirebaseMessaging> firebaseMessaging;
    private final NotificationService notificationService;

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onCreated(NotificationCreatedEvent event) {
        NotificationRecord notification = event.notification();
        try {
            sseRegistry.send(notification.getAccountId(), notificationService.toDto(notification));
        } catch (Exception exception) {
            log.warn("SSE notification dispatch failed for notification {}", notification.getNotificationId(), exception);
        }
        try {
            pushAndroid(notification);
        } catch (Exception exception) {
            log.warn("FCM notification dispatch failed for notification {}", notification.getNotificationId(), exception);
        }
    }

    private void pushAndroid(NotificationRecord notification) throws FirebaseMessagingException {
        if (firebaseMessaging.isEmpty()) {
            return;
        }
        List<DeviceToken> tokens = deviceTokenRepository.findByAccountIdAndIsActiveTrue(notification.getAccountId());
        FirebaseMessaging messaging = firebaseMessaging.get();
        for (int start = 0; start < tokens.size(); start += 500) {
            List<DeviceToken> batch = tokens.subList(start, Math.min(start + 500, tokens.size()));
            List<Message> messages = batch.stream().map(token -> Message.builder()
                    .setToken(token.getFcmToken())
                    .setNotification(com.google.firebase.messaging.Notification.builder()
                            .setTitle(notification.getTitle())
                            .setBody(notification.getBody())
                            .build())
                    .putData("type", String.valueOf(notification.getType()))
                    .putData("targetId", String.valueOf(notification.getTargetId()))
                    .putData("notificationId", String.valueOf(notification.getNotificationId()))
                    .setAndroidConfig(AndroidConfig.builder()
                            .setPriority(AndroidConfig.Priority.HIGH)
                            .setNotification(AndroidNotification.builder().setChannelId("default").build())
                            .build())
                    .build()).toList();
            BatchResponse response = messaging.sendEach(messages);
            for (int index = 0; index < response.getResponses().size(); index++) {
                SendResponse sendResponse = response.getResponses().get(index);
                if (!sendResponse.isSuccessful() && sendResponse.getException() != null
                        && sendResponse.getException().getMessagingErrorCode() == MessagingErrorCode.UNREGISTERED) {
                    batch.get(index).setIsActive(false);
                    deviceTokenRepository.save(batch.get(index));
                }
            }
        }
    }
}
