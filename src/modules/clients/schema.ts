import { z } from "zod";
import { optDate, optStr, optUrl, reqStr } from "@/platform/lib/zod";

/**
 * CLIENT-SAFE intake: the only fields shown and accepted on /client/onboard and /p/onboard/[token].
 * Never add internal fields here — internal decisions live in `clientInternalInput` / `intakeReviewInput`.
 */
export const BUDGET_RANGES = ["Not sure yet", "Under 25,000", "25,000 – 50,000", "50,000 – 1,00,000", "1,00,000 – 2,50,000", "2,50,000 – 5,00,000", "Above 5,00,000"] as const;

export const clientSafeIntakeInput = z
  .object({
    kind: z.enum(["INDIVIDUAL", "ORGANIZATION"]),
    name: reqStr("Name", 160),
    contactName: optStr(120),
    contactDesignation: optStr(120),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => v === undefined || z.email().safeParse(v).success, "Enter a valid email."),
    phone: reqStr("Phone", 40),
    whatsapp: optStr(40),
    address: optStr(400),
    website: optUrl,
    title: reqStr("Project name", 160),
    brief: reqStr("What you need", 8000),
    features: optStr(8000),
    references: optStr(4000),
    desiredDeadline: optDate,
    budgetRange: optStr(60),
    /** Honeypot for the public link — must stay empty. */
    company_website: z.string().max(0, "Invalid submission.").optional(),
  })
  .refine((v) => v.kind === "INDIVIDUAL" || Boolean(v.contactName), { path: ["contactName"], message: "Who should we talk to?" });
export type ClientSafeIntakeInput = z.input<typeof clientSafeIntakeInput>;

/** Internal client record (staff only). */
export const clientInput = z.object({
  kind: z.enum(["INDIVIDUAL", "ORGANIZATION"]),
  name: reqStr("Name", 160),
  email: optStr(200),
  phone: optStr(40),
  whatsapp: optStr(40),
  address: optStr(400),
  website: optUrl,
  status: z.enum(["LEAD", "ACTIVE", "INACTIVE"]).default("LEAD"),
});

export const clientInternalInput = z.object({
  conversionChance: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 100), "Use a number from 0 to 100."),
  expectedValue: optStr(40),
  expectedCurrency: optStr(3),
  source: optStr(120),
  priority: z.coerce.number().int().min(1).max(3).default(2),
  internalNotes: optStr(8000),
  risk: optStr(1000),
  accountOwnerId: z
    .string()
    .optional()
    .transform((v) => v || undefined),
});

export const contactInput = z.object({
  name: reqStr("Name", 120),
  designation: optStr(120),
  email: optStr(200),
  phone: optStr(40),
  isPrimary: z.coerce.boolean().default(false),
});

export const intakeReviewInput = z.object({
  status: z.enum(["NEW", "REVIEWED", "CONVERTED", "DROPPED"]),
  internalNotes: optStr(8000),
  internalEstimate: optStr(500),
});

export const clientStatusLabel = { LEAD: "Lead", ACTIVE: "Active", INACTIVE: "Inactive" } as const;
export const intakeStatusLabel = { NEW: "New", REVIEWED: "Reviewed", CONVERTED: "Project created", DROPPED: "Dropped" } as const;
export const priorityLabel: Record<number, string> = { 1: "High", 2: "Normal", 3: "Low" };

export const clientNoteInput = z.object({ body: reqStr("Note", 8000) });
