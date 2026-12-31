package com.rbacauditor.auth.service;

import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.auth.domain.AuthSession;
import com.rbacauditor.auth.repository.AppUserRepository;
import com.rbacauditor.auth.api.AuthDtos.AuthResponse;
import com.rbacauditor.auth.api.AuthDtos.LoginRequest;
import com.rbacauditor.auth.api.AuthDtos.MeResponse;
import com.rbacauditor.auth.api.AuthDtos.RegisterRequest;
import com.rbacauditor.auth.api.AuthDtos.UserDto;
import com.rbacauditor.auth.api.AuthDtos.WorkspaceDto;
import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.AppProperties;
import com.rbacauditor.config.JwtService;
import com.rbacauditor.demo.service.DemoDataFactory;
import com.rbacauditor.demo.service.DemoService;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import com.rbacauditor.workspace.domain.MemberRole;
import com.rbacauditor.workspace.domain.Workspace;
import com.rbacauditor.workspace.domain.WorkspaceMember;
import com.rbacauditor.workspace.repository.WorkspaceMemberRepository;
import com.rbacauditor.workspace.repository.WorkspaceRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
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

@Service
public class AuthService {

    private final AppUserRepository userRepository;
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository memberRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final DemoService demoService;
    private final AuditLogService auditLogService;
    private final AppProperties properties;

    public AuthService(AppUserRepository userRepository,
                       WorkspaceRepository workspaceRepository,
                       WorkspaceMemberRepository memberRepository,
                       PasswordEncoder passwordEncoder,
                       JwtService jwtService,
                       RefreshTokenService refreshTokenService,
                       DemoService demoService,
                       AuditLogService auditLogService,
                       AppProperties properties) {
        this.userRepository = userRepository;
        this.workspaceRepository = workspaceRepository;
        this.memberRepository = memberRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.refreshTokenService = refreshTokenService;
        this.demoService = demoService;
        this.auditLogService = auditLogService;
        this.properties = properties;
    }

    @Transactional
    public AuthSession register(RegisterRequest request) {
        String email = normalizeEmail(request.email());
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("An account with this email already exists.");
        }
        Instant now = Instant.now();
        AppUser user = userRepository.save(new AppUser(
                email,
                passwordEncoder.encode(request.password()),
                resolveDisplayName(request.displayName(), email),
                now));
        Workspace workspace = workspaceRepository.save(new Workspace(request.workspaceName().trim(), now));
        WorkspaceMember member = memberRepository.save(new WorkspaceMember(workspace.getId(), user.getId(), MemberRole.OWNER, now));
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("name", workspace.getName());
        auditLogService.record(
                workspace.getId(),
                user.getId(),
                AuditActions.WORKSPACE_CREATED,
                "workspace",
                workspace.getId(),
                "Created workspace '" + workspace.getName() + "'.",
                metadata);

        List<WorkspaceDto> workspaces = List.of(WorkspaceDto.from(workspace, member.getRole()));
        return issueSession(user, workspaces, workspace.getId());
    }

    @Transactional
    public AuthSession login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        AppUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password."));
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("Invalid email or password.");
        }
        List<WorkspaceDto> workspaces = loadWorkspaces(user.getId());
        UUID activeWorkspaceId = workspaces.isEmpty() ? null : workspaces.get(0).id();
        return issueSession(user, workspaces, activeWorkspaceId);
    }

    @Transactional
    public AuthSession refresh(String rawRefreshToken) {
        RefreshTokenService.Rotation rotation = refreshTokenService.rotate(rawRefreshToken);
        AppUser user = userRepository.findById(rotation.userId())
                .orElseThrow(() -> ApiException.unauthorized("Session is no longer valid."));
        List<WorkspaceDto> workspaces = loadWorkspaces(user.getId());
        UUID activeWorkspaceId = workspaces.isEmpty() ? null : workspaces.get(0).id();
        String accessToken = jwtService.issueToken(user.getId(), user.getEmail());
        AuthResponse response = new AuthResponse(UserDto.from(user), workspaces, activeWorkspaceId);
        return new AuthSession(accessToken, rotation.refreshToken(), response);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        refreshTokenService.revoke(rawRefreshToken);
    }

    /**
     * Creates an isolated demo workspace with a dedicated user, workspace, membership,
     * and seeded snapshots so concurrent visitors never share mutable state.
     */
    @Transactional
    public AuthSession demo() {
        if (!demoEnabled()) {
            throw ApiException.forbidden("Demo mode is disabled.");
        }
        Instant now = Instant.now();
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        String email = "demo-" + suffix + "@demo.rbacauditor.local";
        AppUser user = userRepository.save(new AppUser(
                email,
                passwordEncoder.encode(UUID.randomUUID().toString()),
                "Demo Analyst",
                now));
        Workspace workspace = workspaceRepository.save(new Workspace(DemoDataFactory.WORKSPACE_NAME, now));
        WorkspaceMember member = memberRepository.save(new WorkspaceMember(workspace.getId(), user.getId(), MemberRole.OWNER, now));
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("name", workspace.getName());
        metadata.put("demo", true);
        auditLogService.record(
                workspace.getId(),
                user.getId(),
                AuditActions.WORKSPACE_CREATED,
                "workspace",
                workspace.getId(),
                "Created demo workspace '" + workspace.getName() + "'.",
                metadata);

        List<SnapshotDto> seeded = demoService.seedSnapshots(workspace.getId());
        if (!seeded.isEmpty()) {
            Map<String, Object> seedMetadata = new LinkedHashMap<>();
            seedMetadata.put("demo", true);
            seedMetadata.put("snapshotIds", seeded.stream().map(item -> item.id().toString()).toList());
            seedMetadata.put("labels", seeded.stream().map(SnapshotDto::label).toList());
            auditLogService.record(
                    workspace.getId(),
                    user.getId(),
                    AuditActions.SNAPSHOT_DEMO_LOADED,
                    "snapshot",
                    seeded.get(0).id(),
                    "Loaded " + seeded.size() + " demo snapshot" + (seeded.size() == 1 ? "" : "s") + ".",
                    seedMetadata);
        }

        List<WorkspaceDto> workspaces = List.of(WorkspaceDto.from(workspace, member.getRole()));
        return issueSession(user, workspaces, workspace.getId());
    }

    @Transactional(readOnly = true)
    public MeResponse me(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized("Session is no longer valid."));
        return new MeResponse(UserDto.from(user), loadWorkspaces(userId));
    }

    public boolean demoEnabled() {
        return properties.demo() != null && properties.demo().enabled();
    }

    private AuthSession issueSession(AppUser user, List<WorkspaceDto> workspaces, UUID activeWorkspaceId) {
        String accessToken = jwtService.issueToken(user.getId(), user.getEmail());
        String refreshToken = refreshTokenService.issue(user.getId());
        AuthResponse response = new AuthResponse(UserDto.from(user), workspaces, activeWorkspaceId);
        return new AuthSession(accessToken, refreshToken, response);
    }

    private List<WorkspaceDto> loadWorkspaces(UUID userId) {
        List<WorkspaceMember> memberships = memberRepository.findByUserIdOrderByCreatedAtAsc(userId);
        if (memberships.isEmpty()) {
            return List.of();
        }
        List<UUID> workspaceIds = memberships.stream().map(WorkspaceMember::getWorkspaceId).toList();
        Map<UUID, Workspace> byId = new HashMap<>();
        for (Workspace workspace : workspaceRepository.findAllById(workspaceIds)) {
            byId.put(workspace.getId(), workspace);
        }
        List<WorkspaceDto> workspaces = new ArrayList<>();
        for (WorkspaceMember membership : memberships) {
            Workspace workspace = byId.get(membership.getWorkspaceId());
            if (workspace != null) {
                workspaces.add(WorkspaceDto.from(workspace, membership.getRole()));
            }
        }
        return List.copyOf(workspaces);
    }

    private String normalizeEmail(String raw) {
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private String resolveDisplayName(String raw, String email) {
        if (raw != null && !raw.isBlank()) {
            return raw.trim();
        }
        int at = email.indexOf('@');
        String local = at > 0 ? email.substring(0, at) : email;
        return local.length() > 120 ? local.substring(0, 120) : local;
    }
}
