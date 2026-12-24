import { describe, expect, it } from "vitest";
import { calculateShares } from "../src/utils/expense-calculator.js";
describe("calculateShares", () => {
    it("should distribute equal splits including leftover paise", () => {
        const result = calculateShares({
            description: "Test",
            totalAmount: 10000,
            paidById: "user1",
            splitType: "EQUAL",
            splits: [
                { userId: "user1" },
                { userId: "user2" },
                { userId: "user3" },
            ],
        });

        expect(result.map((split) => split.amount)).toEqual([3334, 3333, 3333]);
    });

    it("should calculate exact splits correctly", () => {
        const result = calculateShares({
            description: "Test",
            totalAmount: 10000,
            paidById: "user1",
            splitType: "EXACT",
            splits: [
                { userId: "user1", amount: 5000 },
                { userId: "user2", amount: 3000 },
                { userId: "user3", amount: 2000 },
            ],
        });

        expect(result.map((split) => split.amount)).toEqual([5000, 3000, 2000]);
    });

    it("should distribute percentage rounding remainder correctly", () => {
        const result = calculateShares({
            description: "Test",
            totalAmount: 100,
            paidById: "user1",
            splitType: "PERCENTAGE",
            splits: [
                { userId: "user1", percentageBps: 3333 },
                { userId: "user2", percentageBps: 3333 },
                { userId: "user3", percentageBps: 3334 },
            ],
        });

        expect(result.map((split) => split.amount)).toEqual([33, 33, 34]);
    });

    it("should reject duplicate participants", () => {
        expect(() =>
            calculateShares({
                description: "Test",
                totalAmount: 100,
                paidById: "user1",
                splitType: "EQUAL",
                splits: [{ userId: "user1" }, { userId: "user1" }],
            }),
        ).toThrow("Duplicate participants are not allowed");
    });

    it("should reject exact splits with an incorrect total", () => {
        expect(() =>
            calculateShares({
                description: "Test",
                totalAmount: 10000,
                paidById: "user1",
                splitType: "EXACT",
                splits: [
                    { userId: "user1", amount: 4000 },
                    { userId: "user2", amount: 5000 },
                ],
            }),
        ).toThrow("Exact amounts must equal the total expense");
    });

    it("should reject percentages that do not total 100%", () => {
        expect(() =>
            calculateShares({
                description: "Test",
                totalAmount: 10000,
                paidById: "user1",
                splitType: "PERCENTAGE",
                splits: [
                    { userId: "user1", percentageBps: 5000 },
                    { userId: "user2", percentageBps: 4000 },
                ],
            }),
        ).toThrow("Percentages must add up to 100%");
    });

    it("rejects zero or negative total amounts", () => {
        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 0,
                splitType: "EQUAL",
                splits: [{ userId: "user-1" }],
            }),
        ).toThrow();

        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: -100,
                splitType: "EQUAL",
                splits: [{ userId: "user-1" }],
            }),
        ).toThrow();
    });

    it("rejects an empty participant list", () => {
        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 100,
                splitType: "EQUAL",
                splits: [],
            }),
        ).toThrow();
    });

    it("rejects invalid split amounts", () => {
        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 100,
                splitType: "EXACT",
                splits: [{ userId: "user-1", amount: -10 }],
            }),
        ).toThrow();

        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 100,
                splitType: "EXACT",
                splits: [{ userId: "user-1", amount: 10.5 }],
            }),
        ).toThrow();
    });

    it("rejects percentages outside the valid range", () => {
        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 100,
                splitType: "PERCENTAGE",
                splits: [{ userId: "user-1", percentageBps: 10001 }],
            }),
        ).toThrow();

        expect(() =>
            calculateShares({
                description: "Validation test",
                paidById: "user-1",
                totalAmount: 100,
                splitType: "PERCENTAGE",
                splits: [{ userId: "user-1", percentageBps: -1 }],
            }),
        ).toThrow();
    });

    it("rejects unsafe amounts in percentage calculations", () => {
        expect(() =>
            calculateShares({
                description: "Overflow test",
                paidById: "user-1",
                totalAmount: Number.MAX_SAFE_INTEGER,
                splitType: "PERCENTAGE",
                splits: [{ userId: "user-1", percentageBps: 10000 }],
            }),
        ).toThrow("Total amount is too large for percentage calculations");
    });
});