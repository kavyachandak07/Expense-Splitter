import prisma from "../lib/prisma.js";

interface CreateGroupInput {
    name: string;
    description?: string;
}

export async function createGroup(
    userId: string,
    data: CreateGroupInput,
) {
    return prisma.group.create({
        data: {
            name: data.name,
            description: data.description,
            createdById: userId,
            members: {
                create: {
                    userId,
                    role: "ADMIN",
                },
            },
        },
        include: {
            members: {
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

export async function getUserGroups(userId: string) {
    return prisma.group.findMany({
        where: {
            members: {
                some: {
                    userId,
                },
            },
        },
        include: {
            members: {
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
            _count: {
                select: {
                    expenses: true,
                },
            },
        },
        orderBy: {
            createdAt: "desc",
        },
    });
}

export async function getGroupById(
    groupId: string,
    userId: string,
) {
    return prisma.group.findFirst({
        where: {
            id: groupId,
            members: {
                some: {
                    userId,
                },
            },
        },
        include: {
            members: {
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
            expenses: {
                orderBy: {
                    createdAt: "desc",
                },
            },
        },
    });
}

export async function addGroupMember(
    groupId: string,
    requesterId: string,
    email: string,
) {
    return prisma.$transaction(async (tx) => {
        // Lock the group before checking permissions or changing membership.
        await tx.$queryRaw`
      SELECT "id"
      FROM "Group"
      WHERE "id" = ${groupId}::uuid
      FOR UPDATE
    `;

        // 1. Verify that the requester is still an ADMIN.
        const requesterMembership = await tx.groupMember.findUnique({
            where: {
                groupId_userId: {
                    groupId,
                    userId: requesterId,
                },
            },
        });

        if (!requesterMembership || requesterMembership.role !== "ADMIN") {
            throw new Error("Only group admins can add members");
        }

        // 2. Find the user by email.
        const user = await tx.user.findUnique({
            where: { email },
        });

        if (!user || !user.emailVerifiedAt) {
            throw new Error("Verified user not found");
        }

        // 3. Add the user to the group.
        return tx.groupMember.create({
            data: {
                groupId,
                userId: user.id,
                role: "MEMBER",
            },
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
    });
}

export async function leaveGroup(groupId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
            SELECT "id"
            FROM "Group"
            WHERE "id" = ${groupId}::uuid
            FOR UPDATE
        `;

        const membership = await tx.groupMember.findUnique({
            where: {
                groupId_userId: { groupId, userId },
            },
        });

        if (!membership) {
            throw new Error("You are not a member of this group");
        }

        const [expenses, settlements, pendingSettlements] = await Promise.all([
            tx.expense.findMany({
                where: {
                    groupId,
                    status: "APPROVED",
                    archivedAt: null,
                },
                include: { splits: true },
            }),
            tx.settlement.findMany({
                where: { groupId, status: "CONFIRMED" },
            }),
            tx.settlement.findMany({
                where: {
                    groupId,
                    status: "PENDING",
                    OR: [
                        { paidById: userId },
                        { receivedById: userId },
                    ],
                },
            }),
        ]);

        if (pendingSettlements.length > 0) {
            throw new Error("Resolve your pending settlements before leaving");
        }

        let balance = 0;

        for (const expense of expenses) {
            if (expense.paidById === userId) {
                balance += expense.totalAmount;
            }

            for (const split of expense.splits) {
                if (split.userId === userId) {
                    balance -= split.amount;
                }
            }
        }

        for (const settlement of settlements) {
            if (settlement.paidById === userId) {
                balance += settlement.amount;
            }

            if (settlement.receivedById === userId) {
                balance -= settlement.amount;
            }
        }

        if (balance !== 0) {
            throw new Error("You can leave only when your group balance is zero");
        }

        await tx.groupMember.delete({
            where: {
                groupId_userId: { groupId, userId },
            },
        });

        return { message: "You left the group successfully" };
    }, {
        isolationLevel: "Serializable",
    });
}