package com.shubh.splitter.expenses.dto;

import com.shubh.splitter.expenses.Splittype;

import java.util.List;
import java.util.UUID;

public record CreateExpenseRequest(
         UUID paidByUserid,
         String Description,
         Long totalAmount,
         Splittype splittype,
         List<SplitItemRequest> splits
) {}
