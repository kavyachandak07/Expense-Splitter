
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import {
    createExpense,
    getGroupExpenses,
    getGroupBalances,
    updateExpense,
    archiveExpense,
} from "../services/expense.service.js";
import {
    simplifyDebts,
    createSettlement,
} from "../services/settlement.service.js";

export async function createExpenseController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const expense = await createExpense(
            req.params.groupId as string,
            req.userId!,
            req.body,
        );

        res.status(201).json({
            success: true,
            message: "Expense created successfully",
            data: expense,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to create expense";

        const badRequestErrors = [
            "Payer must be a group member",
            "All participants must belong to the group",
            "Duplicate participants are not allowed",
            "Each participant must have an exact amount",
            "Exact amounts must equal the total expense",
            "Each participant must have a percentage",
            "Percentages must add up to 100%",
        ];

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        if (badRequestErrors.includes(message)) {
            res.status(400).json({ success: false, message });
            return;
        }

        next(error);
    }
}

export async function getGroupExpensesController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const expenses = await getGroupExpenses(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Expenses fetched successfully",
            data: expenses,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to fetch expenses";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        next(error);
    }
}

export async function getGroupBalancesController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const balances = await getGroupBalances(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Group balances fetched successfully",
            data: balances,
        });
    } catch (error) {
        if (
            error instanceof Error &&
            error.message === "You are not a member of this group"
        ) {
            res.status(403).json({
                success: false,
                message: error.message,
            });
            return;
        }

        next(error);
    }
}

export async function getSettlementSuggestionsController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const suggestions = await simplifyDebts(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Settlement suggestions generated successfully",
            data: suggestions,
        });
    } catch (error) {
        if (
            error instanceof Error &&
            error.message === "You are not a member of this group"
        ) {
            res.status(403).json({
                success: false,
                message: error.message,
            });
            return;
        }

        next(error);
    }
}

export async function createSettlementController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const settlement = await createSettlement(
            req.params.groupId as string,
            req.userId!,
            req.body,
        );

        res.status(201).json({
            success: true,
            message: "Settlement recorded successfully",
            data: settlement,
        });
    } catch (error) {
        if (error instanceof Error) {
            if (
                error.message === "You are not a member of this group" ||
                error.message === "Receiver must be a group member"
            ) {
                res.status(403).json({ success: false, message: error.message });
                return;
            }

            if (error.message === "You cannot settle a payment with yourself") {
                res.status(400).json({ success: false, message: error.message });
                return;
            }
            if (
                error.message === "No outstanding debt exists between these users" ||
                error.message.startsWith("Settlement exceeds the allowed amount")
            ) {
                res.status(400).json({
                    success: false,
                    message: error.message,
                });
                return;
            }
        }

        next(error);
    }
}


export async function updateExpenseController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const expense = await updateExpense(
      req.params.groupId as string,
      req.params.expenseId as string,
      req.userId!,
      req.body,
    );

    res.status(200).json({
      success: true,
      message: "Expense updated successfully",
      data: expense,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message === "You are not a member of this group"
      ) {
        res.status(403).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (
        error.message === "Expense not found"
      ) {
        res.status(404).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (
        error.message === "Only the expense creator or group admin can edit it"
      ) {
        res.status(403).json({
          success: false,
          message: error.message,
        });
        return;
      }

      const validationErrors = [
        "Payer and all participants must belong to the group",
        "Duplicate participants are not allowed",
        "Exact amounts must equal the total expense",
        "Each participant must have an exact amount",
        "Percentages must add up to 100%",
        "Each participant must have a percentage",
      ];

      if (
        validationErrors.includes(error.message)
      ) {
        res.status(400).json({
          success: false,
          message: error.message,
        });
        return;
      }
    }

    next(error);
  }
}

export async function archiveExpenseController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const expense = await archiveExpense(
      req.params.groupId as string,
      req.params.expenseId as string,
      req.userId!,
    );

    res.status(200).json({
      success: true,
      message: "Expense archived successfully",
      data: expense,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "You are not a member of this group") {
        res.status(403).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (error.message === "Expense not found") {
        res.status(404).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (
        error.message ===
        "Only the expense creator or group admin can archive it"
      ) {
        res.status(403).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (
        error.message ===
        "Expenses cannot be archived after settlements have been recorded"
      ) {
        res.status(409).json({
          success: false,
          message: error.message,
        });
        return;
      }
    }

    next(error);
  }
}
