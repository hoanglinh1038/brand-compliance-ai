/**
 * Date formatting with an explicit time zone. Server components render on Vercel in UTC, so without a zone every
 * timestamp would be shifted. APP_TIMEZONE overrides the default (e.g. "Asia/Singapore" for the client's office).
 */
const TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";

type DateInput = string | number | Date | null | undefined;

function toDate(d: DateInput): Date | null {
  if (d === null || d === undefined || d === "") return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 20 Dec 2026 */
export function formatDate(d: DateInput, empty = "—"): string {
  const date = toDate(d);
  return date ? date.toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }) : empty;
}

/** 20 Dec 2026, 18:06 */
export function formatDateTime(d: DateInput, empty = "—"): string {
  const date = toDate(d);
  return date
    ? date.toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    : empty;
}

/** 18:06:53 */
export function formatTime(d: DateInput, empty = "—"): string {
  const date = toDate(d);
  return date ? date.toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false }) : empty;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-GB");
}
