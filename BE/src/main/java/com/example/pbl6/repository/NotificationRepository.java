package com.example.pbl6.repository;

import com.example.pbl6.entity.NotificationRecord;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<NotificationRecord, Long> {

    Page<NotificationRecord> findByAccountIdOrderByCreatedAtDesc(Integer accountId, Pageable pageable);

    long countByAccountIdAndIsReadFalse(Integer accountId);

    int deleteByNotificationIdAndAccountId(Long notificationId, Integer accountId);

    @Modifying
    @Query("update NotificationRecord n set n.isRead = true where n.notificationId = :notificationId and n.accountId = :accountId and n.isRead = false")
    int markRead(@Param("notificationId") Long notificationId, @Param("accountId") Integer accountId);

    @Modifying
    @Query("update NotificationRecord n set n.isRead = true where n.accountId = :accountId and n.isRead = false")
    int markAllRead(@Param("accountId") Integer accountId);
}
