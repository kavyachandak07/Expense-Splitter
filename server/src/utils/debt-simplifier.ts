export interface DebtBalance {
    user: {
        id: string;
        name: string;
    };
    netBalance: number;
}

export interface DebtSuggestion {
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

export function simplifyBalances(
    balances: DebtBalance[],
): DebtSuggestion[] {
    const creditors = balances
        .filter((entry) => entry.netBalance > 0)
        .map((entry) => ({
            user: entry.user,
            amount: entry.netBalance,
        }))
        .sort((a, b) => b.amount - a.amount);

    const debtors = balances
        .filter((entry) => entry.netBalance < 0)
        .map((entry) => ({
            user: entry.user,
            amount: -entry.netBalance,
        }))
        .sort((a, b) => b.amount - a.amount);

    const suggestions: DebtSuggestion[] = [];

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
            from: debtor.user,
            to: creditor.user,
            amount,
        });

        debtor.amount -= amount;
        creditor.amount -= amount;

        if (debtor.amount === 0) debtorIndex++;
        if (creditor.amount === 0) creditorIndex++;
    }

    return suggestions;
}