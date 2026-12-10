import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  FileText,
  Flag,
  Inbox,
  ListTodo,
  MessageSquare,
  NotebookPen,
} from "lucide-react";
import type { Dashboard } from "@/modules/dashboard/queries";
import { BarChart, BreakdownBars } from "@/platform/ui/bar-chart";
import { Group } from "@/platform/ui/group";
import { Badge, InternalBadge } from "@/platform/ui/badge";
import { Due, Progress } from "@/platform/ui/due";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { cn } from "@/platform/ui/cn";
import { daysUntil, longDate, shortDate } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { MonthlyChart } from "@/modules/finance/components/charts";
import { ticketKindLabel, ticketStatusLabel, ticketStatusTone } from "@/modules/work/ticket-schema";
import { projectStatusLabel, projectStatusTone } from "@/modules/projects/schema";

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_NUM = new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const MONTH_YEAR = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const utc = (iso: string) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ───────── building blocks ─────────

/** A section of the dashboard: a heading with a link to the module that owns the numbers. */
function Section({ title, description, href, linkLabel, badge, children }: { title: string; description?: string; href?: string; linkLabel?: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-separator pb-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-title font-bold tracking-tight">
            {title}
            {badge}
          </h2>
          {description && <p className="text-subhead text-fg-2">{description}</p>}
        </div>
        {href && (
          <Link href={href} className="flex items-center gap-1 text-subhead text-accent">
            {linkLabel} <ArrowRight className="size-3.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function Card({ title, description, action, className, children }: { title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-group border border-separator bg-surface p-5", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-headline font-semibold">{title}</h3>
          {description && <p className="text-subhead text-fg-2">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

type Tone = "danger" | "warning" | "success" | undefined;
const toneText = { danger: "text-danger", warning: "text-[#b26f00] dark:text-warning", success: "text-success" } as const;

function Stat({ label, value, note, tone, noteIcon, href, icon }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: Tone; noteIcon?: React.ReactNode; href?: string; icon?: React.ReactNode }) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-subhead text-fg-2 [&_svg]:size-4">
        {icon && <span className="stat-icon flex">{icon}</span>}
        {label}
      </p>
      <p className="num mt-1 text-title font-bold">{value}</p>
      {note && <p className={cn("mt-0.5 flex items-center gap-1 text-footnote [&_svg]:size-3.5", tone ? toneText[tone] : "text-fg-2")}>{noteIcon}{note}</p>}
    </>
  );
  // Colour comes from .stat-tile and the .stat-grid it sits in (globals.css).
  const cls = "stat-tile block min-w-0 rounded-group border p-4";
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// ───────── today ─────────

export function FocusTiles({ focus }: { focus: Dashboard["focus"] }) {
  const tiles: React.ReactNode[] = [
    <Stat
      key="mine"
      icon={<ListTodo />}
      label="My open tickets"
      value={focus.myOpen}
      href="/manage/tickets"
      tone={focus.myLate ? "danger" : undefined}
      noteIcon={focus.myLate ? <AlertTriangle aria-hidden /> : undefined}
      note={focus.myLate ? `${focus.myLate} past due` : focus.myOpen ? "Nothing past due" : "You're all caught up"}
    />,
  ];
  if (focus.approvals !== null)
    tiles.push(
      <Stat
        key="approvals"
        icon={<ClipboardCheck />}
        label="Waiting for approval"
        value={focus.approvals}
        href="/manage/tickets?view=approvals"
        tone={focus.approvals ? "warning" : undefined}
        note={focus.approvals ? "Approve to take responsibility" : "No tickets waiting"}
      />,
    );
  if (focus.reportFiled !== null)
    tiles.push(
      <Stat
        key="report"
        icon={<NotebookPen />}
        label="Today's report"
        value={focus.reportFiled ? "Filed" : focus.weekend ? "Weekend" : "Not yet"}
        href="/manage/reports"
        tone={focus.reportFiled ? "success" : focus.weekend ? undefined : "warning"}
        noteIcon={focus.reportFiled ? <CheckCircle2 aria-hidden /> : undefined}
        note={focus.reportFiled ? "You can still edit it today" : focus.weekend ? "Friday: no report needed" : "Write it before you leave"}
      />,
    );
  if (focus.messages !== null)
    tiles.push(<Stat key="messages" icon={<MessageSquare />} label="Unread messages" value={focus.messages} href="/manage/messages" note={focus.messages ? "In your channels" : "Nothing new"} />);
  if (focus.newRequests !== null)
    tiles.push(
      <Stat key="requests" icon={<Inbox />} label="New requirements" value={focus.newRequests} href="/manage/clients" note={focus.newRequests ? "From clients, not reviewed yet" : "Nothing to review"} tone={focus.newRequests ? "warning" : undefined} />,
    );
  tiles.push(<Stat key="notifications" icon={<Bell />} label="Notifications" value={focus.notifications} href="/manage/notifications" note={focus.notifications ? "Unread" : "All read"} />);
  return <div className="stat-grid grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">{tiles}</div>;
}

export function MyWork({ tickets, deadlines }: { tickets: Dashboard["myTickets"]; deadlines: Dashboard["deadlines"] }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Group
        title="My tickets"
        description="Assigned to you or under your responsibility, soonest due first."
        inset={16}
        action={
          <Link href="/manage/tickets?layout=board" className="text-subhead text-accent">
            Board
          </Link>
        }
      >
        {tickets.length === 0 ? (
          <p className="px-4 py-6 text-subhead text-fg-2">No open tickets on you. New work shows up here once it&rsquo;s approved and assigned.</p>
        ) : (
          tickets.map((t) => (
            <Link key={t.id} href={`/manage/tickets/${t.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-hover">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{t.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-subhead text-fg-2">
                  <span className="num">{t.key}</span>
                  <span>·</span>
                  <span className="truncate">{t.project.name}</span>
                  <Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge>
                  {t.priority === 1 && <Badge tone="danger">Urgent</Badge>}
                  {t.kind !== "TASK" && <span>{ticketKindLabel[t.kind]}</span>}
                </span>
              </span>
              {t.dueOn ? <Due date={t.dueOn} className="shrink-0 text-right" /> : <span className="shrink-0 text-subhead text-fg-3">No due date</span>}
            </Link>
          ))
        )}
      </Group>
      <Group
        title="Coming up"
        description="Delivery dates and milestones in the next 30 days, and anything late."
        action={
          <Link href="/manage/projects" className="text-subhead text-accent">
            Projects
          </Link>
        }
      >
        {deadlines.items.length === 0 ? (
          <p className="px-4 py-6 text-subhead text-fg-2">No deadlines in the next 30 days on your projects.</p>
        ) : (
          <>
            {deadlines.items.map((d) => {
              const late = (daysUntil(d.date) ?? 0) < 0;
              return (
                <Link key={d.id} href={d.href} className="flex items-start gap-3 px-4 py-3 hover:bg-hover">
                  <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[7px] [&_svg]:size-4", late ? "bg-danger text-white" : "bg-press text-fg-2")}>
                    {late ? <AlertTriangle aria-label="Late" /> : d.milestone ? <Flag aria-label="Milestone" /> : <CalendarClock aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{d.what}</span>
                      {d.milestone?.atRisk && <Badge tone="warning">At risk</Badge>}
                      {d.milestone?.client && <span className="shrink-0 text-subhead text-fg-2">Client delivery</span>}
                    </span>
                    <span className="block truncate text-subhead text-fg-2">
                      {d.project.code} · {d.project.name}
                      {d.client ? ` · ${d.client}` : ""}
                    </span>
                  </span>
                  <Due date={d.date} className="shrink-0 text-right" />
                </Link>
              );
            })}
            {deadlines.more > 0 && <p className="px-4 py-2.5 text-subhead text-fg-2">and {plural(deadlines.more, "more date")} in this window</p>}
          </>
        )}
      </Group>
    </div>
  );
}

// ───────── delivery ─────────

export function Delivery({ data }: { data: NonNullable<Dashboard["delivery"]> }) {
  const lastWeeks = data.weeks.slice(-4);
  const opened4 = lastWeeks.reduce((s, w) => s + w.opened, 0);
  const closed4 = lastWeeks.reduce((s, w) => s + w.closed, 0);
  return (
    <Section
      title="Delivery"
      description={data.everything ? "Tickets and projects across the company." : "Tickets and projects you're part of."}
      href="/manage/tickets?view=all"
      linkLabel="All open tickets"
    >
      <div className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Projects in progress" value={data.projectCounts.active} note={data.projectCounts.onHold ? `${data.projectCounts.onHold} on hold` : "None on hold"} href="/manage/projects?status=ACTIVE" />
        <Stat label="Open tickets" value={data.open} href="/manage/tickets?view=all" tone={data.overdue ? "danger" : undefined} noteIcon={data.overdue ? <AlertTriangle aria-hidden /> : undefined} note={data.overdue ? `${data.overdue} past due` : "Nothing past due"} />
        <Stat label="Done this week" value={data.closedThisWeek} note={`${closed4} in the last 4 weeks`} href="/manage/tickets?view=closed" />
        <Stat
          label="Opened vs done, 4 weeks"
          value={`${opened4} / ${closed4}`}
          tone={opened4 > closed4 ? "warning" : closed4 > 0 ? "success" : undefined}
          note={opened4 > closed4 ? "More coming in than finishing" : closed4 > 0 ? "Finishing as fast as work comes in" : "No ticket activity"}
        />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Tickets opened and done" description={`Per week, last ${data.weeks.length} weeks. Weeks start on Monday.`}>
          <BarChart
            series={["Opened", "Done"]}
            label="Week"
            format={{ kind: "count", one: "ticket", many: "tickets" }}
            points={data.weeks.map((w) => ({ key: w.week, tick: DAY_NUM.format(utc(w.week)) + " " + MONTH.format(utc(w.week)), title: `Week of ${longDate(w.week)}`, values: [w.opened, w.closed] }))}
          />
        </Card>
        <Card title="Open tickets by stage" description="Where today's open work sits.">
          {data.open === 0 ? (
            <p className="text-subhead text-fg-2">No open tickets.</p>
          ) : (
            <BreakdownBars
              format={{ kind: "count", one: "ticket", many: "tickets" }}
              rows={data.byStatus.map((s) => ({ key: s.status, label: ticketStatusLabel[s.status], value: s.count, href: s.status === "OPEN" ? "/manage/tickets?view=approvals" : "/manage/tickets?layout=board" }))}
            />
          )}
        </Card>
      </div>
      {data.projects.length > 0 && (
        <div>
          <div className="flex items-end justify-between gap-3 px-4 pb-2">
            <h3 className="text-headline font-semibold">Projects in progress</h3>
            <Link href="/manage/projects" className="text-subhead text-accent">
              All projects
            </Link>
          </div>
          <Table>
            <THead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th className="min-w-40">Requirements</th>
                <th className="text-right">Open tickets</th>
                <th>Internal date</th>
                <th>Client date</th>
              </tr>
            </THead>
            <TBody>
              {data.projects.map((p) => (
                <TR key={p.id}>
                  <td className="min-w-56">
                    <Link href={`/manage/projects/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    <span className="block text-subhead text-fg-2">
                      {p.code} · {p.client} · {plural(p.team, "person", "people")}
                    </span>
                  </td>
                  <td>
                    <Badge tone={projectStatusTone[p.status]}>{projectStatusLabel[p.status]}</Badge>
                  </td>
                  <td>{p.requirements.total ? <Progress value={p.requirements.done} total={p.requirements.total} /> : <span className="text-subhead text-fg-3">None listed</span>}</td>
                  <td className="num text-right">{p.openTickets}</td>
                  <td>
                    <Due date={p.internalDeliveryOn} />
                  </td>
                  <td>
                    <Due date={p.clientDeliveryOn} />
                  </td>
                </TR>
              ))}
            </TBody>
          </Table>
          {data.moreProjects > 0 && <p className="px-4 pt-2 text-footnote text-fg-2">Showing the 8 with the nearest internal date; {plural(data.moreProjects, "more project")} in Projects.</p>}
        </div>
      )}
    </Section>
  );
}

// ───────── team ─────────

export function Team({ data }: { data: NonNullable<Dashboard["team"]> }) {
  const pct = data.people ? Math.round((data.filed / data.people) * 100) : 0;
  const workdays = data.days.filter((d) => !d.weekend);
  const avgHours = workdays.length ? workdays.reduce((s, d) => s + d.hours, 0) / workdays.length : 0;
  return (
    <Section title="Team" description="Daily reports from everyone who can sign in." href="/manage/reports/team" linkLabel="Team reports">
      <div className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Reports today" value={`${data.filed} of ${data.people}`} note={`${pct}% filed`} href="/manage/reports/team" />
        <Stat label="Hours logged today" value={new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(data.hoursToday)} note="From today's reports" />
        <Stat label="Blockers today" value={data.blockers.length + data.moreBlockers} tone={data.blockers.length ? "danger" : undefined} noteIcon={data.blockers.length ? <AlertTriangle aria-hidden /> : undefined} note={data.blockers.length ? "Someone is stuck" : "Nobody reported a blocker"} />
        <Stat label="Hours per workday" value={new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(avgHours)} note={`Average, last ${data.days.length} days`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Hours logged per day" description={`Last ${data.days.length} days, all reports. Fridays are the weekend and drawn lighter.`}>
          <BarChart
            series={["Hours"]}
            label="Day"
            format={{ kind: "hours" }}
            points={data.days.map((d) => ({ key: d.date, tick: DAY_NUM.format(utc(d.date)), title: DAY.format(utc(d.date)), values: [d.hours], note: `${plural(d.reports, "report")} filed${d.weekend ? " · weekend" : ""}`, muted: d.weekend }))}
          />
        </Card>
        <Card title="Needs attention today">
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-subhead font-medium text-fg-2">Blockers</p>
              {data.blockers.length === 0 ? (
                <p className="text-subhead text-fg-2">None reported.</p>
              ) : (
                <ul className="space-y-2">
                  {data.blockers.map((b) => (
                    <li key={b.item.id} className="text-subhead">
                      <span className="font-medium">{b.person}</span>
                      {b.item.project && <span className="text-fg-2"> · {b.item.project.name}</span>}
                      <span className="block text-fg-2">{b.item.blockers}</span>
                    </li>
                  ))}
                  {data.moreBlockers > 0 && <li className="text-subhead text-fg-2">and {data.moreBlockers} more</li>}
                </ul>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-subhead font-medium text-fg-2">No report yet</p>
              {data.missing.length === 0 ? (
                <p className="text-subhead text-fg-2">Everyone has filed.</p>
              ) : (
                <p className="text-subhead">
                  {data.missing.map((m) => m.name).join(", ")}
                  {data.moreMissing > 0 && <span className="text-fg-2"> and {data.moreMissing} more</span>}
                </p>
              )}
            </div>
          </div>
        </Card>
      </div>
    </Section>
  );
}

// ───────── sales ─────────

export function Sales({ data }: { data: NonNullable<Dashboard["sales"]> }) {
  const cur = data.currency;
  const rate = data.acceptance.total ? Math.round((data.acceptance.accepted / data.acceptance.total) * 100) : null;
  return (
    <Section title="Sales" description={`Quotations and invoices issued, in ${cur}.${data.otherCurrencies.length ? ` Documents in ${data.otherCurrencies.join(", ")} are on the Documents page.` : ""}`} href="/manage/documents" linkLabel="Documents">
      <div className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
        {data.canDocs && (
          <>
            <Stat label="Quoted this month" value={formatMoney(data.thisMonth.quoted, cur)} note={plural(data.thisMonth.quotes, "quotation") + " issued"} href="/manage/documents" />
            <Stat label="Invoiced this month" value={formatMoney(data.thisMonth.invoiced, cur)} note={plural(data.thisMonth.invoices, "invoice") + " issued"} href="/manage/documents?tab=invoices" />
            <Stat
              label="Quotes accepted, 90 days"
              value={rate === null ? "—" : `${rate}%`}
              note={data.acceptance.total ? `${data.acceptance.accepted} of ${data.acceptance.total} issued · ${data.acceptance.waiting} waiting for an answer` : "No quotations issued in 90 days"}
            />
          </>
        )}
        {data.canClients &&
          (data.weightedLeads !== null && data.leadsCount ? (
            <Stat
              label="Expected from leads"
              icon={<InternalBadge />}
              value={formatMoney(data.weightedLeads, "BDT")}
              note={`${plural(data.leadsCount ?? 0, "lead")} with a value, weighted by chance to close`}
              href="/manage/clients?status=LEAD"
            />
          ) : (
            <Stat label="Project pipeline" value={data.pipeline.leads + data.pipeline.quoted} note={`${plural(data.pipeline.leads, "lead")} · ${data.pipeline.quoted} quoted`} href="/manage/projects" />
          ))}
      </div>
      {data.canDocs && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title="Quoted and invoiced by month" description={`Last ${data.months.length} months, ${cur}, by issue date. Void documents are left out.`}>
            <BarChart
              series={["Quoted", "Invoiced"]}
              label="Month"
              format={{ kind: "money", currency: cur }}
              points={data.months.map((m) => ({ key: m.month, tick: MONTH.format(utc(m.month)), title: MONTH_YEAR.format(utc(m.month)), values: [m.quoted, m.invoiced] }))}
            />
          </Card>
          <Group title="Waiting for the client's answer" description="Issued quotations not yet accepted, oldest first.">
            {data.waiting.length === 0 ? (
              <p className="px-4 py-6 text-subhead text-fg-2">No quotations waiting.</p>
            ) : (
              data.waiting.map((d) => (
                <Link key={d.id} href={`/manage/documents/${d.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                  <FileText className="size-4 shrink-0 text-fg-3" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {d.number} · {d.client ?? "No client"}
                    </span>
                    <span className="block truncate text-subhead text-fg-2">{d.issuedAt ? `Issued ${shortDate(d.issuedAt)} · ${ageLabel(d.issuedAt)}` : d.title}</span>
                  </span>
                  <span className="num shrink-0 font-semibold">{formatMoney(d.totalMinor, d.currency)}</span>
                </Link>
              ))
            )}
          </Group>
        </div>
      )}
    </Section>
  );
}

function ageLabel(d: Date) {
  const days = -(daysUntil(d) ?? 0);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

// ───────── finance ─────────

export function Finance({ data }: { data: NonNullable<Dashboard["finance"]> }) {
  if (data.empty)
    return (
      <Section title="Finance" href="/manage/finance" linkLabel="Finance">
        <div className="flex items-center gap-3 rounded-group border border-separator bg-surface p-5 text-subhead text-fg-2">
          <CircleDashed className="size-5 shrink-0" aria-hidden />
          No money recorded yet. Payments on invoices and expenses from Record entry fill this in.
        </div>
      </Section>
    );
  const cur = data.currency;
  return (
    <Section
      title="Finance"
      description={`This month, ${cur}, from the ledger.${data.otherCurrencies.length ? ` ${data.otherCurrencies.join(", ")} figures are on the Finance page.` : ""}`}
      href="/manage/finance"
      linkLabel="Finance overview"
    >
      <div className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Income this month" value={formatMoney(data.income, cur)} href="/manage/finance?period=month" />
        <Stat label="Expenses this month" value={formatMoney(data.expense, cur)} href="/manage/finance/ledger" />
        <Stat label="Net this month" value={formatMoney(data.net, cur)} tone={data.net < 0 ? "danger" : undefined} note={data.income > 0 ? `${Math.round((data.net / data.income) * 100)}% of income kept` : undefined} />
        <Stat label="Owed by clients" value={formatMoney(data.receivable, cur)} note={`${plural(data.receivableCount, "invoice")} not fully paid`} href="/manage/documents?tab=invoices" />
      </div>
      <Card title="Income and expenses by month" description={`Last ${data.months.length} months, ${cur}. Reversals and adjustments are netted in.`}>
        <MonthlyChart months={data.months} currency={cur} />
      </Card>
    </Section>
  );
}
