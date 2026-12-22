/** Expenses: one function per endpoint in backend/app/routers/expenses.py. */

import { apiRequest } from "./client";
import type { Expense, ExpenseInput } from "./types";

/** Newest first. */
export function listExpenses(groupId: number): Promise<Expense[]> {
  return apiRequest<Expense[]>(`/groups/${groupId}/expenses`);
}

export function addExpense(groupId: number, input: ExpenseInput): Promise<Expense> {
  return apiRequest<Expense>(`/groups/${groupId}/expenses`, { method: "POST", json: input });
}

/** Replaces the whole expense, and the server works out every share again. */
export function editExpense(groupId: number, expenseId: number, input: ExpenseInput): Promise<Expense> {
  return apiRequest<Expense>(`/groups/${groupId}/expenses/${expenseId}`, { method: "PUT", json: input });
}

export function deleteExpense(groupId: number, expenseId: number): Promise<void> {
  return apiRequest<void>(`/groups/${groupId}/expenses/${expenseId}`, { method: "DELETE" });
}
