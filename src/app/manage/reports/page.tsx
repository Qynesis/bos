import type { Metadata } from "next";
import Link from "next/link";
import { Flame } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { myHistory, myReport, reportOptions, addDays } from "@/modules/reports/queries";
import { editableDates } from "@/modules/reports/service";
import { ReportForm } from "@/modules/reports/components/report-form";
import { MoodBadge, ReportItems, ReportTabs, fmtHours, hoursOf } from "@/modules/reports/components/report-view";
import { Page } from "@/platform/ui/page";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { dateOnly, longDate, relativeTime, todayISO } from "@/platform/lib/dates";
import { cn } from "@/platform/ui/cn";
import { submitReportAction } from "./actions";

export const metadata: Metadata = { title: "My daily report" };

export default async function MyReportPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const actor = await requirePagePermission("reports.daily.submit");
  const sp = await searchParams;
  const [today, yesterday] = editableDates();
  const date = sp.date === yesterday ? yesterday : today;
  const [current, options, history] = await Promise.all([myReport(actor, date), reportOptions(actor), myHistory(actor)]);
  const have = new Map(history.reports.map((r) => [r.date, r]));
  const past = history.reports.filter((r) => r.date !== date).slice(0, 10);

  // Six weeks, Monday first, ending this week.
  const end = todayISO();
  const endDow = (dateOnly(end).getUTCDay() + 6) % 7;
  const start = addDays(end, -(endDow + 35));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));

  return (
    <Page title="Daily report" width="full" subtitle={longDate(date)}>
      <ReportTabs actor={actor} value="mine" />
      {!actor.employeeId ? (
        <p className="rounded-group bg-warning-soft px-4 py-3 text-body">Your account isn&apos;t linked to a staff record, so you can&apos;t write reports yet. Ask HR to link it.</p>
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <SegmentedLinks
                value={date}
                options={[
                  { value: today, label: "Today", href: "/manage/reports" },
                  { value: yesterday, label: "Yesterday", href: `/manage/reports?date=${yesterday}` },
                ]}
              />
              {current && (
                <span className="text-subhead text-fg-2">
                  Submitted {relativeTime(current.submittedAt)}
                  {current.updatedAt.getTime() - current.submittedAt.getTime() > 60_000 && `, updated ${relativeTime(current.updatedAt)}`}
                </span>
              )}
            </div>
            <ReportForm
              key={`${date}-${current?.updatedAt.getTime() ?? 0}`}
              action={submitReportAction}
              options={options}
              date={date}
              defaults={current ? { mood: current.mood, notes: current.notes, items: current.items.map((i) => ({ projectId: i.project?.id ?? null, ticketId: i.ticket?.id ?? null, summary: i.summary, hours: i.hours, blockers: i.blockers })) } : null}
            />
          </section>
          <aside className="space-y-8">
            <section className="rounded-group border border-separator bg-surface p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-headline font-semibold">Last six weeks</h2>
                <span className="flex items-center gap-1 text-subhead text-fg-2">
                  <Flame className="size-4 text-warning" aria-hidden /> {history.streak} day streak
                </span>
              </div>
              <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-footnote text-fg-3" aria-hidden>
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <ol className="mt-1 grid grid-cols-7 gap-1.5" aria-label="Reports in the last six weeks">
                {cells.map((d) => {
                  const r = have.get(d);
                  const future = d > end;
                  const friday = dateOnly(d).getUTCDay() === 5;
                  return (
                    <li
                      key={d}
                      title={`${longDate(d)}: ${r ? `report, ${fmtHours(hoursOf(r.items))}` : future ? "" : friday ? "weekend" : "no report"}`}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-[6px] text-footnote",
                        future ? "bg-transparent text-fg-3" : r ? "bg-accent text-white" : friday ? "bg-press/50 text-fg-3" : "bg-press text-fg-2",
                        d === date && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
                      )}
                    >
                      <span className="sr-only">
                        {longDate(d)}: {r ? "submitted" : "not submitted"}
                      </span>
                      <span aria-hidden>{Number(d.slice(8))}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-footnote text-fg-2">Blue days have a report. Fridays are the weekend.</p>
            </section>
            <section>
              <h2 className="mb-3 text-headline font-semibold">Earlier reports</h2>
              {past.length === 0 ? (
                <p className="text-body text-fg-2">Nothing yet.</p>
              ) : (
                <div className="space-y-3">
                  {past.map((r) => (
                    <article key={r.id} className="rounded-group border border-separator bg-surface px-4 pt-3">
                      <header className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold">
                          {r.date === yesterday ? (
                            <Link href={`/manage/reports?date=${yesterday}`} className="hover:text-accent">
                              {longDate(r.date)}
                            </Link>
                          ) : (
                            longDate(r.date)
                          )}
                        </h3>
                        <span className="flex items-center gap-2">
                          <MoodBadge mood={r.mood} />
                          <span className="num text-subhead text-fg-2">{fmtHours(hoursOf(r.items))}</span>
                        </span>
                      </header>
                      <ReportItems items={r.items} />
                    </article>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}
    </Page>
  );
}
