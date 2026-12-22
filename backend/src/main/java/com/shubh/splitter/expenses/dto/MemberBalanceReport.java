package com.shubh.splitter.expenses.dto;

import java.util.UUID;

public record MemberBalanceReport(
        UUID userID,
        String username,
        long owedPaise,
        long paidPaise,
        Long settlementPaidPaise,
        Long settlementReceivedPaise,
        long netBalancePaise
) {
}
