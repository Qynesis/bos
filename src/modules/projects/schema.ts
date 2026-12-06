import { z } from "zod";
import { currency, optDate, optStr, optUrl, reqStr } from "@/platform/lib/zod";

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

export const projectInput = z
  .object({
    name: reqStr("Project name", 160),
    clientId: z.string().uuid("Choose a client."),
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
  });
export type ProjectInput = z.input<typeof projectInput>;

export const requirementInput = z.object({ title: reqStr("Requirement", 300), detail: optStr(4000), acceptance: optStr(2000) });

export const memberInput = z.object({
  employeeId: z.string().uuid("Choose a person."),
  roleId: z.string().uuid("Choose a role."),
  payBasis: z.enum(["SALARY", "PROJECT", "MIXED"]).default("SALARY"),
  fromOn: optDate,
});

export const milestoneInput = z.object({ title: reqStr("Milestone", 200), dueOn: optDate });

export const statusChangeInput = z.object({
  status: z.enum(PROJECT_STATUSES),
  note: optStr(1000),
});

export const projectPriorityLabel: Record<number, string> = { 1: "High", 2: "Normal", 3: "Low" };

/** Statuses that count as "running" for workload and deadlines. */
export const OPEN_PROJECT_STATUSES: ProjectStatus[] = ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"];
