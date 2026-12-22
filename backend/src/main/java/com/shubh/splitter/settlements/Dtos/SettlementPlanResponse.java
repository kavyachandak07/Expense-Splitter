package com.shubh.splitter.settlements.Dtos;

import java.util.List;
import java.util.UUID;

public record SettlementPlanResponse(
        UUID groupId,
        long totalSettlementPaise,
        int transferCount,
        List<SettlementResponse> transfers
) {}
