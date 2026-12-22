import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit, diff } from "@/platform/audit";
import { emit, dispatchSoon } from "@/platform/events/outbox";
import { nextNumber } from "@/platform/numbering";
import { AppError, NotFoundError } from "@/platform/errors";
import { appUrl, hashToken, newToken } from "@/platform/lib/tokens";
import { dateOnly } from "@/platform/lib/dates";
import { parseMoney } from "@/platform/money";
import { clientNoteInput, clientInput, clientInternalInput, clientSafeIntakeInput, contactInput, intakeReviewInput, type ClientSafeIntakeInput } from "./schema";

/** Finds an existing client by email or phone, so repeat customers aren't duplicated (never revealed to the client). */
async function matchClient(tx: Tx, email?: string, phone?: string) {
  const or = [email ? { email } : null, phone ? { phone } : null].filter(Boolean) as object[];
  if (!or.length) return null;
  return tx.client.findFirst({ where: { OR: or }, orderBy: { createdAt: "asc" } });
}

async function createIntakeTx(
  tx: Tx,
  input: ReturnType<typeof clientSafeIntakeInput.parse>,
  opts: { via: "STAFF" | "LINK"; createdById: string | null; clientId?: string | null },
) {
  let client = opts.clientId ? await tx.client.findUnique({ where: { id: opts.clientId } }) : await matchClient(tx, input.email, input.phone);
  if (!client) {
    const code = await nextNumber(tx, "CLIENT");
    client = await tx.client.create({
      data: {
        code,
        kind: input.kind,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone,
        whatsapp: input.whatsapp ?? input.phone,
        address: input.address ?? null,
        website: input.website ?? null,
        source: opts.via === "LINK" ? "Requirement link" : "Walk-in / meeting",
        createdById: opts.createdById,
      },
    });
  } else {
    // Fill gaps only; staff decide on conflicting details.
    await tx.client.update({
      where: { id: client.id },
      data: {
        email: client.email ?? input.email ?? null,
        phone: client.phone ?? input.phone,
        whatsapp: client.whatsapp ?? input.whatsapp ?? input.phone,
        address: client.address ?? input.address ?? null,
        website: client.website ?? input.website ?? null,
      },
    });
  }
  if (input.kind === "ORGANIZATION" && input.contactName) {
    const exists = await tx.clientContact.findFirst({ where: { clientId: client.id, name: input.contactName } });
    if (!exists) {
      const hasPrimary = await tx.clientContact.count({ where: { clientId: client.id, isPrimary: true } });
      await tx.clientContact.create({
        data: {
          clientId: client.id,
          name: input.contactName,
          designation: input.contactDesignation ?? null,
          email: input.email ?? null,
          phone: input.phone,
          isPrimary: hasPrimary === 0,
        },
      });
    }
  }
  const intake = await tx.intake.create({
    data: {
      clientId: client.id,
      via: opts.via,
      title: input.title,
      brief: input.brief,
      features: input.features ?? null,
      references: input.references ?? null,
      desiredDeadline: input.desiredDeadline ? dateOnly(input.desiredDeadline) : null,
      budgetRange: input.budgetRange ?? null,
      contactName: input.contactName ?? null,
      createdById: opts.createdById,
    },
  });
  await audit(tx, opts.createdById, { action: "intake.submit", entity: "intake", entityId: intake.id, summary: `Requirements “${input.title}” for ${client.name} (${opts.via === "LINK" ? "client link" : "client mode"})` });
  await emit(tx, "intake.submitted", { intakeId: intake.id, clientId: client.id, via: opts.via });
  return { client, intake };
}

/** Staff-operated client mode. Returns only what the confirmation screen may show. */
export async function submitStaffIntake(actor: Actor, raw: ClientSafeIntakeInput, clientId?: string | null) {
  actor.require("clients.create");
  const input = clientSafeIntakeInput.parse(raw);
  const res = await db.$transaction((tx) => createIntakeTx(tx, input, { via: "STAFF", createdById: actor.userId, clientId }));
  dispatchSoon();
  return { intakeId: res.intake.id, clientId: res.client.id };
}

export async function getIntakeLink(token: string) {
  const link = await db.intakeLink.findUnique({ where: { tokenHash: hashToken(token) }, include: { client: { select: { name: true, kind: true, email: true, phone: true } } } });
  if (!link || link.revokedAt || link.usedAt || link.expiresAt < new Date()) return null;
  return link;
}

/** Public requirement link (no login). Single use. */
export async function submitLinkIntake(token: string, raw: ClientSafeIntakeInput) {
  const input = clientSafeIntakeInput.parse(raw);
  await db.$transaction(async (tx) => {
    // Lock the link row so a double submit can't create two intakes.
    const rows = await tx.$queryRaw<{ id: string; client_id: string | null; used_at: Date | null; revoked_at: Date | null; expires_at: Date; created_by_id: string }[]>`
      SELECT id, client_id, used_at, revoked_at, expires_at, created_by_id FROM intake_links WHERE token_hash = ${hashToken(token)} FOR UPDATE`;
    const link = rows[0];
    if (!link || link.used_at || link.revoked_at || link.expires_at < new Date())
      throw new AppError("This link has expired or was already used. Ask Qynesis for a new one.", "CONFLICT");
    const { intake } = await createIntakeTx(tx, input, { via: "LINK", createdById: null, clientId: link.client_id });
    await tx.intakeLink.update({ where: { id: link.id }, data: { usedAt: new Date(), intakeId: intake.id } });
  });
  dispatchSoon();
}

export async function createIntakeLink(actor: Actor, opts: { clientId?: string | null; note?: string; days?: number }) {
  actor.require("intake.link.create");
  const { token, hash } = newToken(24);
  const days = Math.min(Math.max(opts.days ?? 7, 1), 60);
  const client = opts.clientId ? await db.client.findUnique({ where: { id: opts.clientId } }) : null;
  await db.$transaction(async (tx) => {
    const link = await tx.intakeLink.create({
      data: { tokenHash: hash, clientId: client?.id ?? null, note: opts.note ?? null, expiresAt: new Date(Date.now() + days * 86400_000), createdById: actor.userId },
    });
    await audit(tx, actor.userId, { action: "intake.link.create", entity: "intake_link", entityId: link.id, summary: `Requirement link${client ? ` for ${client.name}` : ""} (${days} days)` });
  });
  return { url: appUrl(`/p/onboard/${token}`), phone: client?.whatsapp ?? client?.phone ?? null, name: client?.name ?? null, days };
}

/** `forOwnInvoice`: someone starting an invoice for a new client (documents.invoice.create_own) adds the client with it. */
export async function createClient(actor: Actor, raw: Record<string, unknown>, opts: { forOwnInvoice?: boolean } = {}) {
  if (!opts.forOwnInvoice) actor.require("clients.create");
  const input = clientInput.parse(raw);
  return db.$transaction(async (tx) => {
    const code = await nextNumber(tx, "CLIENT");
    const c = await tx.client.create({
      data: { code, ...input, email: input.email ?? null, phone: input.phone ?? null, whatsapp: input.whatsapp ?? input.phone ?? null, address: input.address ?? null, website: input.website ?? null, createdById: actor.userId },
    });
    await audit(tx, actor.userId, { action: "client.create", entity: "client", entityId: c.id, summary: `Added client ${c.name} (${code})` });
    return c;
  });
}

export async function updateClient(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("clients.update");
  const input = clientInput.parse(raw);
  const before = await db.client.findUnique({ where: { id } });
  if (!before) throw new NotFoundError("Client");
  const data = { ...input, email: input.email ?? null, phone: input.phone ?? null, whatsapp: input.whatsapp ?? null, address: input.address ?? null, website: input.website ?? null };
  return db.$transaction(async (tx) => {
    const c = await tx.client.update({ where: { id }, data });
    await audit(tx, actor.userId, { action: "client.update", entity: "client", entityId: id, summary: `Updated ${c.name}`, data: diff(before, data) });
    return c;
  });
}

export async function updateClientInternal(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("clients.update");
  actor.require("clients.internal.view");
  const input = clientInternalInput.parse(raw);
  const before = await db.client.findUnique({ where: { id } });
  if (!before) throw new NotFoundError("Client");
  const currency = (input.expectedCurrency ?? before.expectedCurrency ?? "BDT").toUpperCase();
  let expectedValueMinor: bigint | null = null;
  if (input.expectedValue) {
    const minor = parseMoney(input.expectedValue, currency);
    if (minor === null || minor < 0) throw new AppError("Enter the expected value as a number.", "INVALID", { expectedValue: "Enter a number." });
    expectedValueMinor = BigInt(minor);
  }
  const data = {
    source: input.source ?? null,
    priority: input.priority,
    internalNotes: input.internalNotes ?? null,
    risk: input.risk ?? null,
    accountOwnerId: input.accountOwnerId ?? null,
    conversionChance: input.conversionChance,
    expectedValueMinor,
    expectedCurrency: expectedValueMinor !== null ? currency : null,
  };
  await db.$transaction(async (tx) => {
    await tx.client.update({ where: { id }, data });
    await audit(tx, actor.userId, { action: "client.internal.update", entity: "client", entityId: id, summary: `Updated internal notes for ${before.name}`, data: diff(before, data) });
  });
}

export async function addContact(actor: Actor, clientId: string, raw: Record<string, unknown>) {
  actor.require("clients.update");
  const input = contactInput.parse(raw);
  await db.$transaction(async (tx) => {
    if (input.isPrimary) await tx.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
    const c = await tx.clientContact.create({ data: { clientId, name: input.name, designation: input.designation ?? null, email: input.email ?? null, phone: input.phone ?? null, isPrimary: input.isPrimary } });
    await audit(tx, actor.userId, { action: "client.contact.add", entity: "client", entityId: clientId, summary: `Added contact ${c.name}` });
  });
}

export async function removeContact(actor: Actor, contactId: string) {
  actor.require("clients.update");
  const c = await db.clientContact.findUnique({ where: { id: contactId } });
  if (!c) throw new NotFoundError("Contact");
  await db.$transaction(async (tx) => {
    await tx.clientContact.delete({ where: { id: contactId } });
    await audit(tx, actor.userId, { action: "client.contact.remove", entity: "client", entityId: c.clientId, summary: `Removed contact ${c.name}` });
  });
}

export async function reviewIntake(actor: Actor, intakeId: string, raw: Record<string, unknown>) {
  actor.require("intake.review");
  const input = intakeReviewInput.parse(raw);
  const before = await db.intake.findUnique({ where: { id: intakeId } });
  if (!before) throw new NotFoundError("Requirements");
  const data = { status: input.status, internalNotes: input.internalNotes ?? null, internalEstimate: input.internalEstimate ?? null, reviewedById: actor.userId };
  await db.$transaction(async (tx) => {
    await tx.intake.update({ where: { id: intakeId }, data });
    await audit(tx, actor.userId, { action: "intake.review", entity: "intake", entityId: intakeId, summary: `Reviewed “${before.title}”`, data: diff(before, data) });
  });
}

/** Internal comment about a client. Append-only from the UI (no edit), so the history stays honest. */
export async function addClientNote(actor: Actor, clientId: string, raw: Record<string, unknown>) {
  actor.require("clients.internal.view");
  const { body } = clientNoteInput.parse(raw);
  const c = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  if (!c) throw new NotFoundError("Client");
  await db.$transaction(async (tx) => {
    const n = await tx.clientNote.create({ data: { clientId, body, createdById: actor.userId } });
    await audit(tx, actor.userId, { action: "client.note.add", entity: "client", entityId: clientId, summary: `Internal note on ${c.name}`, data: { noteId: n.id } });
  });
}
