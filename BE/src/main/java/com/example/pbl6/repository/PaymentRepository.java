package com.example.pbl6.repository;

import com.example.pbl6.entity.Payment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

@Repository
public interface PaymentRepository extends JpaRepository<Payment, Integer> {
    List<Payment> findByBooking_BookingId(Integer bookingId);

    @Query("""
            SELECT p FROM Payment p
            LEFT JOIN FETCH p.booking b
            LEFT JOIN FETCH p.invoice i
            LEFT JOIN FETCH p.receivedBy r
            WHERE p.cashierShift.cashierShiftId = :shiftId
               OR (p.cashierShift IS NULL AND p.paidAt >= :startTime AND p.paidAt <= :endTime)
            ORDER BY p.paidAt DESC
            """)
    List<Payment> findPaymentsForShift(@Param("shiftId") Integer shiftId,
                                       @Param("startTime") LocalDateTime startTime,
                                       @Param("endTime") LocalDateTime endTime);

    @Query("""
            SELECT p FROM Payment p
            WHERE p.paidAt >= :start AND p.paidAt < :end
            ORDER BY p.paidAt ASC
            """)
    List<Payment> findByPaidAtRange(@Param("start") LocalDateTime start,
                                    @Param("end") LocalDateTime end);

    @Query("""
            SELECT p FROM Payment p
            LEFT JOIN FETCH p.cashierShift cs
            WHERE cs.cashierShiftId IN :shiftIds
            """)
    List<Payment> findByCashierShiftIds(@Param("shiftIds") Collection<Integer> shiftIds);
}
