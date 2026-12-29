package com.rbacauditor.config;

import com.rbacauditor.common.MdcContext;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Assigns every HTTP request a correlation ID, stores it in the MDC for structured JSON logs,
 * and echoes it in the {@code X-Request-Id} response header. Incoming values are accepted only
 * when they are short and log-safe; otherwise a fresh UUID is generated. A completion log line
 * is emitted while the MDC still holds requestId and any workspaceId resolved during
 * authorization, and the MDC is always cleared in {@code finally} so context never leaks
 * between requests handled by the same thread.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter extends OncePerRequestFilter {

    public static final String REQUEST_ID_HEADER = "X-Request-Id";

    private static final Logger log = LoggerFactory.getLogger(RequestIdFilter.class);
    private static final Pattern VALID_REQUEST_ID = Pattern.compile("[A-Za-z0-9._:-]{1,128}");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String requestId = resolveRequestId(request.getHeader(REQUEST_ID_HEADER));
        MdcContext.setRequestId(requestId);
        response.setHeader(REQUEST_ID_HEADER, requestId);
        long startedAt = System.nanoTime();
        try {
            filterChain.doFilter(request, response);
        } finally {
            String path = request.getRequestURI();
            if (!path.startsWith("/actuator")) {
                long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
                log.info("HTTP {} {} -> {} ({} ms)", request.getMethod(), path, response.getStatus(), durationMs);
            }
            MdcContext.clear();
        }
    }

    static String resolveRequestId(String incoming) {
        if (incoming != null) {
            String candidate = incoming.trim();
            if (VALID_REQUEST_ID.matcher(candidate).matches()) {
                return candidate;
            }
        }
        return UUID.randomUUID().toString();
    }
}
