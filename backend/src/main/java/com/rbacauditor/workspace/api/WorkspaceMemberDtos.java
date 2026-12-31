package com.rbacauditor.workspace.api;

import com.rbacauditor.workspace.domain.MemberRole;
import com.rbacauditor.workspace.domain.WorkspaceMember;
import com.rbacauditor.auth.domain.AppUser;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class WorkspaceMemberDtos {

    private WorkspaceMemberDtos() {
    }

    public record MemberDto(
            UUID userId,
            String email,
            String displayName,
            MemberRole role,
            Instant joinedAt
    ) {
        public static MemberDto from(WorkspaceMember member, AppUser user) {
            return new MemberDto(
                    member.getUserId(),
                    user.getEmail(),
                    user.getDisplayName(),
                    member.getRole(),
                    member.getCreatedAt()
            );
        }
    }

    public record AddMemberRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotNull MemberRole role
    ) {
    }

    public record UpdateMemberRoleRequest(
            @NotNull MemberRole role
    ) {
    }
}
