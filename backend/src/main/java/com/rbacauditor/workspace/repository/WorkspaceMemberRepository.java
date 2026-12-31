package com.rbacauditor.workspace.repository;

import com.rbacauditor.workspace.domain.MemberRole;
import com.rbacauditor.workspace.domain.WorkspaceMember;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkspaceMemberRepository extends JpaRepository<WorkspaceMember, UUID> {
    Optional<WorkspaceMember> findByWorkspaceIdAndUserId(UUID workspaceId, UUID userId);

    boolean existsByWorkspaceIdAndUserId(UUID workspaceId, UUID userId);

    List<WorkspaceMember> findByUserIdOrderByCreatedAtAsc(UUID userId);

    Page<WorkspaceMember> findByWorkspaceIdOrderByCreatedAtAsc(UUID workspaceId, Pageable pageable);

    long countByWorkspaceIdAndRole(UUID workspaceId, MemberRole role);
}
