
import prisma from "../lib/prisma.js";
import { calculateShares } from "../utils/expense-calculator.js";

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

    // 4. Ensure every participant belongs to the group.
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

    // 5. Save expense and its splits atomically.
    return prisma.$transaction(async (tx) => {
        const expense = await tx.expense.create({
            data: {
                description: data.description,
                totalAmount: data.totalAmount,
                splitType: data.splitType,
                groupId,
                paidById: data.paidById,
                createdById: creatorId,
                splits: {
                    create: shares,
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
                    splits: shares,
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

        const previousData = {
            description: existingExpense.description,
            totalAmount: existingExpense.totalAmount,
            splitType: existingExpense.splitType,
            paidById: existingExpense.paidById,
            splits: existingExpense.splits,
        };

        const updatedExpense = await tx.expense.update({
            where: { id: expenseId },
            data: {
                description: data.description,
                totalAmount: data.totalAmount,
                splitType: data.splitType,
                paidById: data.paidById,
                splits: {
                    deleteMany: {},
                    create: shares,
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
                    splits: shares,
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
        },
        include: {
            splits: true,
        },
    });

    const settlements = await prisma.settlement.findMany({
        where: { groupId },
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