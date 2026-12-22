package com.shubh.splitter.settlements.Dtos;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.util.UUID;

public record CreateSettlementRequest(
        @NotNull UUID fromUserId,
        @NotNull UUID toUserId,
        @Positive long amountPaise
) {}