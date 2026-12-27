/** Groups: one function per endpoint in backend/app/routers/groups.py. */

import { apiFile, apiRequest } from "./client";
import type { Activity, GroupDetail, GroupSummary } from "./types";

export function listGroups(): Promise<GroupSummary[]> {
  return apiRequest<GroupSummary[]>("/groups");
}

export function createGroup(name: string): Promise<GroupDetail> {
  return apiRequest<GroupDetail>("/groups", { method: "POST", json: { name } });
}

export function getGroup(groupId: number): Promise<GroupDetail> {
  return apiRequest<GroupDetail>(`/groups/${groupId}`);
}

/** Adds someone who already has an account. Returns the group with its new member list. */
export function addMember(groupId: number, email: string): Promise<GroupDetail> {
  return apiRequest<GroupDetail>(`/groups/${groupId}/members`, { method: "POST", json: { email } });
}

/** Only with a balance of ₹0. */
export function leaveGroup(groupId: number): Promise<void> {
  return apiRequest<void>(`/groups/${groupId}/members/me`, { method: "DELETE" });
}

/** Only for the creator, and only once everybody is settled up. */
export function deleteGroup(groupId: number): Promise<void> {
  return apiRequest<void>(`/groups/${groupId}`, { method: "DELETE" });
}

/** Newest first. */
export function listActivity(groupId: number, limit: number): Promise<Activity[]> {
  return apiRequest<Activity[]>(`/groups/${groupId}/activity?limit=${limit}`);
}

/** Every expense and payment as a table for a spreadsheet. */
export function downloadLedger(groupId: number): Promise<Blob> {
  return apiFile(`/groups/${groupId}/export.csv`);
}
