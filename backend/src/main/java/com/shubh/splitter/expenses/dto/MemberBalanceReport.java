package com.shubh.splitter.expenses.dto;

import java.util.UUID;

public record MemberBalanceReport(
        UUID userID,
        String username,
        long owedPaise,
        long paidPaise,
        long netBalancePaise
) {
}
