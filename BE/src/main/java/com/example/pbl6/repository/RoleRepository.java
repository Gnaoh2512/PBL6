package com.example.pbl6.repository;

import com.example.pbl6.entity.Role;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface RoleRepository extends JpaRepository<Role, Integer> {
    Optional<Role> findByRoleCode(String roleCode);

    /** Anchor row lock used to serialise single-open-resource operations (e.g. shared cashier shift open). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Role r WHERE r.roleCode = :roleCode")
    Optional<Role> findByRoleCodeForUpdate(@Param("roleCode") String roleCode);
}
