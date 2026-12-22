/** "2026-12-19T14:30:00Z" → "19 Dec", in the time zone of the person looking at it. */
export function shortDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
