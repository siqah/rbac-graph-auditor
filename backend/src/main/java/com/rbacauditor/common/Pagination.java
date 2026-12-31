package com.rbacauditor.common;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

/**
 * Validates and normalizes the {@code page}/{@code size} query parameters shared by all
 * list endpoints. Page numbers are zero-based; size is capped to protect the database and
 * response payload from unbounded queries.
 */
public final class Pagination {

    public static final int DEFAULT_PAGE = 0;
    public static final int DEFAULT_SIZE = 50;
    public static final int MAX_SIZE = 200;

    private Pagination() {
    }

    public static Pageable pageable(Integer page, Integer size) {
        int resolvedPage = page == null ? DEFAULT_PAGE : page;
        int resolvedSize = size == null ? DEFAULT_SIZE : size;
        if (resolvedPage < 0) {
            throw ApiException.badRequest("page must be 0 or greater.");
        }
        if (resolvedSize < 1 || resolvedSize > MAX_SIZE) {
            throw ApiException.badRequest("size must be between 1 and " + MAX_SIZE + ".");
        }
        return PageRequest.of(resolvedPage, resolvedSize);
    }
}
