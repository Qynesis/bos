import { describe, expect, it } from "vitest";
import { currencyDigits, formatMoney, parseMoney, sumByCurrency, toMajor, toMinor } from "@/platform/money";

describe("money", () => {
  it("knows minor-unit digits per currency", () => {
    expect(currencyDigits("BDT")).toBe(2);
    expect(currencyDigits("JPY")).toBe(0);
  });

  it("converts between major and minor units without float drift", () => {
    expect(toMinor(14000, "BDT")).toBe(1_400_000);
    expect(toMinor(0.1 + 0.2, "USD")).toBe(30);
    expect(toMajor(1_400_000n, "BDT")).toBe(14000);
  });

  it("parses what people type", () => {
    expect(parseMoney("14,000", "BDT")).toBe(1_400_000);
    expect(parseMoney(" 8,500.50 ", "BDT")).toBe(850_050);
    expect(parseMoney("abc", "BDT")).toBeNull();
  });

  it("formats with the currency code by default, like the paper quotations", () => {
    expect(formatMoney(1_400_000, "BDT")).toBe("৳14,000");
    expect(formatMoney(1_400_000, "BDT", "code")).toBe("BDT 14,000");
    expect(formatMoney(-1_400_000, "BDT")).toBe("-৳14,000");
    expect(formatMoney(850_050, "BDT", "none")).toBe("8,500.50");
  });

  it("sums per currency without mixing them", () => {
    const m = sumByCurrency([
      { currency: "BDT", minor: 100 },
      { currency: "USD", minor: 5 },
      { currency: "BDT", minor: 50 },
    ]);
    expect(Object.fromEntries(m)).toEqual({ BDT: 150, USD: 5 });
  });
});
