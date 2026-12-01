package com.example.pbl6.repository;

import com.example.pbl6.entity.DeviceToken;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface DeviceTokenRepository extends JpaRepository<DeviceToken, Integer> {

    Optional<DeviceToken> findByFcmToken(String token);

    List<DeviceToken> findByAccountIdAndIsActiveTrue(Integer accountId);

    int deleteByFcmTokenAndAccountId(String token, Integer accountId);
}
