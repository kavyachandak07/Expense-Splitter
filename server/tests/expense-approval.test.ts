import { describe, expect, it } from "vitest";
import { buildExpenseApprovalPlan } from "../src/utils/expense-approval.js";

describe("buildExpenseApprovalPlan", () => {
    it("auto-approves the creator and leaves other members pending", () => {
        const result = buildExpenseApprovalPlan(
            [
                { userId: "user1", amount: 5000 },
                { userId: "user2", amount: 3000 },
                { userId: "user3", amount: 2000 },
            ],
            "user1",
        );

        expect(result.approvals).toEqual([
            { userId: "user1", status: "APPROVED" },
            { userId: "user2", status: "PENDING" },
            { userId: "user3", status: "PENDING" },
        ]);

        expect(result.expenseStatus).toBe("PENDING_APPROVAL");
    });

    it("ignores participants with zero shares", () => {
        const result = buildExpenseApprovalPlan(
            [
                { userId: "user1", amount: 5000 },
                { userId: "user2", amount: 5000 },
                { userId: "user3", amount: 0 },
            ],
            "user1",
        );

        expect(result.approvals).toEqual([
            { userId: "user1", status: "APPROVED" },
            { userId: "user2", status: "PENDING" },
        ]);
    });

    it("approves the expense when the creator is the only eligible participant", () => {
        const result = buildExpenseApprovalPlan(
            [
                { userId: "user1", amount: 10000 },
                { userId: "user2", amount: 0 },
            ],
            "user1",
        );

        expect(result.expenseStatus).toBe("APPROVED");
        expect(result.approvals).toEqual([
            { userId: "user1", status: "APPROVED" },
        ]);
    });

    it("does not auto-approve another participant when creator has zero share", () => {
        const result = buildExpenseApprovalPlan(
            [
                { userId: "user1", amount: 0 },
                { userId: "user2", amount: 10000 },
            ],
            "user1",
        );

        expect(result.approvals).toEqual([
            { userId: "user2", status: "PENDING" },
        ]);

        expect(result.expenseStatus).toBe("PENDING_APPROVAL");
    });
});