import { createHash } from "node:crypto";
import { z } from "zod";

/** Server settings. Kept free of "server-only" so instrumentation.ts can check them at startup. */
export const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3200"),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  APP_TIMEZONE: z.string().default("Asia/Dhaka"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  SMTP_FROM: z.string().default("Qynesis BOS <bos@qynesis.com>"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v !== "false"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET: z.string().default("bos-dev"),
});

export type Env = z.infer<typeof envSchema>;

export type ConfigProblem = { key: string; level: "error" | "warning"; message: string };

/**
 * Settings that are legal but wrong for a live deployment. Shown in Settings → System and logged at startup.
 * `production` is passed in so the check can be unit tested.
 */
export function configProblems(e: Env, production: boolean): ConfigProblem[] {
  const out: ConfigProblem[] = [];
  const add = (key: string, level: ConfigProblem["level"], message: string) => out.push({ key, level, message });
  if (!e.SMTP_HOST) add("SMTP_HOST", production ? "error" : "warning", "No mail server is set, so invitations, password resets and notifications are not emailed.");
  else if (production && /^(127\.0\.0\.1|localhost)$/.test(e.SMTP_HOST)) add("SMTP_HOST", "warning", "The mail server points at this machine. Make sure a real SMTP relay listens there.");
  if (!e.S3_ENDPOINT && !e.S3_ACCESS_KEY_ID) add("S3_ENDPOINT", "error", "File storage is not set, so issued PDFs, logos, signatures and receipts can't be saved.");
  if (!e.CRON_SECRET) add("CRON_SECRET", production ? "error" : "warning", "No cron secret is set, so scheduled work (email retries, report reminders, clean-up) never runs.");
  if (production) {
    if (!e.APP_URL.startsWith("https://")) add("APP_URL", "error", "The public address should start with https:// so sign-in cookies are secure and links in emails work.");
    if (/placeholder|change-me|changeme/i.test(e.BETTER_AUTH_SECRET)) add("BETTER_AUTH_SECRET", "error", "The sign-in secret is a placeholder. Generate a random one (openssl rand -base64 48).");
    if (!isLocalUrl(e.APP_URL)) for (const key of publicSecrets(e)) add(key, "error", PUBLIC_SECRET_MESSAGE);
  }
  return out;
}

/**
 * The development .env used to be committed, so every secret it held is public (old clones and forks keep it).
 * These are fingerprints (sha256, first 24 hex characters) of each of those values; a live deployment using one of
 * them refuses to start (instrumentation.ts) and the seed refuses to create the super admin with it.
 */
export const PUBLIC_SECRET_FINGERPRINTS: ReadonlySet<string> = new Set([
  "4d01083332859b4b27953218", // BETTER_AUTH_SECRET
  "6224751f4e1f379c91edb329", // CRON_SECRET
  "f5371a876dfa3ddba20fbe02", // SEED_SUPERADMIN_PASSWORD (was SEED_CEO_PASSWORD)
  "0da8a9e10c95dfc600d4f77c", // S3_SECRET_ACCESS_KEY (development storage)
  "ce614126162525759ff41a78", // DATABASE_URL password (development database)
  "d57a7f091ffabae2ade5edae", // BOS_DB_PASSWORD (Docker database)
  "1c91590fe0c25778d23819fd", // BOS_S3_SECRET (Docker storage)
]);

export const PUBLIC_SECRET_MESSAGE =
  "This value is a development one that was committed to the repository, so it is public. Put a freshly generated value in .env.production (see deploy/docker/env.production.example).";

/** The fingerprint stored in PUBLIC_SECRET_FINGERPRINTS for a secret value. */
export function secretFingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

/** Keys whose secret value is one of the once-committed (public) development values. */
export function publicSecrets(values: Record<string, unknown>): string[] {
  const fp = secretFingerprint;
  const out: string[] = [];
  for (const key of ["BETTER_AUTH_SECRET", "CRON_SECRET", "SEED_SUPERADMIN_PASSWORD", "S3_SECRET_ACCESS_KEY", "BOS_DB_PASSWORD", "BOS_S3_SECRET", "DATABASE_URL"]) {
    const raw = values[key];
    if (typeof raw !== "string" || !raw) continue;
    const v = key === "DATABASE_URL" ? safeDecode(/^postgres(?:ql)?:\/\/[^:/@]+:([^@]+)@/.exec(raw)?.[1] ?? "") : raw;
    if (v && PUBLIC_SECRET_FINGERPRINTS.has(fp(v))) out.push(key);
  }
  return out;
}

/** A production build served only on this machine (a local smoke test) may keep the development secrets. */
export function isLocalUrl(url: string | undefined): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url ?? "").hostname);
  } catch {
    return false;
  }
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
