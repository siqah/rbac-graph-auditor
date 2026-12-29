package com.rbacauditor.config;

import com.rbacauditor.common.MdcContext;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class RequestIdFilterTest {

    private final RequestIdFilter filter = new RequestIdFilter();

    @AfterEach
    void clearMdc() {
        MDC.clear();
    }

    @Test
    void preservesValidIncomingRequestIdAndClearsMdcAfterTheRequest() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/workspaces");
        request.addHeader(RequestIdFilter.REQUEST_ID_HEADER, "ci-trace_01.abc:2");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicReference<String> requestIdInsideChain = new AtomicReference<>();
        AtomicReference<String> workspaceInsideChain = new AtomicReference<>();

        FilterChain chain = (req, res) -> {
            requestIdInsideChain.set(MDC.get(MdcContext.REQUEST_ID));
            workspaceInsideChain.set(MDC.get(MdcContext.WORKSPACE_ID));
            MdcContext.setWorkspaceId(UUID.fromString("11111111-2222-3333-4444-555555555555"));
        };

        filter.doFilter(request, response, chain);

        assertThat(requestIdInsideChain.get()).isEqualTo("ci-trace_01.abc:2");
        assertThat(workspaceInsideChain.get()).isNull();
        assertThat(response.getHeader(RequestIdFilter.REQUEST_ID_HEADER)).isEqualTo("ci-trace_01.abc:2");
        assertThat(MDC.get(MdcContext.REQUEST_ID)).isNull();
        assertThat(MDC.get(MdcContext.WORKSPACE_ID)).isNull();
    }

    @Test
    void generatesUuidWhenIncomingRequestIdIsMissingOrUnsafe() throws Exception {
        MockHttpServletRequest missing = new MockHttpServletRequest("GET", "/api/workspaces");
        MockHttpServletResponse missingResponse = new MockHttpServletResponse();
        filter.doFilter(missing, missingResponse, (req, res) -> {
        });
        String generated = missingResponse.getHeader(RequestIdFilter.REQUEST_ID_HEADER);
        assertThat(generated).isNotBlank();
        assertThat(UUID.fromString(generated)).isNotNull();

        String tooLong = "a".repeat(129);
        for (String unsafe : new String[]{"", "   ", "has spaces", "line\nbreak", tooLong}) {
            MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/workspaces");
            request.addHeader(RequestIdFilter.REQUEST_ID_HEADER, unsafe);
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, (req, res) -> {
            });
            String resolved = response.getHeader(RequestIdFilter.REQUEST_ID_HEADER);
            assertThat(resolved).isNotBlank().isNotEqualTo(unsafe);
            assertThat(UUID.fromString(resolved)).isNotNull();
        }
    }

    @Test
    void clearsMdcEvenWhenTheChainThrows() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/workspaces");
        request.addHeader(RequestIdFilter.REQUEST_ID_HEADER, "failing-request");
        MockHttpServletResponse response = new MockHttpServletResponse();

        try {
            filter.doFilter(request, response, (req, res) -> {
                MdcContext.setWorkspaceId(UUID.randomUUID());
                throw new IllegalStateException("boom");
            });
        } catch (Exception ignored) {
            // Expected; the filter must still clean up.
        }

        assertThat(MDC.get(MdcContext.REQUEST_ID)).isNull();
        assertThat(MDC.get(MdcContext.WORKSPACE_ID)).isNull();
    }
}
