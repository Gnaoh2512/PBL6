package com.example.pbl6.repository;

import com.example.pbl6.entity.ServiceRequest;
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
public interface ServiceRequestRepository extends JpaRepository<ServiceRequest, Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT sr FROM ServiceRequest sr WHERE sr.serviceRequestId = :id")
    Optional<ServiceRequest> findByIdForUpdate(@Param("id") Integer id);
    List<ServiceRequest> findByCustomer_CustomerId(Integer customerId);
    List<ServiceRequest> findByBooking_BookingId(Integer bookingId);
    List<ServiceRequest> findByBooking_BookingIdAndStatusIn(Integer bookingId, List<String> statuses);
    List<ServiceRequest> findByRoom_RoomId(Integer roomId);
    List<ServiceRequest> findByStatus(String status);
    List<ServiceRequest> findByServiceUsage_UsageId(Integer usageId);

    @Query("SELECT sr FROM ServiceRequest sr WHERE sr.requestedAt >= :start AND sr.requestedAt < :end")
    List<ServiceRequest> findByRequestedAtRange(@Param("start") LocalDateTime start,
                                                @Param("end") LocalDateTime end);
}
