package com.example.pbl6.repository;

import com.example.pbl6.entity.MaintenanceRequest;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface MaintenanceRequestRepository extends JpaRepository<MaintenanceRequest, Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT m FROM MaintenanceRequest m WHERE m.requestId = :id")
    Optional<MaintenanceRequest> findByIdForUpdate(@Param("id") Integer id);

    List<MaintenanceRequest> findByEquipment_EquipmentId(Integer equipmentId);
    List<MaintenanceRequest> findByRoom_RoomId(Integer roomId);
    List<MaintenanceRequest> findByStatus(String status);
    List<MaintenanceRequest> findByStatusIn(java.util.Collection<String> statuses);
    List<MaintenanceRequest> findByPriority(String priority);

    @Query("SELECT m FROM MaintenanceRequest m WHERE m.reportedAt >= :start AND m.reportedAt < :end")
    List<MaintenanceRequest> findByReportedAtRange(@Param("start") LocalDateTime start,
                                                   @Param("end") LocalDateTime end);
}
