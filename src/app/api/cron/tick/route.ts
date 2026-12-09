import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/platform/env";
import { dispatchOutbox } from "@/platform/events/outbox";
import { todayISO, APP_TZ } from "@/platform/lib/dates";
import { usersWithPermission } from "@/modules/access/queries";
import { reminderTargets } from "@/modules/reports/queries";
import { notify } from "@/modules/notifications/notify";
import { housekeeping, writeSetting } from "@/modules/system/maintenance";
import { milestoneSweep } from "@/modules/milestones/sweep";

export const dynamic = "force-dynamic";

/** Reminders go out from this hour (Dhaka) on working days; Friday is the weekend. */
const REMINDER_HOUR = 18;
/** Milestone starts, "due soon" and "overdue" broadcasts go out from this hour (Dhaka), any day. */
const MILESTONE_HOUR = 9;

function authorized(req: NextRequest) {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Periodic work, safe to call as often as every minute (Vercel cron or the Docker `cron` service):
 * 1. dispatches pending outbox events (the safety net behind after()),
 * 2. after 6 pm Dhaka on working days, reminds people who haven't written today's report (once per day per person),
 * 3. from 9 am Dhaka, starts milestones whose start date has come and sends "due soon" / "overdue" (once per due date),
 * 4. once an hour, removes expired sessions/tokens and old finished rows (modules/system/maintenance.ts).
 * Each run is recorded so Settings → System can show when scheduled work last ran.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const started = Date.now();
  const dispatched = await dispatchOutbox(200);

  let reminded = 0;
  const now = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: APP_TZ, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(now).map((p) => [p.type, p.value]));
  if (Number(parts.hour) >= REMINDER_HOUR && parts.weekday !== "Fri") {
    const date = todayISO();
    const [missing, allowed] = await Promise.all([reminderTargets(date), usersWithPermission("reports.daily.submit")]);
    const can = new Set(allowed);
    const targets = missing.filter((id) => can.has(id));
    if (targets.length) {
      await notify(targets, {
        type: "report.reminder",
        title: "Your daily report is not in yet",
        body: "Take two minutes to write what you worked on today.",
        url: "/manage/reports",
        dedupeKey: `report.reminder:${date}`,
      });
      reminded = targets.length;
    }
  }
  let milestones: Awaited<ReturnType<typeof milestoneSweep>> | null = null;
  if (Number(parts.hour) >= MILESTONE_HOUR) {
    milestones = await milestoneSweep().catch((e) => {
      console.error("[milestones] sweep failed", e);
      return null;
    });
    if (milestones && milestones.started + milestones.dueSoon + milestones.overdue > 0) await dispatchOutbox(200);
  }
  const cleaned = await housekeeping().catch((e) => {
    console.error("[maintenance] failed", e);
    return null;
  });
  const ms = Date.now() - started;
  await writeSetting("cron.lastTick", { at: new Date().toISOString(), dispatched, reminded, milestones, cleaned, ms });
  return NextResponse.json({ ok: true, dispatched, reminded, milestones, cleaned, ms });
}
