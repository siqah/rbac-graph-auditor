package com.rbacauditor.common;

import org.slf4j.MDC;

import java.util.UUID;

/**
 * Small wrapper around SLF4J MDC keys included in structured JSON logs. Request IDs are
 * managed by the servlet filter; workspace IDs are set once a request or scheduled job has
 * been authorized against a workspace and cleared by the owning scope.
 */
public final class MdcContext {

    public static final String REQUEST_ID = "requestId";
    public static final String WORKSPACE_ID = "workspaceId";

    private MdcContext() {
    }

    public static void setRequestId(String requestId) {
        if (requestId == null || requestId.isBlank()) {
            MDC.remove(REQUEST_ID);
        } else {
            MDC.put(REQUEST_ID, requestId);
        }
    }

    public static void setWorkspaceId(UUID workspaceId) {
        if (workspaceId == null) {
            MDC.remove(WORKSPACE_ID);
        } else {
            MDC.put(WORKSPACE_ID, workspaceId.toString());
        }
    }

    public static void clearWorkspaceId() {
        MDC.remove(WORKSPACE_ID);
    }

    public static void clear() {
        MDC.remove(REQUEST_ID);
        MDC.remove(WORKSPACE_ID);
    }
}
