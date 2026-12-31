package com.rbacauditor.workspace.service;

import com.rbacauditor.workspace.domain.MemberRole;
import com.rbacauditor.workspace.domain.Workspace;
import com.rbacauditor.workspace.domain.WorkspaceMember;
import com.rbacauditor.workspace.repository.WorkspaceMemberRepository;
import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.auth.repository.AppUserRepository;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.common.PageResponse;
import com.rbacauditor.common.Pagination;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.AddMemberRequest;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.MemberDto;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.UpdateMemberRoleRequest;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Workspace membership management. All members can list the team; only OWNER members can
 * add, change the role of, or remove members. The last remaining OWNER can never be
 * demoted or removed.
 */
@Service
public class WorkspaceMemberService {

    private final WorkspaceMemberRepository memberRepository;
    private final AppUserRepository userRepository;
    private final WorkspaceAccessService workspaceAccessService;
    private final AuditLogService auditLogService;

    public WorkspaceMemberService(WorkspaceMemberRepository memberRepository,
                                  AppUserRepository userRepository,
                                  WorkspaceAccessService workspaceAccessService,
                                  AuditLogService auditLogService) {
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.workspaceAccessService = workspaceAccessService;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public PageResponse<MemberDto> list(UUID workspaceId, UUID actorUserId, Integer page, Integer size) {
        workspaceAccessService.requireWorkspace(workspaceId, actorUserId);
        Page<WorkspaceMember> members = memberRepository
                .findByWorkspaceIdOrderByCreatedAtAsc(workspaceId, Pagination.pageable(page, size));
        if (members.isEmpty()) {
            return PageResponse.of(List.of(), members.getNumber(), members.getSize(), members.getTotalElements());
        }
        Map<UUID, AppUser> usersById = new HashMap<>();
        for (AppUser user : userRepository.findAllById(
                members.getContent().stream().map(WorkspaceMember::getUserId).toList())) {
            usersById.put(user.getId(), user);
        }
        List<MemberDto> result = new ArrayList<>(members.getNumberOfElements());
        for (WorkspaceMember member : members.getContent()) {
            AppUser user = usersById.get(member.getUserId());
            if (user != null) {
                result.add(MemberDto.from(member, user));
            }
        }
        return PageResponse.of(result, members.getNumber(), members.getSize(), members.getTotalElements());
    }

    @Transactional
    public MemberDto add(UUID workspaceId, UUID actorUserId, AddMemberRequest request) {
        workspaceAccessService.requireOwner(workspaceId, actorUserId);
        if (request == null) {
            throw ApiException.badRequest("Member request body is required.");
        }
        if (request.email() == null || request.email().isBlank()) {
            throw ApiException.badRequest("Email is required.");
        }
        if (request.role() == null) {
            throw ApiException.badRequest("Role is required.");
        }
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        AppUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.notFound("No registered user found for " + email + "."));
        if (memberRepository.existsByWorkspaceIdAndUserId(workspaceId, user.getId())) {
            throw ApiException.conflict("This user is already a member of the workspace.");
        }
        WorkspaceMember saved = memberRepository.saveAndFlush(
                new WorkspaceMember(workspaceId, user.getId(), request.role(), Instant.now()));

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("userId", user.getId().toString());
        metadata.put("email", user.getEmail());
        metadata.put("role", saved.getRole().name());
        auditLogService.record(
                workspaceId,
                actorUserId,
                AuditActions.MEMBER_ADDED,
                "member",
                user.getId(),
                "Added " + user.getEmail() + " as " + saved.getRole() + ".",
                metadata);
        return MemberDto.from(saved, user);
    }

    @Transactional
    public MemberDto updateRole(UUID workspaceId, UUID targetUserId, UUID actorUserId, UpdateMemberRoleRequest request) {
        workspaceAccessService.requireOwner(workspaceId, actorUserId);
        if (request == null || request.role() == null) {
            throw ApiException.badRequest("Role is required.");
        }
        WorkspaceMember member = memberRepository.findByWorkspaceIdAndUserId(workspaceId, targetUserId)
                .orElseThrow(() -> ApiException.notFound("Workspace member not found."));
        AppUser user = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("Workspace member not found."));
        MemberRole previousRole = member.getRole();
        MemberRole newRole = request.role();
        if (previousRole == newRole) {
            return MemberDto.from(member, user);
        }
        if (previousRole == MemberRole.OWNER
                && newRole != MemberRole.OWNER
                && memberRepository.countByWorkspaceIdAndRole(workspaceId, MemberRole.OWNER) <= 1) {
            throw ApiException.conflict("A workspace must have at least one owner.");
        }
        member.changeRole(newRole);
        memberRepository.saveAndFlush(member);

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("userId", user.getId().toString());
        metadata.put("email", user.getEmail());
        metadata.put("previousRole", previousRole.name());
        metadata.put("role", newRole.name());
        auditLogService.record(
                workspaceId,
                actorUserId,
                AuditActions.MEMBER_ROLE_CHANGED,
                "member",
                user.getId(),
                "Changed " + user.getEmail() + "'s role from " + previousRole + " to " + newRole + ".",
                metadata);
        return MemberDto.from(member, user);
    }

    @Transactional
    public void remove(UUID workspaceId, UUID targetUserId, UUID actorUserId) {
        workspaceAccessService.requireOwner(workspaceId, actorUserId);
        WorkspaceMember member = memberRepository.findByWorkspaceIdAndUserId(workspaceId, targetUserId)
                .orElseThrow(() -> ApiException.notFound("Workspace member not found."));
        AppUser user = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("Workspace member not found."));
        if (member.getRole() == MemberRole.OWNER
                && memberRepository.countByWorkspaceIdAndRole(workspaceId, MemberRole.OWNER) <= 1) {
            throw ApiException.conflict("A workspace must have at least one owner.");
        }
        MemberRole removedRole = member.getRole();
        memberRepository.delete(member);
        memberRepository.flush();

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("userId", user.getId().toString());
        metadata.put("email", user.getEmail());
        metadata.put("role", removedRole.name());
        auditLogService.record(
                workspaceId,
                actorUserId,
                AuditActions.MEMBER_REMOVED,
                "member",
                user.getId(),
                "Removed " + user.getEmail() + " (" + removedRole + ") from the workspace.",
                metadata);
    }
}
