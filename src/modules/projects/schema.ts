import { z } from "zod";
import { currency, optDate, optStr, optUrl, optUuid, reqStr } from "@/platform/lib/zod";

/** What the work is for. Tickets, boards, teams and channels work the same for all three; only client projects have a client. */
export const PROJECT_KINDS = ["CLIENT", "INTERNAL", "TEAM"] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export const projectKindLabel: Record<ProjectKind, string> = { CLIENT: "Client project", INTERNAL: "In-house product", TEAM: "Team area" };
export const projectKindPlural: Record<ProjectKind, string> = { CLIENT: "Client projects", INTERNAL: "In-house products", TEAM: "Team areas" };
export const projectKindHint: Record<ProjectKind, string> = {
  CLIENT: "Work for a client, with quotations and invoices.",
  INTERNAL: "Your own product. No client needed.",
  TEAM: "Ongoing team work such as marketing or sales. No client needed.",
};
export const isProjectKind = (v: unknown): v is ProjectKind => (PROJECT_KINDS as readonly unknown[]).includes(v);

export const PROJECT_STATUSES = ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD", "DELIVERED", "CLOSED", "CANCELLED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const projectStatusLabel: Record<ProjectStatus, string> = {
  LEAD: "Lead",
  QUOTED: "Quoted",
  ACTIVE: "In progress",
  ON_HOLD: "On hold",
  DELIVERED: "Delivered",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
};
export const projectStatusTone: Record<ProjectStatus, "neutral" | "accent" | "success" | "warning" | "danger" | "purple"> = {
  LEAD: "neutral",
  QUOTED: "purple",
  ACTIVE: "accent",
  ON_HOLD: "warning",
  DELIVERED: "success",
  CLOSED: "neutral",
  CANCELLED: "danger",
};

/** Lead and Quoted describe a sale, so they only apply to client projects. */
export const statusesFor = (kind: ProjectKind): ProjectStatus[] => PROJECT_STATUSES.filter((s) => kind === "CLIENT" || (s !== "LEAD" && s !== "QUOTED"));

export const projectInput = z
  .object({
    kind: z.enum(PROJECT_KINDS).default("CLIENT"),
    name: reqStr("Project name", 160),
    clientId: optUuid,
    /** Short code for in-house work, e.g. QYNPOS (tickets read QYNPOS-12). Only used when creating. */
    code: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => v === undefined || /^[A-Z][A-Z0-9]{1,11}$/.test(v), "Use 2 to 12 letters and numbers, starting with a letter."),
    summary: optStr(8000),
    status: z.enum(PROJECT_STATUSES).default("LEAD"),
    priority: z.coerce.number().int().min(1).max(3).default(2),
    startOn: optDate,
    clientDeliveryOn: optDate,
    internalDeliveryOn: optDate,
    driveUrl: optUrl,
    repoUrl: optUrl,
    currency: currency.default("BDT"),
  })
  .refine((v) => !v.internalDeliveryOn || !v.clientDeliveryOn || v.internalDeliveryOn <= v.clientDeliveryOn, {
    path: ["internalDeliveryOn"],
    message: "The internal date should be on or before the client's date.",
  })
  .refine((v) => v.kind !== "CLIENT" || v.clientId, { path: ["clientId"], message: "Choose a client." })
  .refine((v) => statusesFor(v.kind).includes(v.status), { path: ["status"], message: "Lead and Quoted are for client projects. Choose another status." })
  // Only client projects have a client, and a delivery date promised to one.
  .transform((v) => (v.kind === "CLIENT" ? { ...v, code: undefined } : { ...v, clientId: undefined, clientDeliveryOn: undefined }));
export type ProjectInput = z.input<typeof projectInput>;

export const requirementInput = z.object({ title: reqStr("Requirement", 300), detail: optStr(4000), acceptance: optStr(2000) });

export const memberInput = z.object({
  employeeId: z.string().uuid("Choose a person."),
  roleId: z.string().uuid("Choose a role."),
  payBasis: z.enum(["SALARY", "PROJECT", "MIXED"]).default("SALARY"),
  fromOn: optDate,
});

export const statusChangeInput = z.object({
  status: z.enum(PROJECT_STATUSES),
  note: optStr(1000),
});

export const projectPriorityLabel: Record<number, string> = { 1: "High", 2: "Normal", 3: "Low" };

/** Statuses that count as "running" for workload and deadlines. */
export const OPEN_PROJECT_STATUSES: ProjectStatus[] = ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"];
