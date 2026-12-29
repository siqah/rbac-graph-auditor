package com.rbacauditor.connector;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.EncryptionService;
import com.rbacauditor.ingest.ParsedPolicy;
import com.rbacauditor.ingest.PolicyGraphAssembler;
import com.rbacauditor.snapshot.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.SnapshotService;
import com.rbacauditor.connector.ConnectorDtos.ConnectorDto;
import com.rbacauditor.connector.ConnectorDtos.ConnectorSyncResponse;
import com.rbacauditor.connector.ConnectorDtos.CreateConnectorRequest;
import com.rbacauditor.workspace.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tenant-scoped connector registration and sync orchestration. Provider calls run outside
 * database transactions so a slow remote API never holds a connection or row locks; the
 * resulting graph is persisted through the standard snapshot pipeline.
 */
@Service
public class ConnectorService {

    private static final int MAX_NAME_LENGTH = 60;
    private static final TypeReference<Map<String, Object>> SETTINGS_TYPE = new TypeReference<>() {
    };

    private final ConnectorRepository connectorRepository;
    private final WorkspaceAccessService workspaceAccessService;
    private final EncryptionService encryptionService;
    private final ObjectMapper objectMapper;
    private final SnapshotService snapshotService;
    private final Map<ConnectorType, SnapshotConnector> connectors;

    public ConnectorService(ConnectorRepository connectorRepository,
                            WorkspaceAccessService workspaceAccessService,
                            EncryptionService encryptionService,
                            ObjectMapper objectMapper,
                            SnapshotService snapshotService,
                            List<SnapshotConnector> connectorPlugins) {
        this.connectorRepository = connectorRepository;
        this.workspaceAccessService = workspaceAccessService;
        this.encryptionService = encryptionService;
        this.objectMapper = objectMapper;
        this.snapshotService = snapshotService;
        EnumMap<ConnectorType, SnapshotConnector> byType = new EnumMap<>(ConnectorType.class);
        for (SnapshotConnector plugin : connectorPlugins) {
            byType.put(plugin.type(), plugin);
        }
        this.connectors = Map.copyOf(byType);
    }

    @Transactional
    public ConnectorDto create(UUID userId, CreateConnectorRequest request) {
        if (request == null) {
            throw ApiException.badRequest("Connector request body is required.");
        }
        workspaceAccessService.requireWorkspace(request.workspaceId(), userId);
        String name = normalizeName(request.name());
        ConnectorType type = ConnectorType.parse(request.type());
        if (request.config() == null) {
            throw ApiException.badRequest("Connector configuration is required.");
        }
        ConnectorConfig config = ConnectorConfig.of(type, request.config());
        SnapshotConnector plugin = connectorFor(type);
        plugin.validate(config);
        if (connectorRepository.existsByWorkspaceIdAndNameIgnoreCase(request.workspaceId(), name)) {
            throw ApiException.conflict("A connector named '" + name + "' already exists in this workspace.");
        }
        String encrypted = encryptionService.encrypt(serialize(config));
        Connector connector = new Connector(
                request.workspaceId(), name, type, encrypted, Instant.now());
        Connector saved = connectorRepository.saveAndFlush(connector);
        return ConnectorDto.from(saved, plugin.publicSummary(config));
    }

    @Transactional(readOnly = true)
    public List<ConnectorDto> list(UUID workspaceId, UUID userId) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        return connectorRepository.findByWorkspaceIdOrderByCreatedAtDesc(workspaceId).stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * Fetches a fresh snapshot from the provider and persists it as a normal snapshot with
     * analysis findings. Not transactional on purpose: the remote call happens before the
     * write transaction inside {@link SnapshotService#createSnapshot}.
     */
    public ConnectorSyncResponse sync(UUID connectorId, UUID userId) {
        Connector connector = workspaceAccessService.requireConnector(connectorId, userId);
        ConnectorConfig config = decryptConfig(connector);
        SnapshotConnector plugin = connectorFor(connector.getType());
        plugin.validate(config);
        GraphPayload payload = plugin.fetchSnapshot(config);
        ParsedPolicy parsed = PolicyGraphAssembler.assemble(
                payload.nodes(), payload.edges(), payload.warnings());

        Instant now = Instant.now();
        IngestResponse ingest = snapshotService.createSnapshot(
                connector.getWorkspaceId(),
                connector.getName(),
                connector.getType().source(),
                parsed,
                now);
        Connector updated = markSynced(connector, ingest.snapshot().id(), now);
        return new ConnectorSyncResponse(
                ConnectorDto.from(updated, plugin.publicSummary(config)),
                ingest.snapshot(),
                ingest.warnings(),
                ingest.summary());
    }

    @Transactional
    public void delete(UUID connectorId, UUID userId) {
        Connector connector = workspaceAccessService.requireConnector(connectorId, userId);
        connectorRepository.delete(connector);
    }

    private Connector markSynced(Connector connector, UUID snapshotId, Instant syncedAt) {
        Connector target = connectorRepository.findById(connector.getId()).orElse(connector);
        target.markSynced(snapshotId, syncedAt);
        return connectorRepository.saveAndFlush(target);
    }

    private ConnectorDto toDto(Connector connector) {
        SnapshotConnector plugin = connectorFor(connector.getType());
        Map<String, Object> summary;
        try {
            summary = plugin.publicSummary(decryptConfig(connector));
        } catch (RuntimeException ex) {
            // A key rotation or corrupted row must not prevent listing other connectors.
            summary = Map.of();
        }
        return ConnectorDto.from(connector, summary);
    }

    private SnapshotConnector connectorFor(ConnectorType type) {
        SnapshotConnector plugin = connectors.get(type);
        if (plugin == null) {
            throw new IllegalStateException("No connector plugin registered for type " + type + ".");
        }
        return plugin;
    }

    private String normalizeName(String raw) {
        if (raw == null || raw.isBlank()) {
            throw ApiException.badRequest("Connector name is required.");
        }
        String name = raw.trim();
        if (name.length() > MAX_NAME_LENGTH) {
            throw ApiException.badRequest(
                    "Connector name must be at most " + MAX_NAME_LENGTH + " characters.");
        }
        if (name.chars().anyMatch(Character::isISOControl)) {
            throw ApiException.badRequest("Connector name must not contain control characters.");
        }
        return name;
    }

    private String serialize(ConnectorConfig config) {
        try {
            return objectMapper.writeValueAsString(config.settings());
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Could not serialize connector configuration.", ex);
        }
    }

    private ConnectorConfig decryptConfig(Connector connector) {
        String json = encryptionService.decrypt(connector.getConfigCiphertext());
        Map<String, Object> settings;
        try {
            settings = objectMapper.readValue(json, SETTINGS_TYPE);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Stored connector configuration is not valid JSON.", ex);
        }
        return ConnectorConfig.of(connector.getType(), settings);
    }
}
