package com.example.pbl6.dto.notification;

import java.time.LocalDateTime;

public record NotificationDto(
        Long id,
        String title,
        String body,
        String type,
        Long targetId,
        boolean isRead,
        LocalDateTime createdAt) {
}
