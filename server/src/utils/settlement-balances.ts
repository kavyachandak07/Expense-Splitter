interface BalanceExpense {
    paidById: string;
    totalAmount: number;
    splits: {
        userId: string;
        amount: number;
    }[];
}

interface BalanceSettlement {
    paidById: string;
    receivedById: string;
    amount: number;
}

interface CalculateSettlementBalancesInput {
    memberIds: string[];
    expenses: BalanceExpense[];
    settlements: BalanceSettlement[];
}

export function calculateSettlementBalances({
    memberIds,
    expenses,
    settlements,
}: CalculateSettlementBalancesInput): Map<string, number> {
    const balances = new Map<string, number>(
        memberIds.map((memberId) => [memberId, 0]),
    );

    // Expenses increase the payer's balance and decrease
    // each participant's balance.
    for (const expense of expenses) {
        balances.set(
            expense.paidById,
            (balances.get(expense.paidById) ?? 0) +
                expense.totalAmount,
        );

        for (const split of expense.splits) {
            balances.set(
                split.userId,
                (balances.get(split.userId) ?? 0) -
                    split.amount,
            );
        }
    }

    // Settlements reduce the payer's debt and the receiver's credit.
    for (const settlement of settlements) {
        balances.set(
            settlement.paidById,
            (balances.get(settlement.paidById) ?? 0) +
                settlement.amount,
        );

        balances.set(
            settlement.receivedById,
            (balances.get(settlement.receivedById) ?? 0) -
                settlement.amount,
        );
    }

    return balances;
}