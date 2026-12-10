import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { configProblems, envSchema, isLocalUrl, publicSecrets } from "@/platform/env-schema";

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

describe("public (committed) secrets", () => {
  // The committed development .env: every secret in it is public, so a live deployment must not use any of them.
  const committed = Object.fromEntries(
    readFileSync(".env", "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z0-9_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  const secretKeys = ["BETTER_AUTH_SECRET", "CRON_SECRET", "SEED_SUPERADMIN_PASSWORD", "S3_SECRET_ACCESS_KEY", "BOS_DB_PASSWORD", "BOS_S3_SECRET", "DATABASE_URL"];

  it("knows every secret the committed .env holds (add its fingerprint to env-schema.ts when this fails)", () => {
    const present = secretKeys.filter((k) => committed[k]);
    expect(present.length).toBeGreaterThan(4);
    expect(publicSecrets(committed).sort()).toEqual(present.sort());
  });

  it("finds a committed password reused under another name or in a database URL", () => {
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
