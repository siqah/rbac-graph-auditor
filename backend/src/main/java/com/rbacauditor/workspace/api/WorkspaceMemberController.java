package com.rbacauditor.workspace.api;

import com.rbacauditor.common.PageResponse;
import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.AddMemberRequest;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.MemberDto;
import com.rbacauditor.workspace.api.WorkspaceMemberDtos.UpdateMemberRoleRequest;
import com.rbacauditor.workspace.service.WorkspaceMemberService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/workspaces/{workspaceId}/members")
public class WorkspaceMemberController {

    private final WorkspaceMemberService memberService;

    public WorkspaceMemberController(WorkspaceMemberService memberService) {
        this.memberService = memberService;
    }

    @GetMapping
    public PageResponse<MemberDto> list(@PathVariable UUID workspaceId,
                                        @RequestParam(value = "page", required = false) Integer page,
                                        @RequestParam(value = "size", required = false) Integer size,
                                        @AuthenticationPrincipal AuthPrincipal principal) {
        return memberService.list(workspaceId, principal.userId(), page, size);
    }

    @PostMapping
    public ResponseEntity<MemberDto> add(@PathVariable UUID workspaceId,
                                         @Valid @RequestBody AddMemberRequest request,
                                         @AuthenticationPrincipal AuthPrincipal principal) {
        MemberDto added = memberService.add(workspaceId, principal.userId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(added);
    }

    @PatchMapping("/{userId}")
    public MemberDto updateRole(@PathVariable UUID workspaceId,
                                @PathVariable UUID userId,
                                @Valid @RequestBody UpdateMemberRoleRequest request,
                                @AuthenticationPrincipal AuthPrincipal principal) {
        return memberService.updateRole(workspaceId, userId, principal.userId(), request);
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<Void> remove(@PathVariable UUID workspaceId,
                                       @PathVariable UUID userId,
                                       @AuthenticationPrincipal AuthPrincipal principal) {
        memberService.remove(workspaceId, userId, principal.userId());
        return ResponseEntity.noContent().build();
    }
}
