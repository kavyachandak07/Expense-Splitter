package com.shubh.splitter.settlements.Dtos;

import java.time.Instant;
import java.util.UUID;

public record SettlementRecordResponse(
        UUID settlementId,
        UUID groupId,
        UUID fromUserId,
        String fromUserName,
        UUID toUserId,
        String toUserName,
        long amountPaise,
        Instant createdAt
) {}
