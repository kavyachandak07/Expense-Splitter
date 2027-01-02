
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import {
    createExpense,
    getGroupExpenses,
    getGroupBalances,
    updateExpense,
    archiveExpense,
    decideExpenseApproval,
} from "../services/expense.service.js";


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


export async function decideExpenseApprovalController(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const { decision } = req.body;

        if (decision !== "APPROVED" && decision !== "REJECTED") {
            res.status(400).json({
                success: false,
                message: "Decision must be APPROVED or REJECTED",
            });
            return;
        }

        const expense = await decideExpenseApproval(
            req.params.groupId as string,
            req.params.expenseId as string,
            req.userId!,
            decision,
        );

        res.status(200).json({
            success: true,
            message:
                decision === "APPROVED"
                    ? "Expense approval recorded successfully"
                    : "Expense rejected successfully",
            data: expense,
        });
    } catch (error) {
        if (error instanceof Error) {
            if (error.message === "Expense not found") {
                res.status(404).json({
                    success: false,
                    message: error.message,
                });
                return;
            }

            const forbiddenErrors = [
                "You are not eligible to approve this expense",
                "You are not a member of this group",
            ];

            if (forbiddenErrors.includes(error.message)) {
                res.status(403).json({
                    success: false,
                    message: error.message,
                });
                return;
            }

            const conflictErrors = [
                "This expense is no longer awaiting approval",
                "You have already decided on this expense",
            ];

            if (conflictErrors.includes(error.message)) {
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
