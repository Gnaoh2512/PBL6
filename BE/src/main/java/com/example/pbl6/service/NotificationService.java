package com.example.pbl6.service;

import com.example.pbl6.dto.notification.NotificationDto;
import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.NotificationRepository;
import com.example.pbl6.security.CustomUserDetails;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Notification routing rules (the only way business code may create notifications):
 * <ol>
 *   <li>Every notification reaches ADMIN and MANAGER accounts, so supervisors see everything that happens.</li>
 *   <li>It also reaches the "circle" of the action: the accounts the action is about (the guest, the assigned
 *       staff member, the requester, the schedule owner ...). Callers pass that circle explicitly.</li>
 *   <li>It reaches nobody else - other staff and other guests never get it.</li>
 *   <li>The person who performed the action is not notified about their own action.</li>
 * </ol>
 */
@Service
@RequiredArgsConstructor
public class NotificationService {

    /** Hotel operations supervisor who receives operational notifications. */
    private static final List<String> SUPERVISOR_ROLES = List.of("ROLE_MANAGER");

    private final NotificationRepository notificationRepository;
    private final AccountRepository accountRepository;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Notify the circle of an action plus every active admin/manager.
     * The acting user (taken from the security context; empty for webhooks and scheduled jobs) is skipped.
     * Null circle members are ignored and duplicates are collapsed, so each account gets at most one copy.
     */
    @Transactional
    public void notifyCircle(String title, String body, String type, Long targetId, Account... circle) {
        Integer actorId = currentAccountId();
        Set<Integer> recipients = new LinkedHashSet<>();

        if (circle != null) {
            for (Account member : circle) {
                if (member != null && member.getAccountId() != null) {
                    recipients.add(member.getAccountId());
                }
            }
        }
        for (Account supervisor : accountRepository.findActiveByRoleCodes(SUPERVISOR_ROLES)) {
            if (supervisor.getAccountId() != null) {
                recipients.add(supervisor.getAccountId());
            }
        }
        if (actorId != null) {
            recipients.remove(actorId);
        }

        for (Integer accountId : recipients) {
            notify(accountId, title, body, type, targetId);
        }
    }

    /**
     * Low-level delivery to exactly one account. Business code should use {@link #notifyCircle} so the
     * admin/manager + circle rules are applied; this stays public for direct, single-recipient use and tests.
     */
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

    private Integer currentAccountId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof CustomUserDetails details
                && details.getAccount() != null) {
            return details.getAccount().getAccountId();
        }
        return null;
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
