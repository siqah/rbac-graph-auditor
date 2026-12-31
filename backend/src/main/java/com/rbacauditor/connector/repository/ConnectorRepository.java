package com.rbacauditor.connector.repository;

import com.rbacauditor.connector.domain.Connector;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ConnectorRepository extends JpaRepository<Connector, UUID> {
    List<Connector> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId);

    List<Connector> findAllByOrderByCreatedAtAsc();

    boolean existsByWorkspaceIdAndNameIgnoreCase(UUID workspaceId, String name);
}
