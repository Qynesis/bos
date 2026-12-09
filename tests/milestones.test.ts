import { describe, expect, it } from "vitest";
import { dayDiff, dueText, milestoneHealth, milestoneInput, milestoneProgress, splitChecks } from "@/modules/milestones/schema";
import { announcementInput, audienceLabel } from "@/modules/announcements/schema";

const today = "2026-12-09";
const m = (over: Partial<Parameters<typeof milestoneHealth>[0]> = {}) => ({ status: "IN_PROGRESS" as const, atRisk: false, dueOn: "2026-12-30", ...over });

describe("milestone health", () => {
  it("closed states win over everything else", () => {
    expect(milestoneHealth(m({ status: "DONE", dueOn: "2026-12-01", atRisk: true }), today)).toBe("done");
    expect(milestoneHealth(m({ status: "CANCELLED", dueOn: "2026-12-01" }), today)).toBe("cancelled");
  });

  it("late beats at risk, at risk beats due soon", () => {
    expect(milestoneHealth(m({ dueOn: "2026-12-08", atRisk: true }), today)).toBe("late");
    expect(milestoneHealth(m({ dueOn: "2026-12-10", atRisk: true }), today)).toBe("at_risk");
    expect(milestoneHealth(m({ dueOn: "2026-12-10" }), today)).toBe("due_soon");
  });

  it("due soon means within three days, today included", () => {
    expect(milestoneHealth(m({ dueOn: today }), today)).toBe("due_soon");
    expect(milestoneHealth(m({ dueOn: "2026-12-12" }), today)).toBe("due_soon");
    expect(milestoneHealth(m({ dueOn: "2026-12-13" }), today)).toBe("in_progress");
  });

  it("falls back to its status when nothing is pressing", () => {
    expect(milestoneHealth(m({ status: "PLANNED", dueOn: null }), today)).toBe("planned");
    expect(milestoneHealth(m({ dueOn: null }), today)).toBe("in_progress");
  });
});

describe("milestone dates", () => {
  it("counts whole days across month and year ends", () => {
    expect(dayDiff("2026-12-31", "2027-01-01")).toBe(1);
    expect(dayDiff("2026-12-09", "2026-12-01")).toBe(-8);
  });

  it("says how far away the due date is", () => {
    expect(dueText(null, today)).toBeNull();
    expect(dueText(today, today)).toBe("Due today");
    expect(dueText("2026-12-10", today)).toBe("Due tomorrow");
    expect(dueText("2026-12-21", today)).toBe("12 days left");
    expect(dueText("2026-12-08", today)).toBe("1 day late");
    expect(dueText("2026-12-06", today)).toBe("3 days late");
  });
});

describe("milestone progress", () => {
  it("counts done tickets and ticked items together", () => {
    expect(milestoneProgress({ ticketsDone: 1, ticketsOpen: 1, checksDone: 1, checksTotal: 2 })).toEqual({ done: 2, total: 4, pct: 50 });
  });

  it("is zero, not NaN, when there is nothing in scope", () => {
    expect(milestoneProgress({ ticketsDone: 0, ticketsOpen: 0, checksDone: 0, checksTotal: 0 })).toEqual({ done: 0, total: 0, pct: 0 });
  });
});

describe("milestone input", () => {
  it("turns a pasted list into checklist items", () => {
    expect(splitChecks("- Client signed off\n* Staging link shared\r\n\n1. Invoice sent\n[ ] Handover call\n  ")).toEqual([
      "Client signed off",
      "Staging link shared",
      "Invoice sent",
      "Handover call",
    ]);
    expect(splitChecks(null)).toEqual([]);
  });

  it("refuses a due date before the start", () => {
    const r = milestoneInput.safeParse({ title: "Design", startOn: "2026-12-10", dueOn: "2026-12-09" });
    expect(r.success).toBe(false);
  });

  it("treats 'none' as no owner", () => {
    expect(milestoneInput.parse({ title: "Design", ownerId: "none" }).ownerId).toBeNull();
  });
});

describe("announcement input", () => {
  it("needs a department or project for those audiences", () => {
    expect(announcementInput.safeParse({ title: "Hi", body: "Text", audience: "DEPARTMENT" }).success).toBe(false);
    expect(announcementInput.safeParse({ title: "Hi", body: "Text", audience: "PROJECT" }).success).toBe(false);
    expect(announcementInput.safeParse({ title: "Hi", body: "Text", audience: "EVERYONE" }).success).toBe(true);
  });

  it("names the audience in plain words", () => {
    expect(audienceLabel({ audience: "EVERYONE" })).toBe("Everyone");
    expect(audienceLabel({ audience: "DEPARTMENT", department: { name: "Design" } })).toBe("Design department");
    expect(audienceLabel({ audience: "PROJECT", project: { name: "Shoe store" } })).toBe("Shoe store team");
  });
});
