package com.rbacauditor.snapshot.repository;

import com.rbacauditor.snapshot.domain.Snapshot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SnapshotRepository extends JpaRepository<Snapshot, UUID> {
    List<Snapshot> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId);
}
