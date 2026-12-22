/** Balances and payments: backend/app/routers/balances.py and settlements.py. */

import { apiRequest } from "./client";
import type { Balances, Settlement, SettlementInput } from "./types";

export function getBalances(groupId: number): Promise<Balances> {
  return apiRequest<Balances>(`/groups/${groupId}/balances`);
}

/** Newest first. */
export function listSettlements(groupId: number): Promise<Settlement[]> {
  return apiRequest<Settlement[]>(`/groups/${groupId}/settlements`);
}

/** Writes down a payment made outside the app. No money moves. */
export function recordSettlement(groupId: number, input: SettlementInput): Promise<Settlement> {
  return apiRequest<Settlement>(`/groups/${groupId}/settlements`, { method: "POST", json: input });
}

export function undoSettlement(groupId: number, settlementId: number): Promise<void> {
  return apiRequest<void>(`/groups/${groupId}/settlements/${settlementId}`, { method: "DELETE" });
}
