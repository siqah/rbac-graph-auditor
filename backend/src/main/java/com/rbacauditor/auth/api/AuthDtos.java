package com.rbacauditor.auth.api;

import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.workspace.domain.MemberRole;
import com.rbacauditor.workspace.domain.Workspace;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record RegisterRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(min = 8, max = 100) String password,
            @Size(max = 120) String displayName,
            @NotBlank @Size(max = 120) String workspaceName
    ) {
    }

    public record LoginRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(max = 100) String password
    ) {
    }

    public record UserDto(
            UUID id,
            String email,
            String displayName
    ) {
        public static UserDto from(AppUser user) {
            return new UserDto(user.getId(), user.getEmail(), user.getDisplayName());
        }
    }

    public record WorkspaceDto(
            UUID id,
            String name,
            MemberRole role
    ) {
        public static WorkspaceDto from(Workspace workspace, MemberRole role) {
            return new WorkspaceDto(workspace.getId(), workspace.getName(), role);
        }
    }

    public record AuthResponse(
            UserDto user,
            List<WorkspaceDto> workspaces,
            UUID activeWorkspaceId
    ) {
    }

    public record AuthConfigResponse(
            boolean demoEnabled
    ) {
    }

    public record MeResponse(
            UserDto user,
            List<WorkspaceDto> workspaces
    ) {
    }
}
