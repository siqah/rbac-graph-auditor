package com.rbacauditor.finding;

import com.rbacauditor.graph.FindingDraft;
import com.rbacauditor.graph.FindingPath;
import com.rbacauditor.graph.FindingType;
import com.rbacauditor.graph.Severity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "findings",
        uniqueConstraints = @UniqueConstraint(name = "uq_findings_snapshot_key",
                columnNames = {"snapshot_id", "finding_key"}))
public class Finding {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "snapshot_id", nullable = false)
    private UUID snapshotId;

    @Enumerated(EnumType.STRING)
    @Column(name = "finding_type", nullable = false, length = 40)
    private FindingType findingType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Severity severity;

    @Column(name = "source_external_id", nullable = false, length = 160)
    private String sourceExternalId;

    @Column(name = "target_external_id", length = 160)
    private String targetExternalId;

    @Column(name = "finding_key", nullable = false, length = 400)
    private String findingKey;

    @Column(nullable = false, length = 240)
    private String title;

    @Column(nullable = false, columnDefinition = "text")
    private String description;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "path_json", nullable = false)
    private FindingPath path;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Finding() {
    }

    public Finding(UUID snapshotId, FindingDraft draft, Instant createdAt) {
        this.snapshotId = snapshotId;
        this.findingType = draft.findingType();
        this.severity = draft.severity();
        this.sourceExternalId = draft.sourceExternalId();
        this.targetExternalId = draft.targetExternalId();
        this.findingKey = draft.key();
        this.title = draft.title();
        this.description = draft.description();
        this.path = draft.path();
        this.createdAt = createdAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getSnapshotId() {
        return snapshotId;
    }

    public FindingType getFindingType() {
        return findingType;
    }

    public Severity getSeverity() {
        return severity;
    }

    public String getSourceExternalId() {
        return sourceExternalId;
    }

    public String getTargetExternalId() {
        return targetExternalId;
    }

    public String getFindingKey() {
        return findingKey;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public FindingPath getPath() {
        return path;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
