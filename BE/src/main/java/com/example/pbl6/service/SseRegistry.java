package com.example.pbl6.service;

import com.example.pbl6.dto.notification.NotificationDto;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
@Slf4j
public class SseRegistry {

    private final Map<Integer, Set<SseEmitter>> emitters = new ConcurrentHashMap<>();

    public SseEmitter register(Integer accountId) {
        SseEmitter emitter = new SseEmitter(30 * 60 * 1000L);
        emitters.computeIfAbsent(accountId, ignored -> ConcurrentHashMap.newKeySet()).add(emitter);
        Runnable cleanup = () -> remove(accountId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(error -> cleanup.run());
        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (IOException exception) {
            cleanup.run();
        }
        return emitter;
    }

    public void send(Integer accountId, NotificationDto notification) {
        Set<SseEmitter> accountEmitters = emitters.get(accountId);
        if (accountEmitters == null) {
            return;
        }
        for (SseEmitter emitter : accountEmitters) {
            try {
                emitter.send(SseEmitter.event().name("notification").data(notification));
            } catch (Exception exception) {
                log.debug("Removing failed notification stream for account {}", accountId);
                remove(accountId, emitter);
            }
        }
    }

    @Scheduled(fixedRate = 25_000)
    void heartbeat() {
        emitters.forEach((accountId, accountEmitters) -> accountEmitters.forEach(emitter -> {
            try {
                emitter.send(SseEmitter.event().comment("hb"));
            } catch (Exception exception) {
                remove(accountId, emitter);
            }
        }));
    }

    private void remove(Integer accountId, SseEmitter emitter) {
        Set<SseEmitter> accountEmitters = emitters.get(accountId);
        if (accountEmitters != null) {
            accountEmitters.remove(emitter);
            if (accountEmitters.isEmpty()) {
                emitters.remove(accountId, accountEmitters);
            }
        }
    }
}
