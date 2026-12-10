import type { Metadata } from "next";
import Link from "next/link";
import { Download, ScrollText } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { AUDIT_AREAS, auditPeople, listAudit, type AuditRow } from "@/modules/audit/queries";
import { DateRangeParams } from "@/modules/finance/components/date-range";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { Empty } from "@/platform/ui/empty";
import { ParamSelect, SearchField } from "@/platform/ui/search";
import { withParam } from "@/platform/lib/url";
import { dateTime, longDate, relativeTime, todayISO } from "@/platform/lib/dates";

export const metadata: Metadata = { title: "Audit trail" };

const AREA_OF = new Map<string, string>(Object.values(AUDIT_AREAS).flatMap((a) => a.entities.map((e) => [e as string, a.label] as const)));

/** Groups rows by Dhaka calendar day, newest first. */
function byDay(rows: AuditRow[]) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });
  const out: { day: string; rows: AuditRow[] }[] = [];
  for (const r of rows) {
    const day = fmt.format(r.at);
    const last = out.at(-1);
    if (last?.day === day) last.rows.push(r);
    else out.push({ day, rows: [r] });
  }
  return out;
}

function Details({ data }: { data: unknown }) {
  if (data === null || data === undefined) return null;
  const entries = typeof data === "object" && !Array.isArray(data) ? Object.entries(data as Record<string, unknown>) : null;
  return (
    <details className="mt-1.5 text-footnote">
      <summary className="cursor-pointer text-accent">Details</summary>
      {entries ? (
        <dl className="mt-1.5 grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-control bg-press px-3 py-2">
          {entries.map(([k, v]) => {
            const change = v && typeof v === "object" && "from" in v && "to" in v ? (v as { from: unknown; to: unknown }) : null;
            return (
              <div key={k} className="contents">
                <dt className="text-fg-2">{k}</dt>
                <dd className="min-w-0 break-words text-fg">
                  {change ? (
                    <>
                      <span className="text-fg-2 line-through">{String(change.from ?? "empty")}</span> → {String(change.to ?? "empty")}
                    </>
                  ) : typeof v === "object" ? (
                    <code className="whitespace-pre-wrap">{JSON.stringify(v)}</code>
                  ) : (
                    String(v)
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <pre className="mt-1.5 overflow-x-auto rounded-control bg-press px-3 py-2">{JSON.stringify(data, null, 2)}</pre>
      )}
    </details>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePagePermission("audit.view");
  const sp = await searchParams;
  const [data, people] = await Promise.all([listAudit(actor, sp), auditPeople(actor)]);
  const base = "/manage/audit";
  const exportQuery = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "page" && typeof v === "string" && v) as [string, string][]).toString();
  const filtered = Object.entries(sp).some(([k, v]) => k !== "page" && v);

  return (
    <Page
      title="Audit trail"
      width="full"
      subtitle="Every change in BOS: who did it, when and from where. Rows can't be edited or deleted."
      actions={
        <Button asChild size="sm" variant="secondary">
          <a href={`${base}/export${exportQuery ? `?${exportQuery}` : ""}`} download>
            <Download /> Export CSV
          </a>
        </Button>
      }
    >
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center">
        <SearchField placeholder="Search what happened" className="xl:w-72" />
        <div className="grid gap-3 sm:grid-cols-2 xl:flex">
          <ParamSelect param="area" label="Area" className="xl:w-56">
            <option value="">Everything</option>
            {Object.entries(AUDIT_AREAS).map(([k, a]) => (
              <option key={k} value={k}>
                {a.label}
              </option>
            ))}
          </ParamSelect>
          <ParamSelect param="person" label="Who" className="xl:w-56">
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </ParamSelect>
        </div>
        <DateRangeParams max={todayISO()} />
        {filtered && (
          <Link href={base} className="text-subhead text-accent xl:ml-auto">
            Clear filters
          </Link>
        )}
      </div>

      <p className="mb-3 text-subhead text-fg-2">
        {data.total.toLocaleString("en-US")} {data.total === 1 ? "event" : "events"}
        {sp.entityId && " for one record"}
      </p>

      {data.rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<ScrollText />} title={filtered ? "Nothing matches" : "Nothing recorded yet"}>
            {filtered ? "Try a wider date range or clear the filters." : "Changes appear here as people use BOS."}
          </Empty>
        </div>
      ) : (
        <div className="space-y-6">
          {byDay(data.rows).map((g) => (
            <section key={g.day}>
              <h2 className="sticky top-14 z-10 -mx-1 mb-2 bg-bg/90 px-1 py-1 text-subhead font-semibold text-fg-2 backdrop-blur">{longDate(g.day)}</h2>
              <ol className="divide-y divide-separator overflow-hidden rounded-group border border-separator bg-surface">
                {g.rows.map((r) => (
                  <li key={r.id} className="grid gap-x-4 gap-y-0.5 px-4 py-3 sm:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,14rem)]">
                    <time dateTime={r.at.toISOString()} title={dateTime(r.at)} className="num text-subhead text-fg-2">
                      {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" }).format(r.at)}
                    </time>
                    <div className="min-w-0">
                      <p className="text-body">
                        {r.href ? (
                          <Link href={r.href} className="hover:text-accent">
                            {r.summary ?? r.action}
                          </Link>
                        ) : (
                          (r.summary ?? r.action)
                        )}
                      </p>
                      <p className="text-footnote text-fg-2">
                        <Link href={withParam(base, sp, "person", r.actorId ?? undefined)} className="font-medium text-fg hover:text-accent">
                          {r.actorName}
                        </Link>
                        {" · "}
                        {AREA_OF.get(r.entity) ?? r.entity}
                        {" · "}
                        <code className="text-fg-3">{r.action}</code>
                      </p>
                      <Details data={r.data} />
                    </div>
                    <p className="hidden truncate text-right text-footnote text-fg-3 sm:block" title={r.userAgent ?? undefined}>
                      {r.ip ?? ""}
                      <span className="block">{relativeTime(r.at)}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {data.pages > 1 && (
            <nav className="flex items-center justify-between" aria-label="Pages">
              <span className="text-subhead text-fg-2">
                Page {data.page} of {data.pages}
              </span>
              <span className="flex gap-2">
                {data.page > 1 && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={withParam(base, sp, "page", String(data.page - 1))}>Newer</Link>
                  </Button>
                )}
                {data.page < data.pages && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={withParam(base, sp, "page", String(data.page + 1))}>Older</Link>
                  </Button>
                )}
              </span>
            </nav>
          )}
        </div>
      )}
    </Page>
  );
}
