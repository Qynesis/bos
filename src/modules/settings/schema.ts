import { z } from "zod";
import { currency, optStr, reqStr } from "@/platform/lib/zod";

export const companyInput = z.object({
  name: reqStr("Company name", 120),
  legalName: optStr(200),
  tagline: optStr(200),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.email().safeParse(v).success, "Enter a valid email address."),
  phone: optStr(40),
  website: optStr(200),
  address: optStr(500),
  defaultCurrency: currency,
});
export type CompanyInput = z.infer<typeof companyInput>;

export const FORMAT_TOKENS = ["{YYYY}", "{N}"] as const;

export const sequenceInput = z.object({
  format: z
    .string()
    .trim()
    .min(1, "Enter a format.")
    .max(40, "Keep the format under 40 characters.")
    .refine((v) => (v.match(/\{N\}/g) ?? []).length === 1, "Include {N} exactly once: it's where the running number goes.")
    .refine((v) => /^[A-Za-z0-9\-/_.#]*$/.test(v.replaceAll("{YYYY}", "").replaceAll("{N}", "")), "Use letters, digits and - / _ . # around the tokens.")
    .refine((v) => !/\{(?!YYYY\}|N\})/.test(v), "The only tokens are {YYYY} and {N}."),
  padding: z.coerce.number().int("Use a whole number.").min(1, "At least 1 digit.").max(8, "At most 8 digits."),
  nextValue: z.coerce.number().int("Use a whole number.").min(1, "Start at 1 or more.").max(999_999_999, "That number is too large."),
});

export const assetKinds = ["LOGO", "IMAGE", "STAMP", "SIGNATURE"] as const;
export type AssetKindKey = (typeof assetKinds)[number];
export const assetKindLabel: Record<AssetKindKey, string> = { LOGO: "Logo", IMAGE: "Image", STAMP: "Stamp or seal", SIGNATURE: "Signature" };

export const assetNameInput = z.object({ name: reqStr("Name", 120) });

export const signatoryInput = z.object({
  displayName: reqStr("Name as printed", 120),
  title: reqStr("Title", 120),
});

export const newSignatoryInput = signatoryInput.extend({
  employeeId: z.uuid("Choose a person."),
});

export const templateNameInput = z.object({ name: reqStr("Template name", 120) });

export const saveAsTemplateInput = z.object({
  name: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined)),
  replaceId: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.uuid().safeParse(v).success, "Choose a template."),
  makeDefault: z.preprocess((v) => v === "on" || v === true, z.boolean()),
});

/** Formats a counter the same way numbering does, for previews in the browser. */
export function previewNumber(format: string, value: number, padding: number, year = new Date().getFullYear()) {
  return format.replaceAll("{YYYY}", String(year)).replaceAll("{N}", String(Math.max(0, Math.trunc(value))).padStart(Math.max(1, Math.min(8, padding)), "0"));
}
