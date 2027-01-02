import { api, ApiError, getAccessToken, refreshSession } from "./http";
import { EXPENSE_PATHS as P } from "./contract";

const qs = (params) => {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && u.set(k, v));
  const s = u.toString();
  return s ? `?${s}` : "";
};

export const listExpenses = (groupId, params) => api(`${P.expenses(groupId)}${qs(params)}`);
export const createExpense = (groupId, body) => api(P.expenses(groupId), { method: "POST", body });
export const updateExpense = (groupId, id, body) => api(P.expense(groupId, id), { method: "PATCH", body });
export const deleteExpense = (groupId, id) => api(P.expense(groupId, id), { method: "DELETE" });

export const getBalances = (groupId) => api(P.balances(groupId));
export const getSummary = (groupId) => api(P.summary(groupId));

export const getSettlePlan = (groupId) => api(P.settlePlan(groupId));
export const listSettlements = (groupId, params = { limit: 50 }) => api(`${P.settlements(groupId)}${qs(params)}`);
export const recordSettlement = (groupId, body) => api(P.settlements(groupId), { method: "POST", body });
export const deleteSettlement = (groupId, id) => api(P.settlement(groupId, id), { method: "DELETE" });

export const getUpiLinks = (groupId) => api(P.upiLinks(groupId));
export const getMyUpi = () => api(P.myUpi);
export const saveMyUpi = (upiId) => api(P.myUpi, { method: "PUT", body: { upiId } });
export const removeMyUpi = () => api(P.myUpi, { method: "DELETE" });

const BASE = `${import.meta.env.VITE_API_URL || ""}/api`;

export const confirmSettlement = (groupId, id) => api(`${P.settlement(groupId, id)}/confirm`, { method: "POST" });
export const rejectSettlement = (groupId, id, reason) => api(`${P.settlement(groupId, id)}/reject`, { method: "POST", body: { reason: reason || null } });
export const cancelSettlement = (groupId, id) => api(`${P.settlement(groupId, id)}/cancel`, { method: "POST" });

export async function downloadCsv(groupId, type) {
  const go = () =>
    fetch(`${BASE}${P.exportCsv(groupId, type)}`, {
      credentials: "include",
      headers: { Authorization: `Bearer ${getAccessToken()}` },
    });

  let res;
  try {
    res = await go();
    if (res.status === 401) {
      await refreshSession();
      res = await go();
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error || "Could not download the file.", data);
  }

  const blob = await res.blob();
  const name = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `${type}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}