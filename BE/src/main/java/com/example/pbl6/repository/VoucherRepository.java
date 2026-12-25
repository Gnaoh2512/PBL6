package com.example.pbl6.repository;

import com.example.pbl6.entity.Voucher;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface VoucherRepository extends JpaRepository<Voucher, Integer> {
    Optional<Voucher> findByVoucherCodeIgnoreCase(String voucherCode);

    /** Row lock: serialises concurrent voucher redemptions via the UNIQUE index on voucher_code (caller passes trimmed UPPERCASE code). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT v FROM Voucher v WHERE v.voucherCode = :voucherCode")
    Optional<Voucher> findByVoucherCodeForUpdate(@Param("voucherCode") String voucherCode);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT v FROM Voucher v WHERE v.voucherId = :voucherId")
    Optional<Voucher> findByIdForUpdate(@Param("voucherId") Integer voucherId);
    boolean existsByVoucherCodeIgnoreCase(String voucherCode);
    List<Voucher> findByIsActiveTrue();

    default Optional<Voucher> findByCodeIgnoreCase(String code) {
        return findByVoucherCodeIgnoreCase(code);
    }

    default boolean existsByCodeIgnoreCase(String code) {
        return existsByVoucherCodeIgnoreCase(code);
    }
}
