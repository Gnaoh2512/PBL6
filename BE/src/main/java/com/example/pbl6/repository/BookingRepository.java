package com.example.pbl6.repository;

import com.example.pbl6.entity.Booking;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface BookingRepository extends JpaRepository<Booking, Integer> {
    Optional<Booking> findByBookingCode(String bookingCode);
    Optional<Booking> findByIdempotencyKey(String idempotencyKey);

    /** Row lock: serialises concurrent deposit/webhook/check-in state transitions on one booking. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.bookingId = :bookingId")
    Optional<Booking> findByBookingIdForUpdate(@Param("bookingId") Integer bookingId);

    /** Row lock by bookingCode directly (avoids Hibernate L1 cache returning stale pre-lock status). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.bookingCode = :bookingCode")
    Optional<Booking> findByBookingCodeForUpdate(@Param("bookingCode") String bookingCode);
    boolean existsByBookingCode(String bookingCode);
    List<Booking> findByCustomer_CustomerId(Integer customerId);
    List<Booking> findByCustomer_CustomerIdOrderByCreatedAtDesc(Integer customerId);
    List<Booking> findByCustomer_CustomerIdAndStatusOrderByCreatedAtDesc(Integer customerId, String status);
    List<Booking> findByCustomer_PhoneOrderByCreatedAtDesc(String phone);
    List<Booking> findByCustomer_PhoneAndStatusOrderByCreatedAtDesc(String phone, String status);
    List<Booking> findByStatus(String status);
    List<Booking> findByStatusAndCreatedAtBefore(String status, java.time.LocalDateTime time);
    List<Booking> findByStatusAndCheckInDateBefore(String status, java.time.LocalDate date);

    @Query("SELECT COUNT(b) FROM Booking b " +
            "WHERE b.customer.customerId = :customerId " +
            "AND b.voucher.voucherId = :voucherId " +
            "AND (b.status IS NULL OR UPPER(b.status) NOT IN ('CANCELED', 'EXPIRED', 'NO_SHOW'))")
    long countActiveVoucherUsageByCustomer(@Param("customerId") Integer customerId, @Param("voucherId") Integer voucherId);

    @Query("""
            SELECT b FROM Booking b
            WHERE b.createdAt >= :start AND b.createdAt < :end
            ORDER BY b.createdAt ASC
            """)
    List<Booking> findByCreatedAtRange(@Param("start") java.time.LocalDateTime start,
                                       @Param("end") java.time.LocalDateTime end);
}
