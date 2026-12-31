package com.rbacauditor.demo.api;

import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;

import java.util.List;

public final class DemoDtos {

    private DemoDtos() {
    }

    public record DemoLoadResponse(
            List<SnapshotDto> snapshots
    ) {
    }
}
