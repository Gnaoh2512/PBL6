package com.example.pbl6.service;

import com.example.pbl6.dto.notification.DeviceTokenRequest;
import com.example.pbl6.entity.DeviceToken;
import com.example.pbl6.repository.DeviceTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class DeviceTokenService {

    private final DeviceTokenRepository deviceTokenRepository;

    @Transactional
    public void register(Integer accountId, DeviceTokenRequest request) {
        DeviceToken deviceToken = deviceTokenRepository.findByFcmToken(request.token())
                .orElseGet(DeviceToken::new);
        deviceToken.setAccountId(accountId);
        deviceToken.setFcmToken(request.token());
        deviceToken.setPlatform("android");
        deviceToken.setIsActive(true);
        deviceTokenRepository.save(deviceToken);
    }

    @Transactional
    public void unregister(Integer accountId, String token) {
        deviceTokenRepository.deleteByFcmTokenAndAccountId(token, accountId);
    }
}
