
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import {
    simplifyDebts,
    createSettlement,
    getPendingSettlements,
    getPendingSettlementsForUser,
    getSettlementHistory,
    decideSettlement,
} from "../services/settlement.service.js";

export async function getSettlementSuggestionsController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const suggestions = await simplifyDebts(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Settlement suggestions fetched successfully",
            data: suggestions,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to fetch suggestions";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        console.error("Settlement suggestions error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch settlement suggestions",
        });
    }
}

export async function createSettlementController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const settlement = await createSettlement(
            req.params.groupId as string,
            req.userId!,
            req.body,
        );

        res.status(201).json({
            success: true,
            message: "Settlement request created successfully",
            data: settlement,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to record settlement";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        if (
            message === "Receiver must be a group member" ||
            message === "You cannot settle a payment with yourself" ||
            message === "No outstanding debt exists between these users" ||
            message.startsWith("Settlement exceeds the allowed amount")
        ) {
            res.status(400).json({ success: false, message });
            return;
        }

        console.error("Create settlement error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to record settlement",
        });
    }
}

export async function getPendingSettlementsController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const settlements = await getPendingSettlements(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Pending settlement requests fetched successfully",
            data: settlements,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to fetch requests";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        console.error("Pending settlements error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch pending settlement requests",
        });
    }
}

export async function decideSettlementController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const settlement = await decideSettlement(
            req.params.groupId as string,
            req.params.settlementId as string,
            req.userId!,
            req.body.decision,
        );

        res.status(200).json({
            success: true,
            message:
                req.body.decision === "CONFIRMED"
                    ? "Payment receipt confirmed successfully"
                    : "Settlement request rejected successfully",
            data: settlement,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to process request";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        if (
            message === "Settlement request not found" ||
            message === "Only the receiver can decide this request"
        ) {
            res.status(403).json({ success: false, message });
            return;
        }

        if (
            message === "Settlement request has already been processed" ||
            message.startsWith("Outstanding debt has changed")
        ) {
            res.status(409).json({ success: false, message });
            return;
        }

        const isSerializationConflict =
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2034";

        if (isSerializationConflict) {
            res.status(409).json({
                success: false,
                message: "Settlement could not be processed due to a concurrent update. Please try again.",
            });
            return;
        }

        console.error("Settlement decision error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to process settlement decision",
        });
    }
}

export async function getPendingSettlementsForUserController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const settlements = await getPendingSettlementsForUser(
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Pending settlement requests fetched successfully",
            data: settlements,
        });
    } catch (error) {
        console.error("Pending settlements inbox error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch pending settlement requests",
        });
    }
}

export async function getSettlementHistoryController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const settlements = await getSettlementHistory(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: "Settlement history fetched successfully",
            data: settlements,
        });
    } catch (error) {
        const message =
            error instanceof Error
                ? error.message
                : "Failed to fetch settlement history";

        if (message === "You are not a member of this group") {
            res.status(403).json({ success: false, message });
            return;
        }

        console.error("Settlement history error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch settlement history",
        });
    }
}