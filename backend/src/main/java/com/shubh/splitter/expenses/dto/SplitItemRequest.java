package com.shubh.splitter.expenses.dto;

import java.util.UUID;

public record SplitItemRequest(
        UUID userid,
        Long amountOwed,               // for exact
        Integer shareBps               // for percentage
) {}
