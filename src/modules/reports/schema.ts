import { z } from "zod";

export const MOODS = ["great", "good", "okay", "stuck"] as const;
export const moodLabel: Record<(typeof MOODS)[number], string> = { great: "Great day", good: "Good", okay: "Okay", stuck: "Stuck" };

const uuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^[0-9a-f-]{36}$/i.test(v), "Invalid selection.");

export const reportItemInput = z.object({
  projectId: uuid,
  ticketId: uuid,
  summary: z.string().trim().min(3, "Say what you worked on.").max(1000),
  hours: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => (v === "" || v === undefined || v === null ? undefined : Number(v)))
    .refine((v) => v === undefined || (Number.isFinite(v) && v > 0 && v <= 24), "Hours must be between 0 and 24."),
  blockers: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export const reportInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  mood: z.enum(MOODS).optional(),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => (v ? v : undefined)),
  items: z.array(reportItemInput).min(1, "Add at least one thing you worked on.").max(20, "Up to 20 rows."),
});
export type ReportInput = z.input<typeof reportInput>;
