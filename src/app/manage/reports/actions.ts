"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { AppError } from "@/platform/errors";
import { submitReport } from "@/modules/reports/service";

export async function submitReportAction(form: FormData) {
  return runAction(async () => {
    let items: unknown;
    try {
      items = JSON.parse(String(form.get("items") ?? "[]"));
    } catch {
      throw new AppError("The report couldn't be read. Reload the page and try again.");
    }
    const r = await submitReport(await requireActor(), {
      date: String(form.get("date") ?? ""),
      mood: (String(form.get("mood") ?? "") || undefined) as never,
      notes: String(form.get("notes") ?? ""),
      items: items as never,
    });
    return r;
  }, "Report saved");
}
