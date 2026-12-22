import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { ForbiddenError } from "@/platform/errors";
import type { Prisma } from "@/generated/prisma/client";

export async function listClients(actor: Actor, opts: { q?: string; status?: string } = {}) {
  if (!actor.can("clients.view")) throw new ForbiddenError();
  const where: Prisma.ClientWhereInput = {};
  if (opts.q) {
    where.OR = [
      { name: { contains: opts.q, mode: "insensitive" } },
      { code: { contains: opts.q, mode: "insensitive" } },
      { email: { contains: opts.q, mode: "insensitive" } },
      { phone: { contains: opts.q } },
    ];
  }
  if (opts.status === "LEAD" || opts.status === "ACTIVE" || opts.status === "INACTIVE") where.status = opts.status;
  const internal = actor.can("clients.internal.view");
  const rows = await db.client.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
    take: 300,
    select: {
      id: true,
      code: true,
      kind: true,
      name: true,
      phone: true,
      email: true,
      status: true,
      priority: internal,
      _count: { select: { projects: true, intakes: { where: { status: "NEW" } } } },
    },
  });
  return rows;
}

export async function clientCounts() {
  const g = await db.client.groupBy({ by: ["status"], _count: true });
  return Object.fromEntries(g.map((x) => [x.status, x._count])) as Record<string, number>;
}

/** Full client record for staff. Internal fields are removed unless the person may see them. */
export async function getClient(actor: Actor, id: string) {
  if (!actor.can("clients.view")) throw new ForbiddenError();
  const internal = actor.can("clients.internal.view");
  const c = await db.client.findUnique({
    where: { id },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] },
      notes: internal ? { orderBy: { createdAt: "desc" }, take: 100 } : false,
      accountOwner: { select: { id: true, fullName: true } },
      intakes: { orderBy: { createdAt: "desc" }, include: { projects: { select: { id: true, code: true, name: true } } } },
      projects: { orderBy: { createdAt: "desc" }, select: { id: true, code: true, name: true, status: true, clientDeliveryOn: true } },
    },
  });
  if (!c) return null;
  if (!internal) {
    return {
      ...c,
      source: null,
      priority: null,
      internalNotes: null,
      risk: null,
      conversionChance: null,
      expectedValueMinor: null,
      expectedCurrency: null,
      accountOwner: null,
      notes: [],
      intakes: c.intakes.map((i) => ({ ...i, internalNotes: null, internalEstimate: null })),
      internal: false as const,
    };
  }
  return { ...c, internal: true as const };
}

/** The ONLY client data the client-safe screens may load: identity for prefill. */
export async function getClientSafeIdentity(actor: Actor, id: string) {
  actor.require("clients.create");
  return db.client.findUnique({ where: { id }, select: { id: true, kind: true, name: true, email: true, phone: true } });
}

export async function getIntake(actor: Actor, id: string) {
  if (!actor.can("clients.view")) throw new ForbiddenError();
  const i = await db.intake.findUnique({ where: { id }, include: { client: true, projects: { select: { id: true, code: true, name: true } } } });
  if (!i) return null;
  if (!actor.can("clients.internal.view")) return { ...i, internalNotes: null, internalEstimate: null };
  return i;
}

export async function listOpenIntakes(actor: Actor) {
  if (!actor.can("clients.view")) return [];
  return db.intake.findMany({
    where: { status: { in: ["NEW", "REVIEWED"] } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, title: true, status: true, createdAt: true, via: true, client: { select: { id: true, name: true } } },
  });
}

/** Clients to pick from: only for people who can see clients. */
export async function clientOptions(actor: Actor) {
  if (!actor.can("clients.view")) return [];
  return db.client.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, code: true } });
}
