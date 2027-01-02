import prisma from "../lib/prisma.js";
import { simplifyBalances } from "../utils/debt-simplifier.js";
import { calculateSettlementBalances } from "../utils/settlement-balances.js";

interface BalanceEntry {
    user: {
        id: string;
        name: string;
        email: string;
    };
    netBalance: number;
}

interface SettlementSuggestion {
    from: {
        id: string;
        name: string;
    };
    to: {
        id: string;
        name: string;
    };
    amount: number;
}

export async function simplifyDebts(
    groupId: string,
    userId: string,
): Promise<SettlementSuggestion[]> {
    // 1. Verify group membership.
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

    // 2. Fetch current group expenses.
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

    // 3. Initialize each member's net balance.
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

    const balances = new Map<string, BalanceEntry>(
        members.map((member) => [
            member.userId,
            {
                user: member.user,
                netBalance: 0,
            },
        ]),
    );

    // 4. Calculate paid and owed amounts.
    for (const expense of expenses) {
        const payer = balances.get(expense.paidById);

        if (payer) {
            payer.netBalance += expense.totalAmount;
        }

        for (const split of expense.splits) {
            const participant = balances.get(split.userId);

            if (participant) {
                participant.netBalance -= split.amount;
            }
        }
    }

    // 5. Apply previously recorded settlements.
    for (const settlement of settlements) {
        const payer = balances.get(settlement.paidById);
        const receiver = balances.get(settlement.receivedById);

        if (payer) {
            payer.netBalance += settlement.amount;
        }

        if (receiver) {
            receiver.netBalance -= settlement.amount;
        }
    }
    // 5. Generate optimized settlement suggestions.
    return simplifyBalances(
        Array.from(balances.values()).map((entry) => ({
            user: {
                id: entry.user.id,
                name: entry.user.name,
            },
            netBalance: entry.netBalance,
        })),
    );
}


export async function createSettlement(
    groupId: string,
    payerId: string,
    data: {
        receivedById: string;
        amount: number;
        note?: string;
    },
) {
    const settlement = await prisma.$transaction(async (tx) => {
        // 1. Lock this group's row so concurrent settlement
        // requests for this group are processed sequentially.
        await tx.$queryRaw`
            SELECT "id"
            FROM "Group"
            WHERE "id" = ${groupId}::uuid
            FOR UPDATE
        `;

        // 2. Verify that both users belong to the group.
        const memberships = await tx.groupMember.findMany({
            where: {
                groupId,
                userId: { in: [payerId, data.receivedById] },
            },
            select: { userId: true },
        });

        if (!memberships.some((m) => m.userId === payerId)) {
            throw new Error("You are not a member of this group");
        }

        if (!memberships.some((m) => m.userId === data.receivedById)) {
            throw new Error("Receiver must be a group member");
        }

        // 3. Prevent self-settlement and invalid amounts.
        if (payerId === data.receivedById) {
            throw new Error("You cannot settle a payment with yourself");
        }

        if (!Number.isInteger(data.amount) || data.amount <= 0) {
            throw new Error("Settlement amount must be positive paise");
        }

        // 4. Fetch balances and all existing settlement reservations.
        const [members, expenses, settlements] = await Promise.all([
            tx.groupMember.findMany({
                where: { groupId },
                select: { userId: true },
            }),
            tx.expense.findMany({
                where: {
                    groupId,
                    archivedAt: null,
                    status: "APPROVED",
                },
                include: { splits: true },
            }),
            tx.settlement.findMany({
                where: {
                    groupId,
                    status: {
                        in: ["CONFIRMED", "PENDING"],
                    },
                },
            }),
        ]);

        const balances = calculateSettlementBalances({
            memberIds: members.map((member) => member.userId),
            expenses,
            settlements,
        });

        // 7. Validate the remaining debt and available credit.
        const payerBalance = balances.get(payerId) ?? 0;
        const receiverBalance = balances.get(data.receivedById) ?? 0;

        if (payerBalance >= 0 || receiverBalance <= 0) {
            throw new Error("No outstanding debt exists between these users");
        }

        const maximumAllowed = Math.min(
            Math.abs(payerBalance),
            receiverBalance,
        );

        if (data.amount > maximumAllowed) {
            throw new Error(
                `Settlement exceeds the allowed amount of ${maximumAllowed} paise`,
            );
        }

        // 8. Create the pending request inside the same transaction.
        return tx.settlement.create({
            data: {
                groupId,
                paidById: payerId,
                receivedById: data.receivedById,
                recordedById: payerId,
                amount: data.amount,
                note: data.note,
            },
            include: {
                paidBy: {
                    select: { id: true, name: true },
                },
                receivedBy: {
                    select: { id: true, name: true, email: true },
                },
            },
        });
    });

    return settlement;
}

export async function getPendingSettlements(
    groupId: string,
    receiverId: string,
) {
    const membership = await prisma.groupMember.findUnique({
        where: {
            groupId_userId: {
                groupId,
                userId: receiverId,
            },
        },
    });

    if (!membership) {
        throw new Error("You are not a member of this group");
    }

    return prisma.settlement.findMany({
        where: {
            groupId,
            receivedById: receiverId,
            status: "PENDING",
        },
        orderBy: {
            createdAt: "desc",
        },
        include: {
            paidBy: {
                select: { id: true, name: true },
            },
            receivedBy: {
                select: { id: true, name: true },
            },
        },
    });
}


export async function decideSettlement(
    groupId: string,
    settlementId: string,
    receiverId: string,
    decision: "CONFIRMED" | "REJECTED",
) {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await prisma.$transaction(async (tx) => {
                // Serialize settlement decisions with settlement creation.
                await tx.$queryRaw`
                    SELECT "id"
                    FROM "Group"
                    WHERE "id" = ${groupId}::uuid
                    FOR UPDATE
                `;

                const settlement = await tx.settlement.findFirst({
                    where: {
                        id: settlementId,
                        groupId,
                    },
                });

                if (!settlement) {
                    throw new Error("Settlement request not found");
                }

                if (settlement.receivedById !== receiverId) {
                    throw new Error("Only the receiver can decide this request");
                }

                if (settlement.status !== "PENDING") {
                    throw new Error("Settlement request has already been processed");
                }

                const membership = await tx.groupMember.findUnique({
                    where: {
                        groupId_userId: {
                            groupId,
                            userId: receiverId,
                        },
                    },
                });

                if (!membership) {
                    throw new Error("You are not a member of this group");
                }

                if (decision === "CONFIRMED") {
                    const [members, expenses, settlements] = await Promise.all([
                        tx.groupMember.findMany({
                            where: { groupId },
                            select: { userId: true },
                        }),
                        tx.expense.findMany({
                            where: {
                                groupId,
                                archivedAt: null,
                                status: "APPROVED",
                            },
                            include: { splits: true },
                        }),
                        tx.settlement.findMany({
                            where: {
                                groupId,
                                OR: [
                                    { status: "CONFIRMED" },
                                    {
                                        status: "PENDING",
                                        id: { not: settlementId },
                                    },
                                ],
                            },
                        }),
                    ]);

                    const balances = calculateSettlementBalances({
                        memberIds: members.map((member) => member.userId),
                        expenses,
                        settlements,
                    });

                    const payerBalance =
                        balances.get(settlement.paidById) ?? 0;
                    const receiverBalance =
                        balances.get(settlement.receivedById) ?? 0;

                    const maximumAllowed = Math.min(
                        Math.max(0, -payerBalance),
                        Math.max(0, receiverBalance),
                    );

                    if (settlement.amount > maximumAllowed) {
                        throw new Error(
                            "Outstanding debt has changed; this request can no longer be confirmed",
                        );
                    }
                }

                const now = new Date();

                const updated = await tx.settlement.updateMany({
                    where: {
                        id: settlementId,
                        groupId,
                        receivedById: receiverId,
                        status: "PENDING",
                    },
                    data: {
                        status: decision,
                        settledAt:
                            decision === "CONFIRMED" ? now : null,
                    },
                });

                if (updated.count !== 1) {
                    throw new Error(
                        "Settlement request has already been processed",
                    );
                }

                return tx.settlement.findUniqueOrThrow({
                    where: { id: settlementId },
                    include: {
                        paidBy: {
                            select: { id: true, name: true },
                        },
                        receivedBy: {
                            select: { id: true, name: true },
                        },
                    },
                });
            }, {
                isolationLevel: "Serializable",
            });
        } catch (error) {
            const isSerializationConflict =
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                error.code === "P2034";

            if (!isSerializationConflict || attempt === maxAttempts) {
                throw error;
            }
        }
    }

    throw new Error("Settlement decision failed after multiple attempts");
}

export async function getPendingSettlementsForUser(receiverId: string) {
    return prisma.settlement.findMany({
        where: {
            receivedById: receiverId,
            status: "PENDING",
        },
        orderBy: {
            createdAt: "desc",
        },
        include: {
            paidBy: {
                select: { id: true, name: true },
            },
            receivedBy: {
                select: { id: true, name: true },
            },
        },
    });
}

export async function getSettlementHistory(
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

    return prisma.settlement.findMany({
        where: {
            groupId,
        },
        orderBy: {
            createdAt: "desc",
        },
        include: {
            paidBy: {
                select: { id: true, name: true },
            },
            receivedBy: {
                select: { id: true, name: true },
            },
        },
    });
}