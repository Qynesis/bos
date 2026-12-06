import "server-only";
import { createHash } from "node:crypto";
import type { Tx } from "@/platform/db";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";

export const GENESIS_HASH = "0".repeat(64);

export type LedgerWrite = {
  kind: "INCOME" | "EXPENSE" | "ADJUSTMENT" | "REVERSAL";
  direction: "IN" | "OUT";
  amountMinor: bigint;
  currency: string;
  categoryId: string;
  occurredOn: Date;
  projectId?: string | null;
  clientId?: string | null;
  employeeId?: string | null;
  documentId?: string | null;
  method?: string | null;
  reference?: string | null;
  description: string;
  reason?: string | null;
  reversesEntryId?: string | null;
  correctsEntryId?: string | null;
  createdById: string;
};

/** The fields the hash covers, in a fixed order (docs/05-finance-ledger.md). */
export function canonical(e: LedgerWrite & { entryNo?: number }): string {
  return JSON.stringify([
    e.kind,
    e.direction,
    e.amountMinor.toString(),
    e.currency,
    e.categoryId,
    e.occurredOn.toISOString().slice(0, 10),
    e.projectId ?? null,
    e.clientId ?? null,
    e.employeeId ?? null,
    e.documentId ?? null,
    e.method ?? null,
    e.reference ?? null,
    e.description,
    e.reason ?? null,
    e.reversesEntryId ?? null,
    e.correctsEntryId ?? null,
    e.createdById,
  ]);
}

export function chainHash(prevHash: string, e: LedgerWrite): string {
  return createHash("sha256").update(`${prevHash}|${canonical(e)}`).digest("hex");
}

/**
 * Appends one entry to the ledger inside the caller's transaction. An advisory lock serialises writers so the
 * hash chain has a single order; it is released when the transaction ends.
 */
export async function appendLedgerEntry(tx: Tx, e: LedgerWrite) {
  if (e.amountMinor <= 0n) throw new AppError("Enter an amount greater than zero.", "INVALID", { amount: "Enter an amount greater than zero." });
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bos_ledger'))`;
  const last = await tx.ledgerEntry.findFirst({ orderBy: { entryNo: "desc" }, select: { hash: true } });
  const prevHash = last?.hash ?? GENESIS_HASH;
  return tx.ledgerEntry.create({ data: { ...e, prevHash, hash: chainHash(prevHash, e) } });
}

export async function categoryIdByKey(tx: Tx, key: string): Promise<string> {
  const c = await tx.ledgerCategory.findUnique({ where: { key }, select: { id: true } });
  if (!c) throw new AppError(`Ledger category "${key}" is missing. Run the seed.`, "CONFLICT");
  return c.id;
}

/** Recomputes the chain; returns the first entry whose hash does not match, or null when intact. */
export async function verifyLedger(): Promise<{ ok: true; count: number } | { ok: false; entryNo: number; count: number }> {
  let prev = GENESIS_HASH;
  let count = 0;
  let cursor: number | undefined;
  for (;;) {
    const rows = await db.ledgerEntry.findMany({ orderBy: { entryNo: "asc" }, take: 500, ...(cursor ? { cursor: { entryNo: cursor }, skip: 1 } : {}) });
    if (!rows.length) break;
    for (const r of rows) {
      count++;
      if (r.prevHash !== prev || chainHash(prev, r) !== r.hash) return { ok: false, entryNo: r.entryNo, count };
      prev = r.hash;
    }
    cursor = rows[rows.length - 1].entryNo;
  }
  return { ok: true, count };
}

/** Net money received against a document (income in, reversals out). */
export async function receivedFor(documentIds: string[]): Promise<Map<string, number>> {
  if (!documentIds.length) return new Map();
  const rows = await db.ledgerEntry.groupBy({ by: ["documentId", "direction"], where: { documentId: { in: documentIds } }, _sum: { amountMinor: true } });
  const out = new Map<string, number>();
  for (const r of rows) {
    if (!r.documentId) continue;
    const v = Number(r._sum.amountMinor ?? 0n) * (r.direction === "IN" ? 1 : -1);
    out.set(r.documentId, (out.get(r.documentId) ?? 0) + v);
  }
  return out;
}
