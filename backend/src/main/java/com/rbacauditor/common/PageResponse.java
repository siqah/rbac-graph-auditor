package com.rbacauditor.common;

import org.springframework.data.domain.Page;

import java.util.List;

/**
 * Shared pagination envelope for list endpoints. Page numbers are zero-based and every
 * list response carries enough metadata for clients to render paging controls without
 * issuing a separate count request.
 */
public record PageResponse<T>(
        List<T> items,
        int page,
        int size,
        long totalItems,
        int totalPages,
        boolean hasNext,
        boolean hasPrevious) {

    public static <T> PageResponse<T> from(Page<T> page) {
        return new PageResponse<>(
                List.copyOf(page.getContent()),
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages(),
                page.hasNext(),
                page.hasPrevious());
    }

    public static <T> PageResponse<T> of(List<T> items, int page, int size, long totalItems) {
        int totalPages = size <= 0 ? 0 : (int) Math.ceil((double) totalItems / size);
        return new PageResponse<>(
                List.copyOf(items),
                page,
                size,
                totalItems,
                totalPages,
                page + 1 < totalPages,
                page > 0);
    }
}
