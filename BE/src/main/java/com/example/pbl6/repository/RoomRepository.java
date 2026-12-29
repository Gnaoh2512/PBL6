package com.example.pbl6.repository;

import com.example.pbl6.entity.Room;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RoomRepository extends JpaRepository<Room, Integer> {
    boolean existsByRoomNumber(String roomNumber);
    List<Room> findByStatus(String status);

    /** Row lock: serialises concurrent bookings on the same room so overlap checks cannot race. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Room r WHERE r.roomId = :roomId")
    Optional<Room> findByIdForUpdate(@Param("roomId") Integer roomId);

    @EntityGraph(attributePaths = "roomType")
    Optional<Room> findFirstByStatusIgnoreCaseOrderByRoomNumberAsc(String status);

    @org.springframework.data.jpa.repository.Query("SELECT r FROM Room r " +
            "JOIN FETCH r.roomType rt " +
            "WHERE UPPER(r.status) <> 'MAINTENANCE' " +
            "AND (:roomTypeId IS NULL OR rt.roomTypeId = :roomTypeId) " +
            "AND (:guestCount IS NULL OR rt.capacity >= :guestCount) " +
            "AND (:minPrice IS NULL OR rt.basePrice >= :minPrice) " +
            "AND (:maxPrice IS NULL OR rt.basePrice <= :maxPrice) " +
            "AND r.roomId NOT IN (" +
            "    SELECT br.room.roomId FROM BookingRoom br " +
            "    JOIN br.booking b " +
            "    WHERE (br.status IS NULL OR UPPER(br.status) NOT IN ('CHECKED_OUT', 'TRANSFERRED', 'CANCELED')) " +
            "    AND (b.status IS NULL OR (" +
            "        UPPER(b.status) NOT IN ('CANCELED', 'EXPIRED', 'NO_SHOW', 'CHECKED_OUT') " +
            "        AND NOT (UPPER(b.status) = 'PENDING_DEPOSIT' AND b.createdAt < :pendingExpiryThreshold)" +
            "    )) " +
            "    AND (" +
            "        (br.plannedCheckin < :checkOutDate AND br.plannedCheckout > :checkInDate) " +
            "        OR (UPPER(b.status) = 'CHECKED_IN' AND :checkInDate <= CURRENT_DATE)" +
            "    )" +
            ") " +
            "ORDER BY rt.basePrice ASC, r.roomNumber ASC")
    List<Room> findAvailableRooms(
            @org.springframework.data.repository.query.Param("checkInDate") java.time.LocalDate checkInDate,
            @org.springframework.data.repository.query.Param("checkOutDate") java.time.LocalDate checkOutDate,
            @org.springframework.data.repository.query.Param("roomTypeId") Integer roomTypeId,
            @org.springframework.data.repository.query.Param("guestCount") Integer guestCount,
            @org.springframework.data.repository.query.Param("minPrice") java.math.BigDecimal minPrice,
            @org.springframework.data.repository.query.Param("maxPrice") java.math.BigDecimal maxPrice,
            @org.springframework.data.repository.query.Param("pendingExpiryThreshold") java.time.LocalDateTime pendingExpiryThreshold
    );
}
