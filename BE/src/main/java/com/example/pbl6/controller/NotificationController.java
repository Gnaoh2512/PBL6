package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.notification.DeviceTokenRequest;
import com.example.pbl6.dto.notification.NotificationDto;
import com.example.pbl6.security.CustomUserDetails;
import com.example.pbl6.service.DeviceTokenService;
import com.example.pbl6.service.NotificationService;
import com.example.pbl6.service.SseRegistry;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.web.PagedModel;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    private final DeviceTokenService deviceTokenService;
    private final SseRegistry sseRegistry;

    @PostMapping("/devices")
    public ResponseEntity<ApiResponse<Void>> registerDevice(
            @AuthenticationPrincipal CustomUserDetails principal,
            @Valid @RequestBody DeviceTokenRequest request) {
        deviceTokenService.register(principal.getAccount().getAccountId(), request);
        return ResponseEntity.ok(ApiResponse.ok("Device registered", null));
    }

    @DeleteMapping("/devices")
    public ResponseEntity<ApiResponse<Void>> unregisterDevice(
            @AuthenticationPrincipal CustomUserDetails principal,
            @RequestParam String token) {
        deviceTokenService.unregister(principal.getAccount().getAccountId(), token);
        return ResponseEntity.ok(ApiResponse.ok("Device unregistered", null));
    }

    @GetMapping("/notifications")
    public ResponseEntity<ApiResponse<PagedModel<NotificationDto>>> getInbox(
            @AuthenticationPrincipal CustomUserDetails principal,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        PageRequest pageable = PageRequest.of(Math.max(page, 0), Math.max(1, Math.min(size, 100)));
        Page<NotificationDto> notifications = notificationService.getInbox(
                principal.getAccount().getAccountId(), pageable);
        return ResponseEntity.ok(ApiResponse.ok(new PagedModel<>(notifications)));
    }

    @GetMapping("/notifications/unread-count")
    public ResponseEntity<ApiResponse<Long>> getUnreadCount(
            @AuthenticationPrincipal CustomUserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(notificationService.getUnreadCount(
                principal.getAccount().getAccountId())));
    }

    @PatchMapping("/notifications/{id}/read")
    public ResponseEntity<ApiResponse<Void>> markRead(
            @AuthenticationPrincipal CustomUserDetails principal,
            @PathVariable Long id) {
        if (!notificationService.markRead(principal.getAccount().getAccountId(), id)) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(ApiResponse.ok("Notification marked read", null));
    }

    @PatchMapping("/notifications/read-all")
    public ResponseEntity<ApiResponse<Integer>> markAllRead(
            @AuthenticationPrincipal CustomUserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(notificationService.markAllRead(
                principal.getAccount().getAccountId())));
    }

    @GetMapping(path = "/notifications/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@AuthenticationPrincipal CustomUserDetails principal) {
        return sseRegistry.register(principal.getAccount().getAccountId());
    }
}
