package com.example.pbl6.service.assistant;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

/**
 * Lightweight bounded in-memory sliding-window rate limiter protecting assistant endpoints
 * and upstream Gemini API quota from burst traffic or spam.
 */
@Component
public class AssistantRateLimiter {
    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_TRACKED_KEYS = 4_096;

    private final int maxRequestsPerMinute;
    private final Clock clock;
    private final Map<String, Deque<Long>> buckets = new HashMap<>();

    @Autowired
    public AssistantRateLimiter(@Value("${assistant.rate-limit-per-minute:12}") int maxRequestsPerMinute) {
        this(maxRequestsPerMinute, Clock.systemUTC());
    }

    public AssistantRateLimiter(int maxRequestsPerMinute, Clock clock) {
        this.maxRequestsPerMinute = Math.max(0, maxRequestsPerMinute);
        this.clock = clock;
    }

    public synchronized void checkAllowed(String key) {
        if (maxRequestsPerMinute <= 0) {
            return;
        }
        String normalized = (key == null || key.isBlank()) ? "unknown" : key.trim();
        long now = clock.millis();
        long cutoff = now - WINDOW_MS;

        if (buckets.size() >= MAX_TRACKED_KEYS && !buckets.containsKey(normalized)) {
            pruneExpired(cutoff);
            if (buckets.size() >= MAX_TRACKED_KEYS) {
                throw new AssistantFault(429, "RATE_LIMITED");
            }
        }

        Deque<Long> timestamps = buckets.computeIfAbsent(normalized, k -> new ArrayDeque<>());
        while (!timestamps.isEmpty() && timestamps.peekFirst() <= cutoff) {
            timestamps.pollFirst();
        }
        if (timestamps.size() >= maxRequestsPerMinute) {
            throw new AssistantFault(429, "RATE_LIMITED");
        }
        timestamps.addLast(now);
    }

    private void pruneExpired(long cutoff) {
        buckets.entrySet().removeIf(entry -> {
            Deque<Long> q = entry.getValue();
            while (!q.isEmpty() && q.peekFirst() <= cutoff) {
                q.pollFirst();
            }
            return q.isEmpty();
        });
    }
}
