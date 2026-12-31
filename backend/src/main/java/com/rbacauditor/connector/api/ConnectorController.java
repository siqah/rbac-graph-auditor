package com.rbacauditor.connector.api;

import com.rbacauditor.common.PageResponse;
import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.connector.api.ConnectorDtos.ConnectorDto;
import com.rbacauditor.connector.api.ConnectorDtos.ConnectorSyncResponse;
import com.rbacauditor.connector.api.ConnectorDtos.CreateConnectorRequest;
import com.rbacauditor.connector.service.ConnectorService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/connectors")
public class ConnectorController {

    private final ConnectorService connectorService;

    public ConnectorController(ConnectorService connectorService) {
        this.connectorService = connectorService;
    }

    @GetMapping
    public PageResponse<ConnectorDto> list(@RequestParam UUID workspaceId,
                                           @RequestParam(value = "page", required = false) Integer page,
                                           @RequestParam(value = "size", required = false) Integer size,
                                           @AuthenticationPrincipal AuthPrincipal principal) {
        return connectorService.list(workspaceId, principal.userId(), page, size);
    }

    @PostMapping
    public ResponseEntity<ConnectorDto> create(@Valid @RequestBody CreateConnectorRequest request,
                                               @AuthenticationPrincipal AuthPrincipal principal) {
        ConnectorDto created = connectorService.create(principal.userId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/{connectorId}/sync")
    public ConnectorSyncResponse sync(@PathVariable UUID connectorId,
                                      @AuthenticationPrincipal AuthPrincipal principal) {
        return connectorService.sync(connectorId, principal.userId());
    }

    @DeleteMapping("/{connectorId}")
    public ResponseEntity<Void> delete(@PathVariable UUID connectorId,
                                       @AuthenticationPrincipal AuthPrincipal principal) {
        connectorService.delete(connectorId, principal.userId());
        return ResponseEntity.noContent().build();
    }
}
