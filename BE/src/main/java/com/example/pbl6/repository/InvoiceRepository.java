package com.example.pbl6.repository;

import com.example.pbl6.entity.Invoice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface InvoiceRepository extends JpaRepository<Invoice, Integer> {
    List<Invoice> findByBooking_BookingId(Integer bookingId);
    List<Invoice> findByStatus(String status);

    @Query("""
            SELECT i FROM Invoice i
            WHERE i.issuedAt >= :start AND i.issuedAt < :end
            ORDER BY i.issuedAt ASC
            """)
    List<Invoice> findByIssuedAtRange(@Param("start") LocalDateTime start,
                                      @Param("end") LocalDateTime end);
}
