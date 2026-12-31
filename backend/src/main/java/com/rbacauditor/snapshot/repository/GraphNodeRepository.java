package com.rbacauditor.snapshot.repository;

import com.rbacauditor.snapshot.domain.GraphNode;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface GraphNodeRepository extends JpaRepository<GraphNode, UUID> {
    List<GraphNode> findBySnapshotId(UUID snapshotId);
}
