import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KIOSK_MAX_AGE, readKiosk, safeNext, signKiosk } from "@/platform/kiosk";

const now = () => Math.floor(Date.now() / 1000);

describe("client mode lock cookie", () => {
  beforeEach(() => vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-for-kiosk-cookies-0123456789"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("reads back what it signed", async () => {
    const state = { iat: now(), failures: 2 };
    expect(await readKiosk(await signKiosk(state))).toEqual(state);
  });

  it("rejects missing and malformed values", async () => {
    for (const v of [undefined, null, "", "abc", "1.2", "1.2.3.4"]) expect(await readKiosk(v)).toBeNull();
  });

  it("rejects a cookie whose failure count was edited", async () => {
    const [iat, , sig] = (await signKiosk({ iat: now(), failures: 4 })).split(".");
    expect(await readKiosk(`${iat}.0.${sig}`)).toBeNull();
  });

  it("rejects a cookie whose start time was pushed forward", async () => {
    const [, failures, sig] = (await signKiosk({ iat: now() - 100, failures: 0 })).split(".");
    expect(await readKiosk(`${now()}.${failures}.${sig}`)).toBeNull();
  });

  it("rejects a cookie signed with another secret", async () => {
    const value = await signKiosk({ iat: now(), failures: 0 });
    vi.stubEnv("BETTER_AUTH_SECRET", "a-different-secret-entirely-9876543210");
    expect(await readKiosk(value)).toBeNull();
  });

  it("expires after the maximum age", async () => {
    const value = await signKiosk({ iat: now(), failures: 0 });
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + (KIOSK_MAX_AGE - 60) * 1000);
    expect(await readKiosk(value)).not.toBeNull();
    vi.setSystemTime(Date.now() + 120 * 1000);
    expect(await readKiosk(value)).toBeNull();
  });

  it("refuses to work without a secret", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    await expect(signKiosk({ iat: now(), failures: 0 })).rejects.toThrow(/BETTER_AUTH_SECRET/);
  });
});

describe("safeNext", () => {
  it("only allows workspace paths after unlocking", () => {
    expect(safeNext("/manage/tickets?x=1")).toBe("/manage/tickets?x=1");
    expect(safeNext("/manage")).toBe("/manage");
    for (const bad of [null, undefined, "", "/client", "https://evil.example/manage", "//evil.example/manage", "/api/me"]) expect(safeNext(bad)).toBe("/manage");
  });
});
