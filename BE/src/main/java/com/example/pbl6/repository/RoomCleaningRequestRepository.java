package com.example.pbl6.repository;

import com.example.pbl6.entity.RoomCleaningRequest;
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
public interface RoomCleaningRequestRepository extends JpaRepository<RoomCleaningRequest, Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM RoomCleaningRequest r WHERE r.cleaningId = :id")
    Optional<RoomCleaningRequest> findByIdForUpdate(@Param("id") Integer id);
    List<RoomCleaningRequest> findByRoom_RoomId(Integer roomId);
    List<RoomCleaningRequest> findByStatus(String status);
    List<RoomCleaningRequest> findByStatusIn(java.util.Collection<String> statuses);
    List<RoomCleaningRequest> findByPriority(String priority);

    @Query("SELECT r FROM RoomCleaningRequest r WHERE r.requestedAt >= :start AND r.requestedAt < :end")
    List<RoomCleaningRequest> findByRequestedAtRange(@Param("start") LocalDateTime start,
                                                     @Param("end") LocalDateTime end);
}
