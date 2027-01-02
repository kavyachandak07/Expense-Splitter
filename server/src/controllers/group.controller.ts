import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import {
    createGroup,
    getUserGroups,
    getGroupById,
    addGroupMember,
    leaveGroup,
} from "../services/group.service.js";

export async function createGroupController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const group = await createGroup(req.userId!, req.body);

        res.status(201).json({
            success: true,
            message: "Group created successfully",
            data: group,
        });
    } catch (error) {
        console.error("Create group error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create group",
        });
    }
}

export async function getUserGroupsController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const groups = await getUserGroups(req.userId!);

        res.status(200).json({
            success: true,
            message: "Groups fetched successfully",
            data: groups,
        });
    } catch (error) {
        console.error("Fetch groups error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch groups",
        });
    }
}

export async function getGroupByIdController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const group = await getGroupById(
            req.params.groupId as string,
            req.userId!,
        );

        if (!group) {
            res.status(404).json({
                success: false,
                message: "Group not found",
            });
            return;
        }

        res.status(200).json({
            success: true,
            message: "Group details fetched successfully",
            data: group,
        });
    } catch (error) {
        console.error("Fetch group error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch group details",
        });
    }
}

export async function addGroupMemberController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const member = await addGroupMember(
            req.params.groupId as string,
            req.userId!,
            req.body.email,
        );

        res.status(201).json({
            success: true,
            message: "Member added successfully",
            data: member,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to add member";

        if (
            message === "Only group admins can add members" ||
            message === "Verified user not found"
        ) {
            res.status(message.startsWith("Only") ? 403 : 404).json({
                success: false,
                message,
            });
            return;
        }

        console.error("Add group member error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to add group member",
        });
    }
}

export async function leaveGroupController(
    req: AuthenticatedRequest,
    res: Response,
): Promise<void> {
    try {
        const result = await leaveGroup(
            req.params.groupId as string,
            req.userId!,
        );

        res.status(200).json({
            success: true,
            message: result.message,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to leave group";

        const status =
            message === "You are not a member of this group" ? 404 :
                message.includes("balance") || message.includes("pending settlements") ? 400 :
                    500;

        res.status(status).json({
            success: false,
            message,
        });
    }
}