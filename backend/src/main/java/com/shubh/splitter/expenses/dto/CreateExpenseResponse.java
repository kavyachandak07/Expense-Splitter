package com.shubh.splitter.expenses.dto;

import com.shubh.splitter.expenses.Splittype;

import java.util.List;
import java.util.UUID;

public record CreateExpenseResponse(
        UUID id,
        UUID groupid,
        UUID paidByUserid,
        String paidByName,
        String Description,
        Long totalamount,
        Splittype splittype,
        boolean settlement,
        List<ExpenseSplitResponse> splits
) {
}
