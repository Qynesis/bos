import { TZDate } from "@date-fns/tz";
import { format as fmt } from "date-fns";

export const APP_TZ = "Asia/Dhaka";

export function yearIn(date: Date, tz = APP_TZ): number {
  return new TZDate(date, tz).getFullYear();
}

/** Today's calendar date in Dhaka as YYYY-MM-DD. */
export function todayISO(tz = APP_TZ): string {
  return fmt(new TZDate(new Date(), tz), "yyyy-MM-dd");
}

/** A date-only value (stored as @db.Date) from YYYY-MM-DD, at UTC midnight. */
export function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** Calendar arithmetic on YYYY-MM-DD strings. */
export function addDays(isoDate: string, days: number): string {
  return new Date(dateOnly(isoDate).getTime() + days * 86400_000).toISOString().slice(0, 10);
}

/** Monday of the week containing `isoDate`. */
export function weekStart(isoDate: string): string {
  const dow = (dateOnly(isoDate).getUTCDay() + 6) % 7;
  return addDays(isoDate, -dow);
}

export function toISODate(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/**
 * Date-only values (@db.Date, "YYYY-MM-DD") are calendar dates stored at UTC midnight: format them in UTC.
 * Timestamps are moments: format them in Dhaka time, so "today" matches the office calendar.
 */
function toDateAndZone(d: Date | string): { date: Date; timeZone: string } {
  if (typeof d === "string" && d.length === 10) return { date: new Date(`${d}T00:00:00Z`), timeZone: "UTC" };
  const date = typeof d === "string" ? new Date(d) : d;
  const isDateOnly = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
  return { date, timeZone: isDateOnly ? "UTC" : APP_TZ };
}

/** "21 November 2026" — the long form used on documents. */
export function longDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const { date, timeZone } = toDateAndZone(d);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone }).format(date);
}

/** "21 Nov 2026" for lists. */
export function shortDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const { date, timeZone } = toDateAndZone(d);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone }).format(date);
}

/** "7 Dec, 14:05" in Dhaka time. */
export function dateTime(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: APP_TZ }).format(date);
}

/** Dhaka calendar date (YYYY-MM-DD) of a moment. */
export function dhakaISO(d: Date): string {
  return fmt(new TZDate(d, APP_TZ), "yyyy-MM-dd");
}

export function relativeTime(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const s = Math.round((date.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const abs = Math.abs(s);
  if (abs < 60) return rtf.format(s, "second");
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(s / 86400), "day");
  return shortDate(date);
}

/** Days from today (Dhaka) to the date; negative when past. */
export function daysUntil(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  const target = typeof d === "string" ? dateOnly(d.slice(0, 10)) : d;
  const today = dateOnly(todayISO());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}
