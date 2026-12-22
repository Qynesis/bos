import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { addDays, teamDay, teamFilterOptions, teamWeek, weekStart } from "@/modules/reports/queries";
import { MoodBadge, ReportItems, ReportTabs, fmtHours, hoursOf } from "@/modules/reports/components/report-view";
import { Page } from "@/platform/ui/page";
import { Avatar } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { Empty } from "@/platform/ui/empty";
import { ParamSelect } from "@/platform/ui/search";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { withParam } from "@/platform/lib/url";
import { dateOnly, longDate, relativeTime, shortDate, todayISO } from "@/platform/lib/dates";
import { cn } from "@/platform/ui/cn";

export const metadata: Metadata = { title: "Team reports" };

const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayISO() ? d : todayISO());
const dayName = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(dateOnly(d));

function Tile({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="rounded-group border border-separator bg-surface px-4 py-3">
      <p className="text-subhead text-fg-2">{label}</p>
      <p className="num mt-1 text-title-2 font-bold">{value}</p>
      {note && <p className="text-footnote text-fg-2">{note}</p>}
    </div>
  );
}

export default async function TeamReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePagePermission("reports.daily.view_team");
  const sp = await searchParams;
  const view = sp.view === "week" ? "week" : "day";
  const date = valid(sp.date);
  const base = "/manage/reports/team";
  const filters = await teamFilterOptions(actor);
  const step = view === "week" ? 7 : 1;
  const prev = addDays(view === "week" ? weekStart(date) : date, -step);
  const nextRaw = addDays(view === "week" ? weekStart(date) : date, step);
  const next = nextRaw <= todayISO() ? nextRaw : null;

  return (
    <Page title="Daily reports" width="full">
      <ReportTabs actor={actor} value="team" />
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <SegmentedLinks
          value={view}
          options={[
            { value: "day", label: "Day", href: withParam(base, sp, "view", undefined) },
            { value: "week", label: "Week", href: withParam(base, sp, "view", "week") },
          ]}
        />
        <div className="flex items-center gap-1">
          <Button asChild size="sm" variant="ghost" aria-label={view === "week" ? "Previous week" : "Previous day"}>
            <Link href={withParam(base, sp, "date", prev)}>
              <ChevronLeft />
            </Link>
          </Button>
          <span className="min-w-44 text-center text-body font-semibold">
            {view === "week" ? `${shortDate(weekStart(date))} – ${shortDate(addDays(weekStart(date), 6))}` : date === todayISO() ? `Today, ${shortDate(date)}` : longDate(date)}
          </span>
          {next ? (
            <Button asChild size="sm" variant="ghost" aria-label={view === "week" ? "Next week" : "Next day"}>
              <Link href={withParam(base, sp, "date", next)}>
                <ChevronRight />
              </Link>
            </Button>
          ) : (
            <span className="size-8" />
          )}
          {date !== todayISO() && (
            <Link href={withParam(base, sp, "date", undefined)} className="ml-2 text-subhead text-accent">
              {view === "week" ? "This week" : "Today"}
            </Link>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:ml-auto lg:flex">
          {filters.departments.length > 0 && (
            <ParamSelect param="department" label="Department" className="lg:w-52">
              <option value="">All departments</option>
              {filters.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </ParamSelect>
          )}
          {view === "day" && filters.projects.length > 0 && (
            <ParamSelect param="project" label="Project" className="lg:w-60">
              <option value="">All projects</option>
              {filters.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </ParamSelect>
          )}
        </div>
      </div>
      {view === "day" ? <DayView actor={actor} date={date} department={sp.department} project={sp.project} /> : <WeekView actor={actor} date={date} department={sp.department} sp={sp} />}
    </Page>
  );
}

async function DayView({ actor, date, department, project }: { actor: Awaited<ReturnType<typeof requirePagePermission>>; date: string; department?: string; project?: string }) {
  const d = await teamDay(actor, date, { department, project });
  const people = d.submitted.length + d.missing.length;
  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Reports in" value={project ? d.submitted.length : `${d.submitted.length} of ${people}`} note={project ? "Mentioning this project" : people ? `${Math.round((d.submitted.length / people) * 100)}% of the team` : undefined} />
        <Tile label="Hours logged" value={fmtHours(d.hours)} note={d.submitted.length ? `${fmtHours(d.hours / d.submitted.length)} per report` : undefined} />
        <Tile label="Blockers" value={d.blockers.length} note={d.blockers.length ? "Need someone's help" : "Nothing blocked"} />
        <Tile label="Not in yet" value={project ? "—" : d.missing.length} note={!project && d.missing.length ? "Reminder goes out at 6 pm" : undefined} />
      </div>

      {(d.blockers.length > 0 || d.missing.length > 0) && (
        <div className="grid gap-8 xl:grid-cols-2">
          {d.blockers.length > 0 && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-headline font-semibold">
                <AlertTriangle className="size-4 text-warning" aria-hidden /> Blocked
              </h2>
              <ul className="divide-y divide-separator rounded-group border border-separator bg-surface">
                {d.blockers.map((b) => (
                  <li key={b.item.id} className="px-4 py-3">
                    <p className="text-body">{b.item.blockers}</p>
                    <p className="text-footnote text-fg-2">
                      <Link href={`/manage/people/${b.personId}`} className="font-medium text-fg hover:text-accent">
                        {b.person}
                      </Link>
                      {b.item.project && ` · ${b.item.project.code}`}
                      {b.item.ticket && ` · ${b.item.ticket.key}`}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {d.missing.length > 0 && (
            <section>
              <h2 className="mb-3 text-headline font-semibold">No report yet</h2>
              <ul className="flex flex-wrap gap-2">
                {d.missing.map((p) => (
                  <li key={p.id}>
                    <Link href={`/manage/people/${p.id}`} className="flex items-center gap-2 rounded-full border border-separator bg-surface py-1 pl-1 pr-3 text-subhead hover:bg-hover">
                      <Avatar name={p.name} size={24} /> {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <section>
        <h2 className="mb-3 text-headline font-semibold">Reports</h2>
        {d.submitted.length === 0 ? (
          <div className="rounded-group border border-separator bg-surface">
            <Empty icon={<ClipboardList />} title="No reports for this day">
              {project ? "Nobody mentioned this project." : "Reports appear as people submit them."}
            </Empty>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {d.submitted.map(({ person, report }) => (
              <article key={person.id} className="rounded-group border border-separator bg-surface px-4 pt-3">
                <header className="flex items-start gap-3 border-b border-separator pb-3">
                  <Avatar name={person.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/manage/people/${person.id}`} className="block truncate font-semibold hover:text-accent">
                      {person.name}
                    </Link>
                    <p className="truncate text-subhead text-fg-2">
                      {person.designation ?? person.code} · sent {relativeTime(report!.submittedAt)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="num text-subhead font-semibold">{fmtHours(hoursOf(report!.items))}</span>
                    <MoodBadge mood={report!.mood} />
                  </div>
                </header>
                <ReportItems items={report!.items} />
                {report!.notes && <p className="border-t border-separator py-2.5 text-subhead whitespace-pre-line text-fg-2">{report!.notes}</p>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

async function WeekView({ actor, date, department, sp }: { actor: Awaited<ReturnType<typeof requirePagePermission>>; date: string; department?: string; sp: Record<string, string | undefined> }) {
  const w = await teamWeek(actor, weekStart(date), { department });
  const today = todayISO();
  const workdays = w.days.filter((d) => d <= today && dateOnly(d).getUTCDay() !== 5);
  const totals = w.days.map((_, i) => w.rows.reduce((s, r) => s + (r.cells[i] ?? 0), 0));
  return (
    <div className="space-y-3">
      <Table>
        <THead>
          <tr>
            <th>Person</th>
            {w.days.map((d) => (
              <th key={d} className={cn("text-right", dateOnly(d).getUTCDay() === 5 && "text-fg-3")}>
                <Link href={withParam(withParam("/manage/reports/team", sp, "view", undefined), {}, "date", d)} className="hover:text-accent">
                  {dayName(d)}
                  <span className="block font-normal text-fg-3">{Number(d.slice(8))}</span>
                </Link>
              </th>
            ))}
            <th className="text-right">Week</th>
            <th className="hidden text-right md:table-cell">Reports</th>
          </tr>
        </THead>
        <TBody>
          {w.rows.map((r) => {
            const total = r.cells.reduce<number>((s, c) => s + (c ?? 0), 0);
            const sent = workdays.filter((d) => r.cells[w.days.indexOf(d)] !== null).length;
            return (
              <TR key={r.id}>
                <td>
                  <Link href={`/manage/people/${r.id}`} className="flex items-center gap-2.5 hover:text-accent">
                    <Avatar name={r.name} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name}</span>
                      {r.designation && <span className="block truncate text-footnote text-fg-2">{r.designation}</span>}
                    </span>
                  </Link>
                </td>
                {r.cells.map((c, i) => {
                  const d = w.days[i];
                  const missed = c === null && d <= today && dateOnly(d).getUTCDay() !== 5;
                  return (
                    <td key={d} className={cn("num text-right", c === null ? (missed ? "text-danger" : "text-fg-3") : "")}>
                      {c === null ? (missed ? <span title="No report">✕</span> : "—") : c === 0 ? <span className="text-fg-2">sent</span> : c.toLocaleString("en-US", { maximumFractionDigits: 1 })}
                    </td>
                  );
                })}
                <td className="num text-right font-semibold">{total.toLocaleString("en-US", { maximumFractionDigits: 1 })}</td>
                <td className="num hidden text-right text-fg-2 md:table-cell">
                  {sent} of {workdays.length}
                </td>
              </TR>
            );
          })}
          <TR>
            <td className="font-semibold">Team</td>
            {totals.map((t, i) => (
              <td key={w.days[i]} className="num text-right font-semibold">
                {t ? t.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "—"}
              </td>
            ))}
            <td className="num text-right font-bold">{totals.reduce((a, b) => a + b, 0).toLocaleString("en-US", { maximumFractionDigits: 1 })}</td>
            <td className="hidden md:table-cell" />
          </TR>
        </TBody>
      </Table>
      <p className="text-footnote text-fg-2">Hours per day. ✕ means no report on a working day. Fridays are the weekend. Open a day to read the reports.</p>
    </div>
  );
}
