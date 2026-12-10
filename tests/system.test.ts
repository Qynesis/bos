import { describe, expect, it, vi } from "vitest";
import { configProblems, envSchema, isLocalUrl, PUBLIC_SECRET_FINGERPRINTS, publicSecrets, secretFingerprint } from "@/platform/env-schema";

vi.mock("next/server", () => ({ after: () => undefined }));
const { backoffMs } = await import("@/platform/events/outbox");

const base = envSchema.parse({
  DATABASE_URL: "postgresql://x",
  BETTER_AUTH_SECRET: "a-random-secret-that-is-long-enough-123",
  APP_URL: "https://bos.qynesis.com",
  CRON_SECRET: "0123456789abcdef0123",
  SMTP_HOST: "smtp.example.com",
  S3_ENDPOINT: "https://s3.example.com",
});

describe("configProblems", () => {
  it("passes a complete production setup", () => {
    expect(configProblems(base, true)).toEqual([]);
  });

  it("flags missing mail, cron and http in production as errors", () => {
    const p = configProblems({ ...base, SMTP_HOST: undefined, CRON_SECRET: undefined, APP_URL: "http://bos.qynesis.com" }, true);
    expect(p.map((x) => [x.key, x.level])).toEqual([
      ["SMTP_HOST", "error"],
      ["CRON_SECRET", "error"],
      ["APP_URL", "error"],
    ]);
  });

  it("only warns in development", () => {
    const p = configProblems({ ...base, SMTP_HOST: undefined, CRON_SECRET: undefined, APP_URL: "http://localhost:3200" }, false);
    expect(p.every((x) => x.level === "warning")).toBe(true);
  });

  it("rejects the Docker build placeholder secret in production", () => {
    const p = configProblems({ ...base, BETTER_AUTH_SECRET: "build-time-placeholder-not-used-at-runtime" }, true);
    expect(p.map((x) => x.key)).toContain("BETTER_AUTH_SECRET");
  });
});

describe("public (once committed) secrets", () => {
  // Stand-ins for leaked values: their fingerprints are added to the known-public list for these tests.
  const committed = { BETTER_AUTH_SECRET: "leaked-auth-secret-that-is-long-enough-0001", CRON_SECRET: "leaked-cron-secret-0002", BOS_DB_PASSWORD: "leaked/db pass@0003" };
  for (const v of Object.values(committed)) (PUBLIC_SECRET_FINGERPRINTS as Set<string>).add(secretFingerprint(v));

  it("keeps a fingerprint for each of the seven development secrets that were committed", () => {
    expect(PUBLIC_SECRET_FINGERPRINTS.size).toBeGreaterThanOrEqual(7);
    for (const fp of PUBLIC_SECRET_FINGERPRINTS) expect(fp).toMatch(/^[0-9a-f]{24}$/);
  });

  it("finds a known public value, also reused under another name or in a database URL", () => {
    expect(publicSecrets(committed).sort()).toEqual(["BETTER_AUTH_SECRET", "BOS_DB_PASSWORD", "CRON_SECRET"]);
    expect(publicSecrets({ BETTER_AUTH_SECRET: committed.CRON_SECRET })).toEqual(["BETTER_AUTH_SECRET"]);
    expect(publicSecrets({ DATABASE_URL: `postgresql://bos:${encodeURIComponent(committed.BOS_DB_PASSWORD)}@postgres:5432/bos` })).toEqual(["DATABASE_URL"]);
  });

  it("passes fresh values", () => {
    expect(publicSecrets({ BETTER_AUTH_SECRET: "x".repeat(48), DATABASE_URL: "postgresql://bos:fresh@postgres/bos", CRON_SECRET: undefined })).toEqual([]);
  });

  it("is an error in production, but not for a local production build", () => {
    const live = configProblems({ ...base, BETTER_AUTH_SECRET: committed.BETTER_AUTH_SECRET }, true);
    expect(live.filter((p) => p.level === "error").map((p) => p.key)).toEqual(["BETTER_AUTH_SECRET"]);
    expect(configProblems({ ...base, BETTER_AUTH_SECRET: committed.BETTER_AUTH_SECRET, APP_URL: "http://localhost:3200" }, true).map((p) => p.key)).not.toContain("BETTER_AUTH_SECRET");
    expect(configProblems({ ...base, BETTER_AUTH_SECRET: committed.BETTER_AUTH_SECRET }, false)).toEqual([]);
    expect([isLocalUrl("http://127.0.0.1:3200"), isLocalUrl("https://bos.qynesis.com"), isLocalUrl(undefined)]).toEqual([true, false, false]);
  });
});

describe("outbox back-off", () => {
  it("doubles from one minute and stops at an hour", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => backoffMs(n) / 60_000)).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
  });
});
