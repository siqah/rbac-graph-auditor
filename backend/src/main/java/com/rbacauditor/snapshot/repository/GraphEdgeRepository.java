package com.rbacauditor.snapshot.repository;

import com.rbacauditor.snapshot.domain.GraphEdge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface GraphEdgeRepository extends JpaRepository<GraphEdge, Long> {
    List<GraphEdge> findBySnapshotId(UUID snapshotId);
}
