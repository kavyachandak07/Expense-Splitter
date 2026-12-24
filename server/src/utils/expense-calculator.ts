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

export function calculateShares(data: CreateExpenseInput) {
    const { totalAmount, splitType, splits } = data;
    if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
        throw new Error("Total amount must be a positive safe integer");
    }

    if (splits.length === 0) {
        throw new Error("At least one participant is required");
    }

    if (
        splits.some(
            (split) =>
                split.amount !== undefined &&
                (!Number.isSafeInteger(split.amount) || split.amount < 0),
        )
    ) {
        throw new Error("Split amounts must be non-negative safe integers");
    }

    if (
        splits.some(
            (split) =>
                split.percentageBps !== undefined &&
                (!Number.isSafeInteger(split.percentageBps) ||
                    split.percentageBps < 0 ||
                    split.percentageBps > 10000),
        )
    ) {
        throw new Error("Percentages must be between 0 and 10000 basis points");
    }

    if (
        splitType === "PERCENTAGE" &&
        !Number.isSafeInteger(totalAmount * 10000)
    ) {
        throw new Error("Total amount is too large for percentage calculations");
    }

    if (new Set(splits.map((split) => split.userId)).size !== splits.length) {
        throw new Error("Duplicate participants are not allowed");
    }

    if (splitType === "EQUAL") {
        const baseShare = Math.floor(totalAmount / splits.length);
        const remainder = totalAmount % splits.length;

        return splits.map((split, index) => ({
            userId: split.userId,
            amount: baseShare + (index < remainder ? 1 : 0),
            percentageBps: null,
        }));
    }

    if (splitType === "EXACT") {
        if (splits.some((split) => split.amount === undefined)) {
            throw new Error("Each participant must have an exact amount");
        }

        const totalSplit = splits.reduce(
            (sum, split) => sum + split.amount!,
            0,
        );

        if (totalSplit !== totalAmount) {
            throw new Error("Exact amounts must equal the total expense");
        }

        return splits.map((split) => ({
            userId: split.userId,
            amount: split.amount!,
            percentageBps: null,
        }));
    }

    if (splits.some((split) => split.percentageBps === undefined)) {
        throw new Error("Each participant must have a percentage");
    }

    const totalPercentage = splits.reduce(
        (sum, split) => sum + split.percentageBps!,
        0,
    );

    if (totalPercentage !== 10000) {
        throw new Error("Percentages must add up to 100%");
    }

    const calculated = splits.map((split) => {
        const numerator = totalAmount * split.percentageBps!;
        const amount = Math.floor(numerator / 10000);

        return {
            userId: split.userId,
            amount,
            remainder: numerator % 10000,
            percentageBps: split.percentageBps!,
        };
    });

    let remaining =
        totalAmount - calculated.reduce((sum, split) => sum + split.amount, 0);

    const ranked = [...calculated].sort(
        (a, b) => b.remainder - a.remainder,
    );

    for (let i = 0; i < remaining; i++) {
        ranked[i].amount += 1;
    }

    const amounts = new Map(
        ranked.map((split) => [split.userId, split.amount]),
    );

    return calculated.map((split) => ({
        userId: split.userId,
        amount: amounts.get(split.userId)!,
        percentageBps: split.percentageBps,
    }));
}