
import prisma from "../lib/prisma.js";
import { calculateShares } from "../utils/expense-calculator.js";
import { buildExpenseApprovalPlan } from "../utils/expense-approval.js";

interface CreateExpenseInput {
    description: string;
    totalAmount: number;
    paidById: string;
    splitType: "EQUAL" | "EXACT" | "PERCENTAGE";
    splits: {
        userId: string;
        amount?: number;
        percentageBps?: number;
    }[];
}
type UpdateExpenseInput = CreateExpenseInput;


export async function createExpense(
    groupId: string,
    creatorId: string,
    data: CreateExpenseInput,
) {
    // 1. Confirm that the creator belongs to the group.
    const membership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId: creatorId,
            },
        },
    });

    if (!membership) {
        throw new Error("You are not a member of this group");
    }

    // 2. Confirm that the payer belongs to the group.
    const payerMembership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId: data.paidById,
            },
        },
    });

    if (!payerMembership) {
        throw new Error("Payer must be a group member");
    }

    // 3. Calculate each member's share.
    const shares = calculateShares(data);

    // 4. Validate participants.
    const participantIds = shares.map((share) => share.userId);

    if (new Set(participantIds).size !== participantIds.length) {
        throw new Error("Duplicate participants are not allowed");
    }

    const participantCount = await prisma.groupMember.count({
        where: {
            groupId,
            userId: { in: participantIds },
        },
    });

    if (participantCount !== participantIds.length) {
        throw new Error("All participants must belong to the group");
    }

    // 5. Generate approval records using the shared approval utility.
    const approvalPlan = buildExpenseApprovalPlan(shares, creatorId);

    const approvalRecords = approvalPlan.approvals.map((approval) => ({
        ...approval,
        decidedAt: approval.status === "APPROVED" ? new Date() : null,
    }));

    const expenseStatus = approvalPlan.expenseStatus;

    // 6. Create expense, splits, approvals, and audit log atomically.
    return prisma.$transaction(async (tx) => {
        // Lock the group row to serialize expense creation
        // with settlement creation and confirmation.
        await tx.$queryRaw`
        SELECT "id"
        FROM "Group"
        WHERE "id" = ${groupId}::uuid
        FOR UPDATE
    `;

        const expense = await tx.expense.create({
            data: {
                description: data.description,
                totalAmount: data.totalAmount,
                splitType: data.splitType,
                groupId,
                paidById: data.paidById,
                createdById: creatorId,
                status: expenseStatus,
                splits: {
                    create: shares,
                },
                approvals: {
                    create: approvalRecords,
                },
            },
            include: {
                paidBy: {
                    select: { id: true, name: true, email: true },
                },
                splits: {
                    include: {
                        user: {
                            select: { id: true, name: true, email: true },
                        },
                    },
                },
                approvals: true,
            },
        });

        await tx.expenseAuditLog.create({
            data: {
                expenseId: expense.id,
                actorId: creatorId,
                action: "CREATED",
                newData: {
                    description: expense.description,
                    totalAmount: expense.totalAmount,
                    splitType: expense.splitType,
                    paidById: expense.paidById,
                    status: expense.status,
                    splits: shares,
                    approvals: approvalRecords,
                },
            },
        });

        return expense;
    });
}



export async function updateExpense(
    groupId: string,
    expenseId: string,
    actorId: string,
    data: UpdateExpenseInput,
) {
    // 1. Verify that the actor belongs to the group.
    const membership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId: actorId,
            },
        },
    });

    if (!membership) {
        throw new Error("You are not a member of this group");
    }

    // 2. Calculate the new shares.
    const shares = calculateShares(data);

    // 3. Verify that the payer and all participants belong to the group.
    const participantIds = shares.map((share) => share.userId);
    const requiredIds = [...new Set([data.paidById, ...participantIds])];

    const memberCount = await prisma.groupMember.count({
        where: {
            groupId,
            userId: { in: requiredIds },
        },
    });

    if (memberCount !== requiredIds.length) {
        throw new Error("Payer and all participants must belong to the group");
    }

    // 4. Update the expense and audit log atomically.
    return prisma.$transaction(async (tx) => {
        // Lock the group row to serialize expense updates
        // with settlement creation and confirmation.
        await tx.$queryRaw`
        SELECT "id"
        FROM "Group"
        WHERE "id" = ${groupId}::uuid
        FOR UPDATE
    `;

        const existingExpense = await tx.expense.findFirst({
            where: {
                id: expenseId,
                groupId,
                archivedAt: null,
            },
            include: {
                splits: true,
            },
        });

        if (!existingExpense) {
            throw new Error("Expense not found");
        }

        // Only the creator or a group admin can edit.
        if (
            existingExpense.createdById !== actorId &&
            membership.role !== "ADMIN"
        ) {
            throw new Error("Only the expense creator or group admin can edit it");
        }

        // Prevent edits while member approvals are still pending.
        if (existingExpense.status === "PENDING_APPROVAL") {
            throw new Error(
                "Expenses cannot be edited while approval is pending",
            );
        }

        // Prevent expense changes after settlements have been recorded.
        const settlementCount = await tx.settlement.count({
            where: {
                groupId,
                status: {
                    in: ["PENDING", "CONFIRMED"],
                },
            },
        });

        if (settlementCount > 0) {
            throw new Error(
                "Expenses cannot be edited after settlements have been recorded",
            );
        }

        const previousData = {
            description: existingExpense.description,
            totalAmount: existingExpense.totalAmount,
            splitType: existingExpense.splitType,
            paidById: existingExpense.paidById,
            splits: existingExpense.splits,
            status: existingExpense.status,
        };

        // Rebuild approvals using the shared approval utility.
        const approvalPlan = buildExpenseApprovalPlan(
            shares,
            existingExpense.createdById,
        );

        const approvalRecords = approvalPlan.approvals.map((approval) => ({
            ...approval,
            decidedAt: approval.status === "APPROVED" ? new Date() : null,
        }));

        const expenseStatus = approvalPlan.expenseStatus;

        const updatedExpense = await tx.expense.update({
            where: { id: expenseId },
            data: {
                description: data.description,
                totalAmount: data.totalAmount,
                splitType: data.splitType,
                paidById: data.paidById,
                status: expenseStatus,
                splits: {
                    deleteMany: {},
                    create: shares,
                },
                approvals: {
                    deleteMany: {},
                    create: approvalRecords,
                },
            },
            include: {
                paidBy: {
                    select: { id: true, name: true, email: true },
                },
                splits: {
                    include: {
                        user: {
                            select: { id: true, name: true, email: true },
                        },
                    },
                },
                approvals: {
                    include: {
                        user: {
                            select: { id: true, name: true, email: true },
                        },
                    },
                },
            },
        });

        await tx.expenseAuditLog.create({
            data: {
                expenseId,
                actorId,
                action: "UPDATED",
                previousData,
                newData: {
                    description: updatedExpense.description,
                    totalAmount: updatedExpense.totalAmount,
                    splitType: updatedExpense.splitType,
                    paidById: updatedExpense.paidById,
                    status: updatedExpense.status,
                    splits: shares,
                    approvals: updatedExpense.approvals,
                },
            },
        });

        return updatedExpense;
    });
}

export async function archiveExpense(
    groupId: string,
    expenseId: string,
    actorId: string,
) {
    return prisma.$transaction(async (tx) => {
        // Lock the group row to serialize archiving
        // with settlement creation and confirmation.
        await tx.$queryRaw`
            SELECT "id"
            FROM "Group"
            WHERE "id" = ${groupId}::uuid
            FOR UPDATE
        `;

        // 1. Verify group membership.
        const membership = await tx.groupMember.findUnique({
            where: {
                groupId_userId: {
                    groupId,
                    userId: actorId,
                },
            },
        });

        if (!membership) {
            throw new Error("You are not a member of this group");
        }

        // 2. Find the active expense.
        const expense = await tx.expense.findFirst({
            where: {
                id: expenseId,
                groupId,
                archivedAt: null,
            },
            include: {
                splits: true,
            },
        });

        if (!expense) {
            throw new Error("Expense not found");
        }

        // 3. Only creator or group admin can archive.
        if (
            expense.createdById !== actorId &&
            membership.role !== "ADMIN"
        ) {
            throw new Error(
                "Only the expense creator or group admin can archive it",
            );
        }

        // Prevent archiving while member approvals are still pending.
        if (expense.status === "PENDING_APPROVAL") {
            throw new Error(
                "Expenses cannot be archived while approval is pending",
            );
        }

        // 4. Protect settlement consistency.
        const settlementCount = await tx.settlement.count({
            where: { groupId },
        });

        if (settlementCount > 0) {
            throw new Error(
                "Expenses cannot be archived after settlements have been recorded",
            );
        }

        // 5. Soft-delete the expense.
        const archivedExpense = await tx.expense.update({
            where: { id: expenseId },
            data: {
                archivedAt: new Date(),
            },
        });

        // 6. Preserve the action in the audit log.
        await tx.expenseAuditLog.create({
            data: {
                expenseId,
                actorId,
                action: "ARCHIVED",
                previousData: {
                    description: expense.description,
                    totalAmount: expense.totalAmount,
                    splitType: expense.splitType,
                    paidById: expense.paidById,
                    splits: expense.splits,
                },
                newData: {
                    archivedAt: archivedExpense.archivedAt!.toISOString(),
                },
            },
        });

        return archivedExpense;
    });
}

export async function getGroupExpenses(
    groupId: string,
    userId: string,
) {
    const membership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId,
            },
        },
    });

    if (!membership) {
        throw new Error("You are not a member of this group");
    }

    return prisma.expense.findMany({
        where: {
            groupId,
            archivedAt: null,
        },
        orderBy: [
            { expenseDate: "desc" },
            { createdAt: "desc" },
        ],
        include: {
            paidBy: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                },
            },
            splits: {
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                        },
                    },
                },
            },
            approvals: {
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                        },
                    },
                },
            },
        },
    });
}

export async function getGroupBalances(
    groupId: string,
    userId: string,
) {
    // 1. Verify that the requester belongs to this group.
    const membership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId,
            },
        },
    });

    if (!membership) {
        throw new Error("You are not a member of this group");
    }

    // 2. Fetch all active expenses and their splits.
    const expenses = await prisma.expense.findMany({
        where: {
            groupId,
            archivedAt: null,
            status: "APPROVED",
        },
        include: {
            splits: true,
        },
    });

    const settlements = await prisma.settlement.findMany({
        where: {
            groupId,
            status: "CONFIRMED",
        },
    });

    // 3. Initialize balances for every group member.
    const members = await prisma.groupMember.findMany({
        where: { groupId },
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                },
            },
        },
    });

    const balances = new Map(
        members.map((member) => [
            member.userId,
            {
                user: member.user,
                totalPaid: 0,
                totalOwed: 0,
                netBalance: 0,
            },
        ]),
    );

    // 4. Calculate contributions and individual shares.
    for (const expense of expenses) {
        const payer = balances.get(expense.paidById);

        if (payer) {
            payer.totalPaid += expense.totalAmount;
        }

        for (const split of expense.splits) {
            const participant = balances.get(split.userId);

            if (participant) {
                participant.totalOwed += split.amount;
            }
        }
    }

    // 5. Apply recorded settlements.
    for (const settlement of settlements) {
        const payer = balances.get(settlement.paidById);
        const receiver = balances.get(settlement.receivedById);

        if (payer) {
            payer.totalPaid += settlement.amount;
        }

        if (receiver) {
            receiver.totalOwed += settlement.amount;
        }
    }

    // 6. Calculate each member's net balance.
    for (const balance of balances.values()) {
        balance.netBalance = balance.totalPaid - balance.totalOwed;
    }

    return Array.from(balances.values());
}

export async function decideExpenseApproval(
    groupId: string,
    expenseId: string,
    userId: string,
    decision: "APPROVED" | "REJECTED",
) {
    return prisma.$transaction(async (tx) => {
        // Lock the group row to serialize approval decisions
        // with other financial operations in this group.
        await tx.$queryRaw`
        SELECT "id"
        FROM "Group"
        WHERE "id" = ${groupId}::uuid
        FOR UPDATE
    `;

        // 1. Find the expense and verify its current status.
        const expense = await tx.expense.findFirst({
            where: {
                id: expenseId,
                groupId,
            },
        });

        if (!expense) {
            throw new Error("Expense not found");
        }

        if (expense.status !== "PENDING_APPROVAL") {
            throw new Error("This expense is no longer awaiting approval");
        }

        // 2. Verify that the approver belongs to the group.
        const membership = await tx.groupMember.findUnique({
            where: {
                groupId_userId: {
                    groupId: expense.groupId,
                    userId,
                },
            },
        });

        if (!membership) {
            throw new Error("You are not a member of this group");
        }

        // 3. Find this user's approval record.
        const approval = await tx.expenseApproval.findUnique({
            where: {
                expenseId_userId: {
                    expenseId,
                    userId,
                },
            },
        });

        if (!approval) {
            throw new Error("You are not eligible to approve this expense");
        }

        if (approval.status !== "PENDING") {
            throw new Error("You have already decided on this expense");
        }

        // 4. Record the user's decision.
        await tx.expenseApproval.update({
            where: {
                expenseId_userId: {
                    expenseId,
                    userId,
                },
            },
            data: {
                status: decision,
                decidedAt: new Date(),
            },
        });

        // 5. Determine the final expense status.
        let finalExpenseStatus: "APPROVED" | "REJECTED" | "PENDING_APPROVAL";

        if (decision === "REJECTED") {
            // One rejection rejects the entire expense.
            finalExpenseStatus = "REJECTED";
        } else {
            const pendingCount = await tx.expenseApproval.count({
                where: {
                    expenseId,
                    status: "PENDING",
                },
            });

            // Approve only when every eligible member has approved.
            finalExpenseStatus =
                pendingCount === 0 ? "APPROVED" : "PENDING_APPROVAL";
        }

        // 6. Update the expense with its final status.
        const updatedExpense = await tx.expense.update({
            where: { id: expenseId },
            data: {
                status: finalExpenseStatus,
            },
        });

        // 7. Record the decision with the actual resulting status.
        await tx.expenseAuditLog.create({
            data: {
                expenseId,
                actorId: userId,
                action: "APPROVAL_DECIDED",
                previousData: {
                    approvalStatus: approval.status,
                    expenseStatus: expense.status,
                },
                newData: {
                    approvalStatus: decision,
                    expenseStatus: finalExpenseStatus,
                },
            },
        });

        // 8. Return the updated expense and its related records.
        return tx.expense.findUnique({
            where: { id: updatedExpense.id },
            include: {
                approvals: true,
                splits: true,
            },
        });
    });
}