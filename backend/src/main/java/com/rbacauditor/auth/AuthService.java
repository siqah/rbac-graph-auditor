package com.rbacauditor.auth;

import com.rbacauditor.auth.dto.AuthDtos.AuthResponse;
import com.rbacauditor.auth.dto.AuthDtos.LoginRequest;
import com.rbacauditor.auth.dto.AuthDtos.MeResponse;
import com.rbacauditor.auth.dto.AuthDtos.RegisterRequest;
import com.rbacauditor.auth.dto.AuthDtos.UserDto;
import com.rbacauditor.auth.dto.AuthDtos.WorkspaceDto;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.JwtService;
import com.rbacauditor.demo.DemoDataFactory;
import com.rbacauditor.demo.DemoService;
import com.rbacauditor.workspace.MemberRole;
import com.rbacauditor.workspace.Workspace;
import com.rbacauditor.workspace.WorkspaceMember;
import com.rbacauditor.workspace.WorkspaceMemberRepository;
import com.rbacauditor.workspace.WorkspaceRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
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
    private final DemoService demoService;

    public AuthService(AppUserRepository userRepository,
                       WorkspaceRepository workspaceRepository,
                       WorkspaceMemberRepository memberRepository,
                       PasswordEncoder passwordEncoder,
                       JwtService jwtService,
                       DemoService demoService) {
        this.userRepository = userRepository;
        this.workspaceRepository = workspaceRepository;
        this.memberRepository = memberRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.demoService = demoService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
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

        String token = jwtService.issueToken(user.getId(), user.getEmail());
        List<WorkspaceDto> workspaces = List.of(WorkspaceDto.from(workspace, member.getRole()));
        return new AuthResponse(token, UserDto.from(user), workspaces, workspace.getId());
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        AppUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password."));
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("Invalid email or password.");
        }
        List<WorkspaceDto> workspaces = loadWorkspaces(user.getId());
        UUID activeWorkspaceId = workspaces.isEmpty() ? null : workspaces.get(0).id();
        String token = jwtService.issueToken(user.getId(), user.getEmail());
        return new AuthResponse(token, UserDto.from(user), workspaces, activeWorkspaceId);
    }

    /**
     * Creates an isolated demo workspace with a dedicated user, workspace, membership,
     * and seeded snapshots so concurrent visitors never share mutable state.
     */
    @Transactional
    public AuthResponse demo() {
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

        demoService.seedSnapshots(workspace.getId());

        String token = jwtService.issueToken(user.getId(), user.getEmail());
        List<WorkspaceDto> workspaces = List.of(WorkspaceDto.from(workspace, member.getRole()));
        return new AuthResponse(token, UserDto.from(user), workspaces, workspace.getId());
    }

    @Transactional(readOnly = true)
    public MeResponse me(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized("Session is no longer valid."));
        return new MeResponse(UserDto.from(user), loadWorkspaces(userId));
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
