package com.rbacauditor.workspace;

import com.rbacauditor.common.ApiException;
import com.rbacauditor.common.MdcContext;
import com.rbacauditor.connector.Connector;
import com.rbacauditor.connector.ConnectorRepository;
import com.rbacauditor.snapshot.Snapshot;
import com.rbacauditor.snapshot.SnapshotRepository;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Central authorization boundary for workspace tenant isolation and role checks. Every
 * snapshot, finding, drift, connector, audit, evidence, or simulation request resolves
 * through this service before accessing data. Unknown workspaces and workspaces owned by
 * another tenant both return 404 to avoid leaking existence; a member who lacks the
 * required role receives 403.
 */
@Service
public class WorkspaceAccessService {

    private static final String EDITOR_REQUIRED = "You need editor or owner access to perform this action.";
    private static final String OWNER_REQUIRED = "Only workspace owners can manage members.";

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
        WorkspaceMember member = memberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
        MdcContext.setWorkspaceId(workspaceId);
        return member;
    }

    public WorkspaceMember requireEditor(UUID workspaceId, UUID userId) {
        WorkspaceMember member = requireWorkspace(workspaceId, userId);
        if (member.getRole() == null || !member.getRole().canWrite()) {
            throw ApiException.forbidden(EDITOR_REQUIRED);
        }
        return member;
    }

    public WorkspaceMember requireOwner(UUID workspaceId, UUID userId) {
        WorkspaceMember member = requireWorkspace(workspaceId, userId);
        if (member.getRole() == null || !member.getRole().canManageMembers()) {
            throw ApiException.forbidden(OWNER_REQUIRED);
        }
        return member;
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
        MdcContext.setWorkspaceId(snapshot.getWorkspaceId());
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
        MdcContext.setWorkspaceId(connector.getWorkspaceId());
        return connector;
    }

    public Connector requireConnectorForWrite(UUID connectorId, UUID userId) {
        if (connectorId == null || userId == null) {
            throw ApiException.notFound("Connector not found");
        }
        Connector connector = connectorRepository.findById(connectorId)
                .orElseThrow(() -> ApiException.notFound("Connector not found"));
        WorkspaceMember member = memberRepository
                .findByWorkspaceIdAndUserId(connector.getWorkspaceId(), userId)
                .orElseThrow(() -> ApiException.notFound("Connector not found"));
        if (member.getRole() == null || !member.getRole().canWrite()) {
            throw ApiException.forbidden(EDITOR_REQUIRED);
        }
        MdcContext.setWorkspaceId(connector.getWorkspaceId());
        return connector;
    }
}
