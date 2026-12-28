package com.rbacauditor.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.ApiError;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

/**
 * Lightweight in-memory sliding-window rate limiter for credential and demo endpoints.
 * Runs before the Spring Security chain so abusive requests are rejected cheaply, and
 * returns 429 with a Retry-After header. Intended for a single instance; use a shared
 * store (for example Redis) when horizontally scaling.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Pattern WORKSPACE_DEMO = Pattern.compile("^/api/workspaces/[^/]+/snapshots/demo$");
    private static final int CLEANUP_INTERVAL = 512;
    private static final int MAX_WINDOWS = 100_000;

    private final ObjectMapper objectMapper;
    private final AppProperties properties;
    private final ConcurrentHashMap<String, SlidingWindow> windows = new ConcurrentHashMap<>();
    private final AtomicLong requestCounter = new AtomicLong();

    public RateLimitFilter(ObjectMapper objectMapper, AppProperties properties) {
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        AppProperties.RateLimit config = properties.rateLimit();
        return config == null || !config.enabled() || bucketFor(request) == null;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        AppProperties.RateLimit config = properties.rateLimit();
        String bucket = bucketFor(request);
        AppProperties.RateLimit.Limit limitConfig = bucket == null || config == null ? null : limitFor(config, bucket);
        if (bucket == null || limitConfig == null || limitConfig.window() == null
                || limitConfig.window().isZero() || limitConfig.window().isNegative()
                || limitConfig.limit() <= 0) {
            filterChain.doFilter(request, response);
            return;
        }

        long now = System.currentTimeMillis();
        long windowMs = limitConfig.window().toMillis();
        maybeCleanup(now, config);
        String key = bucket + ":" + clientIp(request, config);
        SlidingWindow window = windows.computeIfAbsent(key, ignored -> new SlidingWindow());
        SlidingWindow.Decision decision = window.tryAcquire(now, windowMs, limitConfig.limit());
        if (!decision.allowed()) {
            writeTooManyRequests(request, response, decision.retryAfterSeconds());
            return;
        }
        filterChain.doFilter(request, response);
    }

    private String bucketFor(HttpServletRequest request) {
        if (!"POST".equalsIgnoreCase(request.getMethod())) {
            return null;
        }
        String path = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && path.startsWith(contextPath)) {
            path = path.substring(contextPath.length());
        }
        if ("/api/auth/login".equals(path)) {
            return "login";
        }
        if ("/api/auth/register".equals(path)) {
            return "register";
        }
        if ("/api/auth/demo".equals(path) || path.startsWith("/api/demo/") || WORKSPACE_DEMO.matcher(path).matches()) {
            return "demo";
        }
        return null;
    }

    private AppProperties.RateLimit.Limit limitFor(AppProperties.RateLimit config, String bucket) {
        return switch (bucket) {
            case "login" -> config.login();
            case "register" -> config.register();
            case "demo" -> config.demo();
            default -> null;
        };
    }

    private String clientIp(HttpServletRequest request, AppProperties.RateLimit config) {
        if (config.trustForwardedHeaders()) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                int comma = forwarded.indexOf(',');
                String first = comma >= 0 ? forwarded.substring(0, comma) : forwarded;
                String candidate = first.trim();
                if (!candidate.isEmpty() && candidate.length() <= 64) {
                    return candidate;
                }
            }
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank() && realIp.length() <= 64) {
                return realIp.trim();
            }
        }
        String remote = request.getRemoteAddr();
        return remote == null || remote.isBlank() ? "unknown" : remote;
    }

    private void maybeCleanup(long now, AppProperties.RateLimit config) {
        long maxWindowMs = maxWindowMs(config);
        boolean sizePressure = windows.size() > MAX_WINDOWS;
        if (requestCounter.incrementAndGet() % CLEANUP_INTERVAL != 0 && !sizePressure) {
            return;
        }
        windows.entrySet().removeIf(entry -> entry.getValue().isStale(now, maxWindowMs));
    }

    private long maxWindowMs(AppProperties.RateLimit config) {
        long max = 0;
        for (AppProperties.RateLimit.Limit limit : List.of(
                safeLimit(config.login()), safeLimit(config.register()), safeLimit(config.demo()))) {
            if (limit.window() != null) {
                max = Math.max(max, limit.window().toMillis());
            }
        }
        return max;
    }

    private AppProperties.RateLimit.Limit safeLimit(AppProperties.RateLimit.Limit limit) {
        return limit == null ? new AppProperties.RateLimit.Limit(0, null) : limit;
    }

    private void writeTooManyRequests(HttpServletRequest request, HttpServletResponse response,
                                      long retryAfterSeconds)
            throws IOException {
        response.setStatus(429);
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds));
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        applyCorsHeaders(request, response);
        ApiError body = new ApiError(
                Instant.now(),
                429,
                "Too Many Requests",
                "Too many requests. Please try again later.",
                request.getRequestURI());
        objectMapper.writeValue(response.getOutputStream(), body);
    }

    private void applyCorsHeaders(HttpServletRequest request, HttpServletResponse response) {
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin == null || origin.isBlank() || properties.cors() == null
                || properties.cors().allowedOrigins() == null) {
            return;
        }
        List<String> allowed = properties.cors().allowedOrigins();
        boolean match = allowed.stream().anyMatch(candidate -> candidate.equalsIgnoreCase(origin));
        if (match) {
            response.setHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin);
            response.setHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true");
            response.addHeader(HttpHeaders.VARY, HttpHeaders.ORIGIN);
        }
    }

    private static final class SlidingWindow {
        private final Deque<Long> timestamps = new ArrayDeque<>();
        private long lastSeen;

        synchronized Decision tryAcquire(long now, long windowMs, int limit) {
            lastSeen = now;
            long cutoff = now - windowMs;
            while (!timestamps.isEmpty() && timestamps.peekFirst() <= cutoff) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= limit) {
                long oldest = timestamps.peekFirst() == null ? now : timestamps.peekFirst();
                long remainingMs = Math.max(1L, oldest + windowMs - now);
                long retryAfterSeconds = Math.max(1L, (remainingMs + 999L) / 1000L);
                return new Decision(false, retryAfterSeconds);
            }
            timestamps.addLast(now);
            return new Decision(true, 0);
        }

        synchronized boolean isStale(long now, long maxWindowMs) {
            if (now - lastSeen > maxWindowMs + 60_000L) {
                return true;
            }
            long cutoff = now - maxWindowMs;
            while (!timestamps.isEmpty() && timestamps.peekFirst() <= cutoff) {
                timestamps.pollFirst();
            }
            return timestamps.isEmpty() && now - lastSeen > maxWindowMs;
        }

        record Decision(boolean allowed, long retryAfterSeconds) {
        }
    }
}
