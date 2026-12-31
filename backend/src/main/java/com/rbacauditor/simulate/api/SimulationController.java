package com.rbacauditor.simulate.api;

import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.simulate.api.SimulationDtos.SimulationRequest;
import com.rbacauditor.simulate.api.SimulationDtos.SimulationResponse;
import com.rbacauditor.simulate.service.SimulationService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/snapshots/{snapshotId}/simulate")
public class SimulationController {

    private final SimulationService simulationService;

    public SimulationController(SimulationService simulationService) {
        this.simulationService = simulationService;
    }

    @PostMapping
    public SimulationResponse simulate(@PathVariable UUID snapshotId,
                                       @RequestBody(required = false) SimulationRequest request,
                                       @AuthenticationPrincipal AuthPrincipal principal) {
        return simulationService.simulate(snapshotId, principal.userId(), request);
    }
}
