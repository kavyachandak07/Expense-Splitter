package com.shubh.splitter.settlements.Dtos;

import java.util.UUID;

public record SettlementResponse(
        UUID fromUserId,
        UUID toUserId,
        String fromUserName,
        String toUserName,
        long amountPaise
) {}
