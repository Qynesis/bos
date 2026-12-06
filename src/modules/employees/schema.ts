import { z } from "zod";
import { optDate, optStr, optUuid, reqStr } from "@/platform/lib/zod";

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"] as const;
export const PAY_BASES = ["SALARY", "PROJECT", "MIXED"] as const;
export const EMPLOYEE_STATUSES = ["ACTIVE", "ON_LEAVE", "EXITED"] as const;

export const employmentTypeLabel: Record<(typeof EMPLOYMENT_TYPES)[number], string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
  INTERN: "Intern",
};
export const payBasisLabel: Record<(typeof PAY_BASES)[number], string> = {
  SALARY: "Salary",
  PROJECT: "Project basis",
  MIXED: "Salary + project",
};
export const employeeStatusLabel: Record<(typeof EMPLOYEE_STATUSES)[number], string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On leave",
  EXITED: "Left",
};

export const employeeInput = z.object({
  fullName: reqStr("Name", 120),
  workEmail: z.string().trim().toLowerCase().email("Enter a valid email."),
  phone: optStr(40),
  designationId: optUuid,
  departmentId: optUuid,
  employmentType: z.enum(EMPLOYMENT_TYPES).default("FULL_TIME"),
  payBasis: z.enum(PAY_BASES).default("SALARY"),
  status: z.enum(EMPLOYEE_STATUSES).default("ACTIVE"),
  joinedOn: optDate,
  exitedOn: optDate,
  managerId: optUuid,
  skills: optStr(500),
  // sensitive
  personalEmail: optStr(200),
  dateOfBirth: optDate,
  nationalId: optStr(60),
  address: optStr(500),
  emergencyContact: optStr(300),
  bankDetails: optStr(500),
  notes: optStr(2000),
});
export type EmployeeInput = z.input<typeof employeeInput>;

export const SENSITIVE_EMPLOYEE_FIELDS = ["personalEmail", "dateOfBirth", "nationalId", "address", "emergencyContact", "bankDetails", "notes"] as const;

export const compensationInput = z.object({
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  monthly: z.string().min(1, "Enter the monthly amount."),
  currency: z.string().length(3).default("BDT"),
  reason: reqStr("Reason", 500),
});

export const acceptInviteInput = z.object({
  token: z.string().min(20),
  name: reqStr("Name", 120),
  password: z.string().min(10, "Use at least 10 characters.").max(128),
});
