package com.rbacauditor.evidence.api;

import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceCsv;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceReport;
import com.rbacauditor.evidence.service.EvidenceService;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/api/snapshots/{snapshotId}")
public class EvidenceController {

    private static final MediaType TEXT_CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final EvidenceService evidenceService;

    public EvidenceController(EvidenceService evidenceService) {
        this.evidenceService = evidenceService;
    }

    @GetMapping("/evidence")
    public EvidenceReport evidence(@PathVariable UUID snapshotId,
                                   @AuthenticationPrincipal AuthPrincipal principal) {
        return evidenceService.generate(snapshotId, principal.userId());
    }

    @GetMapping("/evidence.csv")
    public ResponseEntity<byte[]> csv(@PathVariable UUID snapshotId,
                                      @AuthenticationPrincipal AuthPrincipal principal) {
        EvidenceCsv export = evidenceService.exportCsv(snapshotId, principal.userId());
        return ResponseEntity.ok()
                .contentType(TEXT_CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(export.fileName()).build().toString())
                .body(export.content().getBytes(StandardCharsets.UTF_8));
    }
}
