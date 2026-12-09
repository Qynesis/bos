import { describe, expect, it } from "vitest";
import { addDays, weekStart } from "@/platform/lib/dates";
import { bucketWeeks } from "@/modules/dashboard/weeks";

describe("calendar helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
  it("finds the Monday of a week", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(weekStart("2026-12-09")).toBe("2026-12-07"); // Wednesday
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to the week before it
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
  });
});

describe("dashboard weekly delivery", () => {
  const today = "2026-12-09"; // Wednesday
  const t = (createdAt: string, closedAt: string | null = null, status = "IN_PROGRESS") => ({ createdAt: new Date(createdAt), closedAt: closedAt ? new Date(closedAt) : null, status });

  it("returns the requested number of Monday weeks, ending with this week", () => {
    const { weeks, firstWeek } = bucketWeeks([], today, 12);
    expect(weeks).toHaveLength(12);
    expect(weeks[11].week).toBe("2026-12-07");
    expect(firstWeek).toBe("2026-09-21");
    expect(weeks[0].week).toBe(firstWeek);
    expect(weeks.every((w) => w.opened === 0 && w.closed === 0)).toBe(true);
  });

  it("buckets by the Dhaka calendar, not UTC", () => {
    // 2026-12-06 19:00 UTC is Monday 7 December 01:00 in Dhaka; 17:00 UTC is still Sunday the 6th there.
    const { weeks } = bucketWeeks([t("2026-12-06T19:00:00Z"), t("2026-12-06T17:00:00Z")], today, 2);
    expect(weeks).toEqual([
      { week: "2026-11-30", opened: 1, closed: 0 },
      { week: "2026-12-07", opened: 1, closed: 0 },
    ]);
  });

  it("counts only tickets finished as done, in the week they closed", () => {
    const rows = [t("2026-11-20T06:00:00Z", "2026-12-08T06:00:00Z", "DONE"), t("2026-12-01T06:00:00Z", "2026-12-08T06:00:00Z", "REJECTED")];
    const r = bucketWeeks(rows, today, 2);
    expect(r.weeks).toEqual([
      { week: "2026-11-30", opened: 1, closed: 0 },
      { week: "2026-12-07", opened: 0, closed: 1 },
    ]);
    expect(r.closedThisWeek).toBe(1);
  });

  it("ignores anything before the first week", () => {
    const r = bucketWeeks([t("2026-11-29T06:00:00Z", "2026-11-29T08:00:00Z", "DONE")], today, 2);
    expect(r.weeks.every((w) => w.opened === 0 && w.closed === 0)).toBe(true);
    expect(r.closedThisWeek).toBe(0);
  });
});
