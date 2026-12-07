import { z } from "zod";
import { currency, optStr, optUuid, reqStr } from "@/platform/lib/zod";

export const PAYMENT_METHODS = ["Bank transfer", "bKash", "Nagad", "Rocket", "Cash", "Card", "Cheque", "Other"] as const;

const id = (message: string) => z.string().regex(/^[0-9a-f-]{36}$/i, message);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date.");
const method = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || (PAYMENT_METHODS as readonly string[]).includes(v), "Pick a method from the list.");

/** A new income or expense row. `amountMinor` is parsed from the typed amount by the action. */
export const entryInput = z.object({
  kind: z.enum(["INCOME", "EXPENSE"], { message: "Choose income or expense." }),
  amountMinor: z.number().int().positive("Enter an amount greater than zero."),
  currency,
  categoryId: id("Choose a category."),
  occurredOn: isoDate,
  projectId: optUuid,
  clientId: optUuid,
  employeeId: optUuid,
  documentId: optUuid,
  method,
  reference: optStr(120),
  description: reqStr("Description", 500),
});
export type EntryInput = z.input<typeof entryInput>;

export const reasonInput = z.object({ reason: reqStr("Reason", 500).refine((v) => v.length >= 5, "Say briefly why (at least 5 characters).") });

/** Adjustment: the amount the entry should have been; the service books the difference. */
export const adjustInput = z.object({
  reason: reasonInput.shape.reason,
  newAmountMinor: z.number().int().positive("Enter the correct amount (more than zero). To cancel the entry, reverse it."),
});

/** Budget and staff allocations are append-only: a negative amount reduces the total. */
export const budgetInput = z.object({
  projectId: id("Invalid selection."),
  categoryId: optUuid,
  amountMinor: z
    .number()
    .int()
    .refine((v) => v !== 0, "Enter an amount other than zero."),
  reason: reqStr("Reason", 500),
});

export const staffAllocationInput = z.object({
  projectId: id("Invalid selection."),
  employeeId: id("Choose the person."),
  amountMinor: z
    .number()
    .int()
    .refine((v) => v !== 0, "Enter an amount other than zero."),
  reason: reqStr("Reason", 500),
});

export const payoutInput = z.object({
  projectId: id("Invalid selection."),
  employeeId: id("Choose the person."),
  amountMinor: z.number().int().positive("Enter the amount paid."),
  occurredOn: isoDate,
  method,
  reference: optStr(120),
  note: optStr(300),
});

export const categoryInput = z.object({
  name: reqStr("Name", 80),
  direction: z.enum(["IN", "OUT"], { message: "Choose income or expense." }),
});

export const KIND_LABEL = { INCOME: "Income", EXPENSE: "Expense", ADJUSTMENT: "Adjustment", REVERSAL: "Reversal" } as const;
