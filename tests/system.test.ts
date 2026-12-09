import { describe, expect, it, vi } from "vitest";
import { configProblems, envSchema } from "@/platform/env-schema";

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

describe("outbox back-off", () => {
  it("doubles from one minute and stops at an hour", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => backoffMs(n) / 60_000)).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
  });
});
