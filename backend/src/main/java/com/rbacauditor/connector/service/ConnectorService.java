package com.rbacauditor.connector.service;

import com.rbacauditor.connector.domain.Connector;
import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.connector.domain.GraphPayload;
import com.rbacauditor.connector.provider.SnapshotConnector;
import com.rbacauditor.connector.repository.ConnectorRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.common.PageResponse;
import com.rbacauditor.common.Pagination;
import com.rbacauditor.config.EncryptionService;
import com.rbacauditor.connector.api.ConnectorDtos.ConnectorDto;
import com.rbacauditor.connector.api.ConnectorDtos.ConnectorSyncResponse;
import com.rbacauditor.connector.api.ConnectorDtos.CreateConnectorRequest;
import com.rbacauditor.drift.api.DriftDtos.DriftFinding;
import com.rbacauditor.drift.api.DriftDtos.DriftReport;
import com.rbacauditor.drift.api.DriftDtos.DriftSummary;
import com.rbacauditor.drift.service.DriftService;
import com.rbacauditor.graph.Severity;
import com.rbacauditor.ingest.ParsedPolicy;
import com.rbacauditor.ingest.PolicyGraphAssembler;
import com.rbacauditor.snapshot.api.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.service.SnapshotService;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tenant-scoped connector registration and sync orchestration. Provider calls run outside
 * database transactions so a slow remote API never holds a connection or row locks; the
 * resulting graph is persisted through the standard snapshot pipeline. Manual and scheduled
 * syncs share the same drift detection, CRITICAL finding logging, and audit trail.
 */
@Service
public class ConnectorService {

    private static final Logger log = LoggerFactory.getLogger(ConnectorService.class);
    private static final int MAX_NAME_LENGTH = 60;
    private static final int MAX_AUDITED_CRITICAL_FINDINGS = 25;
    private static final int SYNC_LOCK_STRIPES = 32;
    private static final TypeReference<Map<String, Object>> SETTINGS_TYPE = new TypeReference<>() {
    };

    private static final String TRIGGER_MANUAL = "manual";
    private static final String TRIGGER_SCHEDULED = "scheduled";

    private final ConnectorRepository connectorRepository;
    private final WorkspaceAccessService workspaceAccessService;
    private final EncryptionService encryptionService;
    private final ObjectMapper objectMapper;
    private final SnapshotService snapshotService;
    private final DriftService driftService;
    private final AuditLogService auditLogService;
    private final Map<ConnectorType, SnapshotConnector> connectors;
    private final Object[] syncLocks = createSyncLocks();

    public ConnectorService(ConnectorRepository connectorRepository,
                            WorkspaceAccessService workspaceAccessService,
                            EncryptionService encryptionService,
                            ObjectMapper objectMapper,
                            SnapshotService snapshotService,
                            DriftService driftService,
                            AuditLogService auditLogService,
                            List<SnapshotConnector> connectorPlugins) {
        this.connectorRepository = connectorRepository;
        this.workspaceAccessService = workspaceAccessService;
        this.encryptionService = encryptionService;
        this.objectMapper = objectMapper;
        this.snapshotService = snapshotService;
        this.driftService = driftService;
        this.auditLogService = auditLogService;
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
        workspaceAccessService.requireEditor(request.workspaceId(), userId);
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

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("name", saved.getName());
        metadata.put("type", saved.getType().name());
        auditLogService.record(
                saved.getWorkspaceId(),
                userId,
                AuditActions.CONNECTOR_CREATED,
                "connector",
                saved.getId(),
                "Registered " + saved.getType() + " connector '" + saved.getName() + "'.",
                metadata);
        return ConnectorDto.from(saved, plugin.publicSummary(config));
    }

    @Transactional(readOnly = true)
    public PageResponse<ConnectorDto> list(UUID workspaceId, UUID userId, Integer page, Integer size) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        Page<Connector> connectors = connectorRepository
                .findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, Pagination.pageable(page, size));
        return PageResponse.from(connectors.map(this::toDto));
    }

    /**
     * Fetches a fresh snapshot from the provider and persists it as a normal snapshot with
     * analysis findings. Not transactional on purpose: the remote call happens before the
     * write transaction inside {@link SnapshotService#createSnapshot}.
     */
    public ConnectorSyncResponse sync(UUID connectorId, UUID userId) {
        Connector connector = workspaceAccessService.requireConnectorForWrite(connectorId, userId);
        return synchronize(connector, userId, TRIGGER_MANUAL);
    }

    /**
     * Scheduler entry point. No user membership check is needed because the job runs inside
     * the trusted backend process; the connector's own workspace scopes every write and
     * audit entry.
     */
    public void syncScheduled(UUID connectorId) {
        if (connectorId == null) {
            return;
        }
        Connector connector = connectorRepository.findById(connectorId).orElse(null);
        if (connector == null) {
            return;
        }
        synchronize(connector, null, TRIGGER_SCHEDULED);
    }

    private ConnectorSyncResponse synchronize(Connector connector, UUID actorUserId, String trigger) {
        synchronized (syncLockFor(connector.getId())) {
            UUID previousSnapshotId = connector.getLastSnapshotId();
            ConnectorConfig config;
            SnapshotConnector plugin;
            GraphPayload payload;
            try {
                config = decryptConfig(connector);
                plugin = connectorFor(connector.getType());
                plugin.validate(config);
                payload = plugin.fetchSnapshot(config);
            } catch (RuntimeException ex) {
                recordSyncFailure(connector, actorUserId, trigger, ex);
                throw ex;
            }

            ParsedPolicy parsed = PolicyGraphAssembler.assemble(
                    payload.nodes(), payload.edges(), payload.warnings());

            Instant now = Instant.now();
            IngestResponse ingest;
            try {
                ingest = snapshotService.createSnapshot(
                        connector.getWorkspaceId(),
                        connector.getName(),
                        connector.getType().source(),
                        parsed,
                        now);
            } catch (RuntimeException ex) {
                recordSyncFailure(connector, actorUserId, trigger, ex);
                throw ex;
            }

            Connector updated = markSynced(connector, ingest.snapshot().id(), now);

            DriftSummary driftSummary = null;
            int newCriticalFindingCount = 0;
            int newFindingCount = 0;
            int resolvedFindingCount = 0;
            List<DriftFinding> newCriticalFindings = List.of();
            if (previousSnapshotId != null && !previousSnapshotId.equals(ingest.snapshot().id())) {
                try {
                    DriftReport report = driftService.compareSnapshots(
                            connector.getWorkspaceId(), previousSnapshotId, ingest.snapshot().id());
                    driftSummary = report.summary();
                    newFindingCount = report.summary().newFindingCount();
                    resolvedFindingCount = report.summary().resolvedFindingCount();
                    newCriticalFindings = report.newFindings().stream()
                            .filter(item -> item.finding().severity() == Severity.CRITICAL)
                            .toList();
                    newCriticalFindingCount = newCriticalFindings.size();
                    logCriticalFindings(connector, trigger, ingest.snapshot().id(), newCriticalFindings);
                } catch (RuntimeException ex) {
                    log.warn("Drift comparison failed after {} sync of connector '{}' ({}): {}",
                            trigger, connector.getName(), connector.getId(), ex.getMessage());
                }
            }

            recordSyncAudit(
                    connector,
                    actorUserId,
                    trigger,
                    ingest.snapshot().id(),
                    previousSnapshotId,
                    ingest,
                    newFindingCount,
                    resolvedFindingCount,
                    newCriticalFindingCount,
                    newCriticalFindings);

            return new ConnectorSyncResponse(
                    ConnectorDto.from(updated, plugin.publicSummary(config)),
                    ingest.snapshot(),
                    ingest.warnings(),
                    ingest.summary(),
                    driftSummary);
        }
    }

    @Transactional
    public void delete(UUID connectorId, UUID userId) {
        Connector connector = workspaceAccessService.requireConnectorForWrite(connectorId, userId);
        connectorRepository.delete(connector);
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("name", connector.getName());
        metadata.put("type", connector.getType().name());
        auditLogService.record(
                connector.getWorkspaceId(),
                userId,
                AuditActions.CONNECTOR_DELETED,
                "connector",
                connector.getId(),
                "Deleted connector '" + connector.getName() + "'; historical snapshots were kept.",
                metadata);
    }

    private void logCriticalFindings(Connector connector,
                                     String trigger,
                                     UUID snapshotId,
                                     List<DriftFinding> criticalFindings) {
        for (DriftFinding item : criticalFindings) {
            var finding = item.finding();
            log.warn("New CRITICAL finding after {} sync of connector '{}' in workspace {} "
                            + "(snapshot {}): {} [{} -> {}, {} hop(s), key {}]",
                    trigger,
                    connector.getName(),
                    connector.getWorkspaceId(),
                    snapshotId,
                    finding.title(),
                    finding.sourceExternalId(),
                    finding.targetExternalId() == null ? "—" : finding.targetExternalId(),
                    finding.path().edges().size(),
                    finding.key());
        }
    }

    private void recordSyncAudit(Connector connector,
                                 UUID actorUserId,
                                 String trigger,
                                 UUID snapshotId,
                                 UUID previousSnapshotId,
                                 IngestResponse ingest,
                                 int newFindingCount,
                                 int resolvedFindingCount,
                                 int newCriticalFindingCount,
                                 List<DriftFinding> newCriticalFindings) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("trigger", trigger);
        metadata.put("connectorName", connector.getName());
        metadata.put("snapshotId", snapshotId.toString());
        metadata.put("previousSnapshotId", previousSnapshotId == null ? null : previousSnapshotId.toString());
        metadata.put("warningCount", ingest.warnings().size());
        metadata.put("totalFindings", ingest.summary().totalFindings());
        metadata.put("newFindingCount", newFindingCount);
        metadata.put("resolvedFindingCount", resolvedFindingCount);
        metadata.put("newCriticalFindingCount", newCriticalFindingCount);
        String summary = (TRIGGER_SCHEDULED.equals(trigger) ? "Scheduled" : "Manual")
                + " sync of connector '" + connector.getName() + "' created snapshot '"
                + ingest.snapshot().label() + "'.";
        auditLogService.record(
                connector.getWorkspaceId(),
                actorUserId,
                AuditActions.CONNECTOR_SYNCED,
                "connector",
                connector.getId(),
                summary,
                metadata);

        if (newCriticalFindings.isEmpty()) {
            return;
        }
        List<Map<String, Object>> criticalDetails = new ArrayList<>();
        for (DriftFinding item : newCriticalFindings.subList(
                0, Math.min(newCriticalFindings.size(), MAX_AUDITED_CRITICAL_FINDINGS))) {
            var finding = item.finding();
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("key", finding.key());
            detail.put("findingType", finding.findingType().name());
            detail.put("title", finding.title());
            detail.put("sourceExternalId", finding.sourceExternalId());
            detail.put("targetExternalId", finding.targetExternalId());
            criticalDetails.add(detail);
        }
        Map<String, Object> criticalMetadata = new LinkedHashMap<>();
        criticalMetadata.put("trigger", trigger);
        criticalMetadata.put("connectorId", connector.getId().toString());
        criticalMetadata.put("connectorName", connector.getName());
        criticalMetadata.put("previousSnapshotId", previousSnapshotId == null ? null : previousSnapshotId.toString());
        criticalMetadata.put("count", newCriticalFindings.size());
        criticalMetadata.put("recordedFindings", criticalDetails.size());
        criticalMetadata.put("findings", criticalDetails);
        auditLogService.record(
                connector.getWorkspaceId(),
                actorUserId,
                AuditActions.DRIFT_CRITICAL_FINDINGS,
                "snapshot",
                snapshotId,
                "Detected " + newCriticalFindings.size() + " new CRITICAL finding"
                        + (newCriticalFindings.size() == 1 ? "" : "s")
                        + " after " + trigger + " sync of connector '" + connector.getName() + "'.",
                criticalMetadata);
    }

    private void recordSyncFailure(Connector connector, UUID actorUserId, String trigger, RuntimeException ex) {
        String message = ex.getMessage() == null || ex.getMessage().isBlank()
                ? ex.getClass().getSimpleName()
                : ex.getMessage();
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("trigger", trigger);
        metadata.put("connectorName", connector.getName());
        metadata.put("error", message);
        try {
            auditLogService.record(
                    connector.getWorkspaceId(),
                    actorUserId,
                    AuditActions.CONNECTOR_SYNC_FAILED,
                    "connector",
                    connector.getId(),
                    (TRIGGER_SCHEDULED.equals(trigger) ? "Scheduled" : "Manual")
                            + " sync failed for connector '" + connector.getName() + "': " + message,
                    metadata);
        } catch (RuntimeException auditFailure) {
            log.error("Could not record connector sync failure in audit log for {}",
                    connector.getId(), auditFailure);
        }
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

    private Object syncLockFor(UUID connectorId) {
        return syncLocks[Math.floorMod(connectorId.hashCode(), syncLocks.length)];
    }

    private static Object[] createSyncLocks() {
        Object[] locks = new Object[SYNC_LOCK_STRIPES];
        for (int i = 0; i < locks.length; i++) {
            locks[i] = new Object();
        }
        return locks;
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
