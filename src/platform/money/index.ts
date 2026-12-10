/**
 * Money is stored as integer minor units (paisa, cents) with an ISO 4217 code. Never floats in the database.
 * Amounts cross the server/client boundary as JS numbers (safe up to 9e15 minor units).
 */

import { CURRENCIES } from "./currencies";

export const DEFAULT_CURRENCY = "BDT";
export const COMMON_CURRENCIES = ["BDT", "USD", "EUR", "GBP", "INR", "AED", "SAR", "CAD", "AUD", "SGD", "MYR"] as const;

const digitsCache = new Map<string, number>();
export function currencyDigits(currency: string): number {
  let d = digitsCache.get(currency);
  if (d === undefined) {
    try {
      d = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      d = 2;
    }
    digitsCache.set(currency, d);
  }
  return d;
}

export function isCurrencyCode(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
    return true;
  } catch {
    return false;
  }
}

/** Every ISO currency the runtime knows, with a display name, common ones first. */
export function currencyOptions(): { code: string; name: string }[] {
  const names = new Map(CURRENCIES);
  const rest = CURRENCIES.map(([c]) => c).filter((c) => !(COMMON_CURRENCIES as readonly string[]).includes(c));
  return [...COMMON_CURRENCIES, ...rest].map((code) => ({ code, name: names.get(code) ?? code }));
}

export function toMinor(major: number, currency: string): number {
  return Math.round(major * 10 ** currencyDigits(currency));
}

export function toMajor(minor: number | bigint, currency: string): number {
  return Number(minor) / 10 ** currencyDigits(currency);
}

/** Parses "14,000" / "14000.50" typed by a person into minor units. Returns null when not a number. */
export function parseMoney(input: string, currency: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "").replace(/^[^\d.-]+/, "");
  if (!/^-?\d*(\.\d*)?$/.test(cleaned) || cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  return toMinor(Number(cleaned), currency);
}

export type MoneyDisplay = "code" | "symbol" | "none";

const symbolCache = new Map<string, string>();
/** "BDT" → "৳", "USD" → "$"; the code itself when the currency has no symbol of its own. */
export function currencySymbol(currency: string): string {
  let s = symbolCache.get(currency);
  if (s === undefined) {
    try {
      s =
        new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
          .formatToParts(0)
          .find((p) => p.type === "currency")?.value ?? currency;
    } catch {
      s = currency;
    }
    symbolCache.set(currency, s);
  }
  return s;
}

/**
 * 14000_00 BDT → "৳14,000" (symbol, the default), "BDT 14,000" (code) or "14,000" (none).
 * Decimals only appear when the amount has a fractional part, matching the paper quotation.
 */
export function formatMoney(minor: number | bigint, currency: string, display: MoneyDisplay = "symbol"): string {
  const digits = currencyDigits(currency);
  const major = Number(minor) / 10 ** digits;
  const fractional = Math.round(Math.abs(Number(minor))) % 10 ** digits !== 0;
  const num = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: fractional ? digits : 0,
    maximumFractionDigits: digits,
  }).format(major);
  if (display === "none") return num;
  if (display === "code") return `${currency} ${num}`;
  const sym = currencySymbol(currency);
  // A code standing in for a symbol ("TND") needs a space before the number.
  const symbol = /^[A-Z]{2,}$/.test(sym) ? `${sym} ` : sym;
  return major < 0 ? `-${symbol}${num.replace("-", "")}` : `${symbol}${num}`;
}

/** Sums amounts grouped by currency (reports never convert between currencies). */
export function sumByCurrency(rows: { currency: string; minor: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + r.minor);
  return m;
}
