package com.rbacauditor.connector.service;

import com.rbacauditor.connector.domain.Connector;
import com.rbacauditor.connector.repository.ConnectorRepository;
import com.rbacauditor.common.MdcContext;
import com.rbacauditor.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Periodically pulls a fresh snapshot for every registered connector. Each connector runs
 * through the same sync pipeline as a manual pull, including drift detection, CRITICAL
 * finding logging, and audit entries. Failures are isolated per connector so one bad
 * provider credential never blocks the others.
 */
@Component
public class ConnectorSyncScheduler {

    private static final Logger log = LoggerFactory.getLogger(ConnectorSyncScheduler.class);

    private final ConnectorRepository connectorRepository;
    private final ConnectorService connectorService;
    private final AppProperties properties;

    public ConnectorSyncScheduler(ConnectorRepository connectorRepository,
                                  ConnectorService connectorService,
                                  AppProperties properties) {
        this.connectorRepository = connectorRepository;
        this.connectorService = connectorService;
        this.properties = properties;
    }

    @Scheduled(
            fixedDelayString = "${app.scheduler.connector-sync-interval:15m}",
            initialDelayString = "${app.scheduler.connector-sync-initial-delay:1m}")
    public void syncAllConnectors() {
        if (properties.scheduler() == null || !properties.scheduler().enabled()) {
            return;
        }
        List<Connector> connectors = connectorRepository.findAllByOrderByCreatedAtAsc();
        if (connectors.isEmpty()) {
            return;
        }
        int succeeded = 0;
        int failed = 0;
        for (Connector connector : connectors) {
            MdcContext.setWorkspaceId(connector.getWorkspaceId());
            try {
                connectorService.syncScheduled(connector.getId());
                succeeded++;
            } catch (RuntimeException ex) {
                failed++;
                log.warn("Scheduled connector sync failed for connector '{}' ({}): {}",
                        connector.getName(), connector.getId(), ex.getMessage());
            } finally {
                MdcContext.clearWorkspaceId();
            }
        }
        log.info("Scheduled connector sync finished: {} succeeded, {} failed, {} total",
                succeeded, failed, connectors.size());
    }
}
