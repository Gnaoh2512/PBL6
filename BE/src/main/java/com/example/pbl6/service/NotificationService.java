package com.example.pbl6.service;

import com.example.pbl6.dto.notification.NotificationDto;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public void notify(Integer accountId, String title, String body, String type, Long targetId) {
        if (accountId == null) {
            return;
        }
        NotificationRecord notification = new NotificationRecord();
        notification.setAccountId(accountId);
        notification.setTitle(title);
        notification.setBody(body);
        notification.setType(type);
        notification.setTargetId(targetId);
        notification.setIsRead(false);
        notification.setCreatedAt(LocalDateTime.now());
        notificationRepository.save(notification);
        eventPublisher.publishEvent(new NotificationCreatedEvent(notification));
    }

    @Transactional(readOnly = true)
    public Page<NotificationDto> getInbox(Integer accountId, Pageable pageable) {
        return notificationRepository.findByAccountIdOrderByCreatedAtDesc(accountId, pageable)
                .map(this::toDto);
    }

    @Transactional(readOnly = true)
    public long getUnreadCount(Integer accountId) {
        return notificationRepository.countByAccountIdAndIsReadFalse(accountId);
    }

    @Transactional
    public boolean markRead(Integer accountId, Long notificationId) {
        return notificationRepository.markRead(notificationId, accountId) > 0;
    }

    @Transactional
    public int markAllRead(Integer accountId) {
        return notificationRepository.markAllRead(accountId);
    }

    public NotificationDto toDto(NotificationRecord notification) {
        return new NotificationDto(notification.getNotificationId(), notification.getTitle(), notification.getBody(),
                notification.getType(), notification.getTargetId(), Boolean.TRUE.equals(notification.getIsRead()),
                notification.getCreatedAt());
    }
}
