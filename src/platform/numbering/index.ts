import "server-only";
import type { Tx } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { yearIn } from "@/platform/lib/dates";

import type { SequenceKey } from "./defaults";
export { DEFAULT_SEQUENCES, type SequenceKey } from "./defaults";

export function formatSequence(format: string, value: number, padding: number, date = new Date()): string {
  return format.replaceAll("{YYYY}", String(yearIn(date))).replaceAll("{N}", String(value).padStart(padding, "0"));
}

/**
 * Takes the next number atomically. The UPDATE row-locks the sequence until the transaction commits, so concurrent
 * issues get distinct numbers, and a rolled-back transaction releases its number (no gaps from failures).
 */
export async function nextNumber(tx: Tx, key: SequenceKey, date = new Date()): Promise<string> {
  const rows = await tx.$queryRaw<{ value: number; format: string; padding: number }[]>`
    UPDATE sequences SET next_value = next_value + 1, updated_at = now()
    WHERE key = ${key}
    RETURNING next_value - 1 AS value, format, padding`;
  const row = rows[0];
  if (!row) throw new AppError(`Numbering for ${key.toLowerCase()} is not set up. Run the seed.`, "CONFLICT");
  return formatSequence(row.format, Number(row.value), row.padding, date);
}
