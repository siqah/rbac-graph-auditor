package com.rbacauditor.finding.repository;

import com.rbacauditor.finding.domain.Finding;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface FindingRepository extends JpaRepository<Finding, UUID> {
    List<Finding> findBySnapshotId(UUID snapshotId);
}
