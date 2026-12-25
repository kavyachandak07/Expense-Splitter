/** Bill scan: backend/app/routers/bill_scan.py. */

import { apiRequest } from "./client";
import type { Features, ScannedBill } from "./types";

export function getFeatures(): Promise<Features> {
  return apiRequest<Features>("/features");
}

/** Sends the photo and gets the bill back. Takes a few seconds, and saves nothing. */
export function scanBill(groupId: number, photo: Blob): Promise<ScannedBill> {
  return apiRequest<ScannedBill>(`/groups/${groupId}/bill-scan`, {
    method: "POST",
    upload: { name: "photo", file: photo },
  });
}
