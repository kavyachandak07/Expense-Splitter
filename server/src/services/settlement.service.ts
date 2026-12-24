import prisma from "../lib/prisma.js";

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
        },
        include: {
            splits: true,
        },
    });

    const settlements = await prisma.settlement.findMany({
        where: { groupId },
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
    // 5. Separate creditors and debtors.
    const creditors = Array.from(balances.values())
        .filter((entry) => entry.netBalance > 0)
        .map((entry) => ({
            user: entry.user,
            amount: entry.netBalance,
        }));

    const debtors = Array.from(balances.values())
        .filter((entry) => entry.netBalance < 0)
        .map((entry) => ({
            user: entry.user,
            amount: -entry.netBalance,
        }));

    // 6. Match debtors with creditors.
    const suggestions: SettlementSuggestion[] = [];

    let debtorIndex = 0;
    let creditorIndex = 0;

    while (
        debtorIndex < debtors.length &&
        creditorIndex < creditors.length
    ) {
        const debtor = debtors[debtorIndex];
        const creditor = creditors[creditorIndex];

        const amount = Math.min(debtor.amount, creditor.amount);

        suggestions.push({
            from: {
                id: debtor.user.id,
                name: debtor.user.name,
            },
            to: {
                id: creditor.user.id,
                name: creditor.user.name,
            },
            amount,
        });

        debtor.amount -= amount;
        creditor.amount -= amount;

        if (debtor.amount === 0) {
            debtorIndex++;
        }

        if (creditor.amount === 0) {
            creditorIndex++;
        }
    }

    return suggestions;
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
  // 1. Verify that both users belong to the group.
  const memberships = await prisma.groupMember.findMany({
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

  // 2. Prevent self-settlement.
  if (payerId === data.receivedById) {
    throw new Error("You cannot settle a payment with yourself");
  }

  // 3. Calculate current net balances.
  const [members, expenses, settlements] = await Promise.all([
    prisma.groupMember.findMany({
      where: { groupId },
      select: { userId: true },
    }),
    prisma.expense.findMany({
      where: { groupId, archivedAt: null },
      include: { splits: true },
    }),
    prisma.settlement.findMany({
      where: { groupId },
    }),
  ]);

  const balances = new Map<string, number>(
    members.map((member) => [member.userId, 0]),
  );

  for (const expense of expenses) {
    balances.set(
      expense.paidById,
      (balances.get(expense.paidById) ?? 0) + expense.totalAmount,
    );

    for (const split of expense.splits) {
      balances.set(
        split.userId,
        (balances.get(split.userId) ?? 0) - split.amount,
      );
    }
  }

  for (const settlement of settlements) {
    balances.set(
      settlement.paidById,
      (balances.get(settlement.paidById) ?? 0) + settlement.amount,
    );

    balances.set(
      settlement.receivedById,
      (balances.get(settlement.receivedById) ?? 0) - settlement.amount,
    );
  }

  // 4. Ensure the payer owes money and the receiver is owed money.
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

  // 5. Record the validated settlement.
  return prisma.settlement.create({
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
        select: { id: true, name: true },
      },
    },
  });
}
