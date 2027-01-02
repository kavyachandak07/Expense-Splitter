type ExpenseShare = {
    userId: string;
    amount: number;
};

type ApprovalStatus = "PENDING" | "APPROVED";

export function buildExpenseApprovalPlan(
    splits: ExpenseShare[],
    creatorId: string,
) {
    // Only users with a positive financial share must approve.
    const approvals = splits
        .filter((split) => split.amount > 0)
        .map((split) => ({
            userId: split.userId,
            status: (
                split.userId === creatorId ? "APPROVED" : "PENDING"
            ) as ApprovalStatus,
        }));

    // If nobody is pending, the expense is immediately approved.
    const expenseStatus: "APPROVED" | "PENDING_APPROVAL" = approvals.every(
        (approval) => approval.status === "APPROVED",
    )
        ? "APPROVED"
        : "PENDING_APPROVAL";

    return {
        approvals,
        expenseStatus,
    };
}