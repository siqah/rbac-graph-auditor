package com.rbacauditor.workspace;

import com.rbacauditor.common.ApiException;
import com.rbacauditor.connector.Connector;
import com.rbacauditor.connector.ConnectorRepository;
import com.rbacauditor.snapshot.Snapshot;
import com.rbacauditor.snapshot.SnapshotRepository;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Central authorization boundary for workspace tenant isolation. Every snapshot, finding,
 * drift, or simulation request resolves through this service before accessing data.
 * Unknown workspaces and workspaces owned by another tenant both return 404 to avoid
 * leaking existence.
 */
@Service
public class WorkspaceAccessService {

    private final WorkspaceMemberRepository memberRepository;
    private final SnapshotRepository snapshotRepository;
    private final ConnectorRepository connectorRepository;

    public WorkspaceAccessService(WorkspaceMemberRepository memberRepository,
                                  SnapshotRepository snapshotRepository,
                                  ConnectorRepository connectorRepository) {
        this.memberRepository = memberRepository;
        this.snapshotRepository = snapshotRepository;
        this.connectorRepository = connectorRepository;
    }

    public WorkspaceMember requireWorkspace(UUID workspaceId, UUID userId) {
        if (workspaceId == null || userId == null) {
            throw ApiException.notFound("Workspace not found");
        }
        return memberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
    }

    public Snapshot requireSnapshot(UUID snapshotId, UUID userId) {
        if (snapshotId == null || userId == null) {
            throw ApiException.notFound("Snapshot not found");
        }
        Snapshot snapshot = snapshotRepository.findById(snapshotId)
                .orElseThrow(() -> ApiException.notFound("Snapshot not found"));
        if (!memberRepository.existsByWorkspaceIdAndUserId(snapshot.getWorkspaceId(), userId)) {
            throw ApiException.notFound("Snapshot not found");
        }
        return snapshot;
    }

    public Connector requireConnector(UUID connectorId, UUID userId) {
        if (connectorId == null || userId == null) {
            throw ApiException.notFound("Connector not found");
        }
        Connector connector = connectorRepository.findById(connectorId)
                .orElseThrow(() -> ApiException.notFound("Connector not found"));
        if (!memberRepository.existsByWorkspaceIdAndUserId(connector.getWorkspaceId(), userId)) {
            throw ApiException.notFound("Connector not found");
        }
        return connector;
    }
}
