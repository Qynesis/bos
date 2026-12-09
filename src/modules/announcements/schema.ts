import { z } from "zod";
import { optDate, reqStr } from "@/platform/lib/zod";

export const AUDIENCES = ["EVERYONE", "DEPARTMENT", "PROJECT"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const announcementInput = z
  .object({
    title: reqStr("Title", 160),
    body: reqStr("Message", 8000),
    audience: z.enum(AUDIENCES).default("EVERYONE"),
    departmentId: z
      .string()
      .optional()
      .transform((v) => v || null),
    projectId: z
      .string()
      .optional()
      .transform((v) => v || null),
    pinnedUntil: optDate,
    requireAck: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.audience === "DEPARTMENT" && !v.departmentId) ctx.addIssue({ code: "custom", path: ["departmentId"], message: "Choose a department." });
    if (v.audience === "PROJECT" && !v.projectId) ctx.addIssue({ code: "custom", path: ["projectId"], message: "Choose a project." });
  });

export function audienceLabel(a: { audience: Audience; department?: { name: string } | null; project?: { name: string } | null }) {
  if (a.audience === "DEPARTMENT") return `${a.department?.name ?? "A department"} department`;
  if (a.audience === "PROJECT") return `${a.project?.name ?? "A project"} team`;
  return "Everyone";
}

/** How long a pin can last. */
export const MAX_PIN_DAYS = 60;
