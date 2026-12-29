package com.example.pbl6.repository;

import com.example.pbl6.entity.BookingRoom;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface BookingRoomRepository extends JpaRepository<BookingRoom, Integer> {
    List<BookingRoom> findByBooking_BookingId(Integer bookingId);
    List<BookingRoom> findByRoom_RoomId(Integer roomId);

    @Query("SELECT CASE WHEN COUNT(br) > 0 THEN true ELSE false END " +
            "FROM BookingRoom br JOIN br.booking b " +
            "WHERE br.room.roomId = :roomId " +
            "AND (br.status IS NULL OR UPPER(br.status) NOT IN ('CHECKED_OUT', 'TRANSFERRED', 'CANCELED')) " +
            "AND (b.status IS NULL OR (" +
            "    UPPER(b.status) NOT IN ('CANCELED', 'EXPIRED', 'NO_SHOW', 'CHECKED_OUT') " +
            "    AND NOT (UPPER(b.status) = 'PENDING_DEPOSIT' AND b.createdAt < :pendingExpiryThreshold)" +
            ")) " +
            "AND (" +
            "    (br.plannedCheckin < :checkOutDate AND br.plannedCheckout > :checkInDate) " +
            "    OR (UPPER(b.status) = 'CHECKED_IN' AND :checkInDate <= CURRENT_DATE)" +
            ")")
    boolean existsOverlappingActiveBooking(
            @Param("roomId") Integer roomId,
            @Param("checkInDate") LocalDate checkInDate,
            @Param("checkOutDate") LocalDate checkOutDate,
            @Param("pendingExpiryThreshold") LocalDateTime pendingExpiryThreshold
    );

    @Query("SELECT CASE WHEN COUNT(br) > 0 THEN true ELSE false END " +
            "FROM BookingRoom br JOIN br.booking b " +
            "WHERE br.room.roomId = :roomId " +
            "AND b.bookingId <> :excludeBookingId " +
            "AND (br.status IS NULL OR UPPER(br.status) NOT IN ('CHECKED_OUT', 'TRANSFERRED', 'CANCELED')) " +
            "AND (b.status IS NULL OR (" +
            "    UPPER(b.status) NOT IN ('CANCELED', 'EXPIRED', 'NO_SHOW', 'CHECKED_OUT') " +
            "    AND NOT (UPPER(b.status) = 'PENDING_DEPOSIT' AND b.createdAt < :pendingExpiryThreshold)" +
            ")) " +
            "AND (" +
            "    (br.plannedCheckin < :checkOutDate AND br.plannedCheckout > :checkInDate) " +
            "    OR (UPPER(b.status) = 'CHECKED_IN' AND :checkInDate <= CURRENT_DATE)" +
            ")")
    boolean existsOverlappingActiveBookingExcludingBooking(
            @Param("roomId") Integer roomId,
            @Param("excludeBookingId") Integer excludeBookingId,
            @Param("checkInDate") LocalDate checkInDate,
            @Param("checkOutDate") LocalDate checkOutDate,
            @Param("pendingExpiryThreshold") LocalDateTime pendingExpiryThreshold
    );

    @Query("""
            SELECT br FROM BookingRoom br
            JOIN FETCH br.booking b
            JOIN FETCH br.room r
            LEFT JOIN FETCH r.roomType rt
            WHERE br.plannedCheckin < :endExclusive
              AND br.plannedCheckout > :start
              AND (br.status IS NULL OR UPPER(br.status) <> 'CANCELED')
              AND UPPER(b.status) IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
            """)
    List<BookingRoom> findConfirmedOverlappingBookingRooms(@Param("start") LocalDate start,
                                                           @Param("endExclusive") LocalDate endExclusive);
}
