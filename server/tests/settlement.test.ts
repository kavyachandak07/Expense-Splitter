import { describe, expect, it } from "vitest";
import { simplifyBalances } from "../src/utils/debt-simplifier.js";
import { calculateSettlementBalances } from "../src/utils/settlement-balances.js";

describe("simplifyBalances", () => {
    it("should reduce three debts to two transfers", () => {
        const result = simplifyBalances([
            { user: { id: "A", name: "A" }, netBalance: -700 },
            { user: { id: "B", name: "B" }, netBalance: -300 },
            { user: { id: "C", name: "C" }, netBalance: 1000 },
        ]);

        expect(result).toHaveLength(2);
        expect(result.map((item) => item.amount)).toEqual([700, 300]);
    });

    it("should match the largest debtor with the largest creditor first", () => {
        const result = simplifyBalances([
            { user: { id: "A", name: "A" }, netBalance: -500 },
            { user: { id: "B", name: "B" }, netBalance: -500 },
            { user: { id: "C", name: "C" }, netBalance: 500 },
            { user: { id: "D", name: "D" }, netBalance: 500 },
        ]);

        expect(result).toHaveLength(2);
        expect(result[0]).toMatchObject({
            from: { id: "A" },
            to: { id: "C" },
            amount: 500,
        });
        expect(result[1]).toMatchObject({
            from: { id: "B" },
            to: { id: "D" },
            amount: 500,
        });
    });

    it("should return no suggestions when all balances are zero", () => {
        const result = simplifyBalances([
            { user: { id: "A", name: "A" }, netBalance: 0 },
            { user: { id: "B", name: "B" }, netBalance: 0 },
        ]);

        expect(result).toEqual([]);
    });

    it("should preserve the total amount owed and received", () => {
        const result = simplifyBalances([
            { user: { id: "A", name: "A" }, netBalance: -800 },
            { user: { id: "B", name: "B" }, netBalance: -200 },
            { user: { id: "C", name: "C" }, netBalance: 600 },
            { user: { id: "D", name: "D" }, netBalance: 400 },
        ]);

        expect(result.reduce((sum, item) => sum + item.amount, 0)).toBe(1000);
        expect(result.every((item) => item.amount > 0)).toBe(true);
    });
});

describe("calculateSettlementBalances", () => {
    it("should calculate balances from expenses correctly", () => {
        const balances = calculateSettlementBalances({
            memberIds: ["A", "B", "C"],
            expenses: [
                {
                    paidById: "A",
                    totalAmount: 900,
                    splits: [
                        { userId: "A", amount: 300 },
                        { userId: "B", amount: 300 },
                        { userId: "C", amount: 300 },
                    ],
                },
            ],
            settlements: [],
        });

        expect(balances.get("A")).toBe(600);
        expect(balances.get("B")).toBe(-300);
        expect(balances.get("C")).toBe(-300);
    });
    it("should reduce outstanding debt when a settlement is applied", () => {
        const balances = calculateSettlementBalances({
            memberIds: ["A", "B"],
            expenses: [
                {
                    paidById: "A",
                    totalAmount: 1000,
                    splits: [
                        { userId: "A", amount: 500 },
                        { userId: "B", amount: 500 },
                    ],
                },
            ],
            settlements: [
                {
                    paidById: "B",
                    receivedById: "A",
                    amount: 200,
                },
            ],
        });

        expect(balances.get("A")).toBe(300);
        expect(balances.get("B")).toBe(-300);
    });
    it("should include pending settlement reservations when provided", () => {
        const balances = calculateSettlementBalances({
            memberIds: ["A", "B"],
            expenses: [
                {
                    paidById: "A",
                    totalAmount: 1000,
                    splits: [
                        { userId: "A", amount: 500 },
                        { userId: "B", amount: 500 },
                    ],
                },
            ],
            settlements: [
                {
                    paidById: "B",
                    receivedById: "A",
                    amount: 300,
                },
            ],
        });

        expect(balances.get("A")).toBe(200);
        expect(balances.get("B")).toBe(-200);
        expect(
            Array.from(balances.values()).reduce((sum, value) => sum + value, 0),
        ).toBe(0);
    });

    it("should account for multiple pending reservations without overcounting", () => {
        const balances = calculateSettlementBalances({
            memberIds: ["A", "B"],
            expenses: [
                {
                    paidById: "A",
                    totalAmount: 1000,
                    splits: [
                        { userId: "A", amount: 500 },
                        { userId: "B", amount: 500 },
                    ],
                },
            ],
            settlements: [
                {
                    paidById: "B",
                    receivedById: "A",
                    amount: 300,
                },
                {
                    paidById: "B",
                    receivedById: "A",
                    amount: 200,
                },
            ],
        });

        expect(balances.get("A")).toBe(0);
        expect(balances.get("B")).toBe(0);
        expect(
            Array.from(balances.values()).reduce((sum, value) => sum + value, 0),
        ).toBe(0);
    });
});
