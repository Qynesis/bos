import "server-only";
import { headers } from "next/headers";
import type { Tx } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";

export type AuditInput = {
  action: string;
  entity: string;
  entityId?: string | null;
  summary?: string;
  data?: Prisma.InputJsonValue;
};

async function requestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"), userAgent: h.get("user-agent") };
  } catch {
    return { ip: null, userAgent: null }; // outside a request (cron, scripts, tests)
  }
}

/** Appends an audit row inside the caller's transaction, so the change and its audit commit together. */
export async function audit(tx: Tx, actorId: string | null, input: AuditInput) {
  const meta = await requestMeta();
  await tx.auditLog.create({
    data: {
      actorId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      summary: input.summary,
      data: input.data,
      ip: meta.ip,
      userAgent: meta.userAgent,
    },
  });
}

/** Field-level diff for audit data: only keys whose values changed. */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(after)) {
    const prev = before[k];
    const norm = (x: unknown) => (x instanceof Date ? x.toISOString() : typeof x === "bigint" ? x.toString() : x);
    if (JSON.stringify(norm(prev)) !== JSON.stringify(norm(v))) out[k] = { from: norm(prev) ?? null, to: norm(v) ?? null };
  }
  return out as Prisma.InputJsonValue;
}
