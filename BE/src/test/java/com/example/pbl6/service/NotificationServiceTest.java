package com.example.pbl6.service;

import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.NotificationRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private NotificationService notificationService;

    @Test
    void notifyPersistsNotificationAndPublishesCreatedEvent() {
        notificationService.notify(17, "New task", "Check room 204", "MAINTENANCE", 91L);

        ArgumentCaptor<NotificationRecord> saved = ArgumentCaptor.forClass(NotificationRecord.class);
        verify(notificationRepository).save(saved.capture());
        NotificationRecord notification = saved.getValue();
        assertThat(notification.getAccountId()).isEqualTo(17);
        assertThat(notification.getTitle()).isEqualTo("New task");
        assertThat(notification.getBody()).isEqualTo("Check room 204");
        assertThat(notification.getType()).isEqualTo("MAINTENANCE");
        assertThat(notification.getTargetId()).isEqualTo(91L);
        assertThat(notification.getIsRead()).isFalse();
        assertThat(notification.getCreatedAt()).isNotNull();
        verify(eventPublisher).publishEvent(new NotificationCreatedEvent(notification));
    }

    @Test
    void notifyIgnoresMissingRecipient() {
        notificationService.notify(null, "New task", "Check room 204", "MAINTENANCE", 91L);

        verifyNoInteractions(notificationRepository, eventPublisher);
    }
}
