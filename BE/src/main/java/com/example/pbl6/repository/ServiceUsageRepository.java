package com.example.pbl6.repository;

import com.example.pbl6.entity.ServiceUsage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface ServiceUsageRepository extends JpaRepository<ServiceUsage, Integer> {
    List<ServiceUsage> findByBooking_BookingId(Integer bookingId);
    List<ServiceUsage> findByBooking_Customer_CustomerIdOrderByUsedAtDesc(Integer customerId);

    @Query("""
            SELECT su FROM ServiceUsage su
            JOIN FETCH su.service s
            LEFT JOIN FETCH s.category c
            WHERE su.usedAt >= :start AND su.usedAt < :end
            """)
    List<ServiceUsage> findByUsedAtRangeWithService(@Param("start") LocalDateTime start,
                                                    @Param("end") LocalDateTime end);
}
