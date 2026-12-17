package com.shubh.splitter.expenses.dto;

import java.util.UUID;

public record ExpenseSplitResponse(
        UUID id,
        UUID userid,
        String userName,
        long owedAmountPaise,
        Integer shareBps
) {}
