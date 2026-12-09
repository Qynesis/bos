"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction, type ActionResult } from "@/platform/action";
import { AppError } from "@/platform/errors";
import { db } from "@/platform/db";
import { createDocument, saveDocument } from "@/modules/documents/service";
import { documentVisibility } from "@/modules/documents/queries";

const NOT_HERE = "Not available in client mode. Tap Done and enter your password to do this on the internal screen.";
async function refuse(): Promise<ActionResult<never>> {
  return { ok: false, error: NOT_HERE };
}

/** Client mode saves only the document as the client sees it: never internal costs, notes, name or links. */
export async function saveClientDocumentAction(id: string, input: { model: unknown; base?: string }) {
  return runAction(async () => saveDocument(await requireActor(), id, { model: input.model, base: input.base }));
}

export async function clientIssueAction() {
  return refuse();
}
export async function clientAcceptAction() {
  return refuse();
}
export async function clientFormAction(form: FormData) {
  void form;
  return refuse();
}
export async function clientNoArgAction() {
  return refuse();
}
export async function clientReceiptAction(entryId: string) {
  void entryId;
  return refuse();
}
export async function clientShareAction(days: number) {
  void days;
  return refuse();
}
export async function clientRevokeAction(linkId: string) {
  void linkId;
  return refuse();
}

/** Finds the client in front of you by client code, phone or email (exact), so no list of clients is ever shown. */
export async function findClientAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    actor.require("clients.create");
    const q = String(form.get("q") ?? "").trim();
    if (q.length < 3) throw new AppError("Enter the client code, phone number or email.", "INVALID", { q: "Enter at least 3 characters." });
    const digits = q.replace(/\D/g, "");
    const c = await db.client.findFirst({
      where: {
        OR: [
          { code: { equals: q, mode: "insensitive" } },
          { email: { equals: q, mode: "insensitive" } },
          ...(digits.length >= 10 ? [{ phone: { contains: digits.slice(-10) } }, { whatsapp: { contains: digits.slice(-10) } }] : []),
        ],
      },
      select: { id: true },
    });
    if (!c) throw new AppError("No client matches. Check the code or number, or capture their requirements as a new client.", "INVALID", { q: "No client matches." });
    return { id: c.id };
  });
}

/** Opens a quotation or invoice by its exact number. */
export async function openDocumentByNumberAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const q = String(form.get("number") ?? "").trim();
    if (!q) throw new AppError("Enter the document number.", "INVALID", { number: "Enter the number, like QYN-2026-1016." });
    const d = await db.document.findFirst({ where: { AND: [documentVisibility(actor), { number: { equals: q, mode: "insensitive" }, status: { not: "VOID" }, kind: { in: ["QUOTATION", "INVOICE"] } }] }, select: { id: true } });
    if (!d) throw new AppError("No quotation or invoice has that number.", "INVALID", { number: "Not found. Check the number." });
    return { id: d.id };
  });
}

/** A new draft quotation or invoice for this client, linked to their running project when there is exactly one. */
export async function newClientDocAction(clientId: string, kind: "QUOTATION" | "INVOICE") {
  return runAction(async () => {
    const actor = await requireActor();
    const projects = await db.project.findMany({ where: { clientId, status: { in: ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"] } }, select: { id: true }, take: 2 });
    return createDocument(actor, { kind, clientId, projectId: projects.length === 1 ? projects[0].id : null });
  });
}

/**
 * Quotation straight away for someone new: creates the client (or reuses the one with the same phone or email) and a
 * draft quotation, without filling in requirements first.
 */
export async function quickQuoteAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    actor.require("clients.create");
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const projectName = String(form.get("projectName") ?? "").trim();
    const kind = form.get("kind") === "ORGANIZATION" ? "ORGANIZATION" : "INDIVIDUAL";
    if (name.length < 2) throw new AppError("Enter the client's name.", "INVALID", { name: "Enter the client's name." });
    if (!phone && !email) throw new AppError("Enter a phone number or email so we can send the quotation.", "INVALID", { phone: "Enter a phone number or email." });
    const digits = phone.replace(/\D/g, "");
    const existing = await db.client.findFirst({
      where: { OR: [...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []), ...(digits.length >= 10 ? [{ phone: { contains: digits.slice(-10) } }] : [])] },
      select: { id: true },
    });
    return createDocument(actor, {
      kind: "QUOTATION",
      clientId: existing?.id ?? null,
      projectName: projectName || undefined,
      newClient: existing ? undefined : { name, kind, phone: phone || undefined, email: email || undefined },
    });
  });
}
