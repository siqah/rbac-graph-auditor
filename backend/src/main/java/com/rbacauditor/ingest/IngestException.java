package com.rbacauditor.ingest;

import com.rbacauditor.common.ApiException;
import org.springframework.http.HttpStatus;

public class IngestException extends ApiException {

    public IngestException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }
}
