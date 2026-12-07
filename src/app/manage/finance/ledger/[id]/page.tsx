import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Link2 } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Group, KV } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { dateTime, longDate, shortDate } from "@/platform/lib/dates";
import { formatMoney, toMajor } from "@/platform/money";
import { getEntry, ledgerOptions } from "@/modules/finance/queries";
import { KindBadge, SignedAmount } from "@/modules/finance/components/ledger-table";
import { EntryActions } from "@/modules/finance/components/entry-actions";
import { todayISO } from "@/platform/lib/dates";
import { adjustEntryAction, attachFilesAction, replaceEntryAction, reverseEntryAction } from "../../actions";

export const metadata: Metadata = { title: "Ledger entry" };

function size(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePagePermission("finance.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const e = await getEntry(actor, id);
  if (!e) notFound();
  const correctable = (e.kind === "INCOME" || e.kind === "EXPENSE") && !e.reversedBy;
  const canCorrect = correctable && actor.can("finance.entry.correct");
  const options = canCorrect ? await ledgerOptions() : null;
  const inv = options && e.documentId && !options.invoices.some((i) => i.id === e.documentId) && e.document ? [{ id: e.document.id, number: e.document.number ?? "", currency: e.currency, clientName: e.client?.name ?? null, projectId: e.projectId, dueMinor: e.effectiveMinor }] : [];

  const adjusted = e.corrections.some((c) => c.kind === "ADJUSTMENT");
  return (
    <Page
      title={`Entry #${e.entryNo}`}
      width="full"
      back={{ href: "/manage/finance/ledger", label: "Ledger" }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <KindBadge kind={e.kind} />
          {e.reversedBy && <Badge tone="warning">Reversed by #{e.reversedBy.entryNo}</Badge>}
          {adjusted && !e.reversedBy && <Badge tone="purple">Adjusted</Badge>}
          <span>{e.category.name}</span>
        </span>
      }
      actions={
        <EntryActions
          entryNo={e.entryNo}
          currency={e.currency}
          effectiveMinor={e.effectiveMinor}
          canCorrect={canCorrect}
          canAttach={actor.can("finance.entry.create")}
          options={options ? { ...options, invoices: [...options.invoices, ...inv] } : { categories: [], projects: [], people: [], clients: [], invoices: [] }}
          defaults={{
            kind: e.kind === "INCOME" ? "INCOME" : "EXPENSE",
            amount: String(toMajor(e.effectiveMinor, e.currency)),
            currency: e.currency,
            categoryId: e.categoryId,
            occurredOn: e.occurredOn.toISOString().slice(0, 10),
            projectId: e.projectId ?? undefined,
            clientId: e.clientId ?? undefined,
            employeeId: e.employeeId ?? undefined,
            documentId: e.documentId ?? undefined,
            method: e.method ?? undefined,
            reference: e.reference ?? undefined,
            description: e.description,
          }}
          today={todayISO()}
          reverse={reverseEntryAction.bind(null, e.id)}
          adjust={adjustEntryAction.bind(null, e.id, e.currency)}
          replace={replaceEntryAction.bind(null, e.id)}
          attachFiles={attachFilesAction.bind(null, e.id)}
        />
      }
    >
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-6">
          <section className="rounded-group border border-separator bg-surface p-5">
            <p className="text-subhead text-fg-2">{e.direction === "IN" ? "Money in" : "Money out"}</p>
            <SignedAmount direction={e.direction} amountMinor={e.amountMinor} currency={e.currency} className={`text-title font-bold ${e.reversedBy ? "line-through decoration-fg-3" : ""}`} />
            {(adjusted || e.reversedBy) && <p className="mt-1 text-subhead text-fg-2">Now counts as {formatMoney(e.effectiveMinor, e.currency)} after corrections.</p>}
            <p className="mt-3 text-body">{e.description}</p>
            {e.reason && (
              <p className="mt-2 rounded-control bg-press px-3 py-2 text-subhead">
                <span className="font-medium">Reason:</span> {e.reason}
              </p>
            )}
          </section>

          <Group title="Details">
            <KV label="Date">{longDate(e.occurredOn)}</KV>
            <KV label="Category">{e.category.name}</KV>
            <KV label="Project">{e.project ? <Link href={`/manage/projects/${e.project.id}?tab=finance`} className="text-accent hover:underline">{e.project.code} · {e.project.name}</Link> : null}</KV>
            <KV label="Client">{e.client ? <Link href={`/manage/clients/${e.client.id}`} className="text-accent hover:underline">{e.client.name}</Link> : null}</KV>
            <KV label="Staff">{e.employee?.fullName}</KV>
            <KV label="Invoice">{e.document ? <Link href={`/manage/documents/${e.document.id}`} className="text-accent hover:underline">{e.document.number}</Link> : null}</KV>
            <KV label="Method">{e.method}</KV>
            <KV label="Reference">{e.reference}</KV>
            <KV label="Recorded by">{e.createdBy}</KV>
            <KV label="Recorded at">{dateTime(e.createdAt)}</KV>
          </Group>

          <Group title="Attachments" footer={e.files.length ? undefined : "No files. Attach the bill or bank slip so the entry can be checked later."}>
            {e.files.length === 0 ? (
              <p className="px-4 py-3 text-subhead text-fg-2">None yet.</p>
            ) : (
              e.files.map((f) => (
                <a key={f.id} href={`/api/finance/files/${f.id}`} target="_blank" rel="noopener" className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                  <FileText className="size-5 shrink-0 text-fg-2" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-body">{f.name}</span>
                  <span className="shrink-0 text-subhead text-fg-2">{size(f.size)}</span>
                </a>
              ))
            )}
          </Group>
        </div>

        <div className="space-y-6">
          <Group title="History" description="How this entry relates to others. Nothing here is ever edited.">
            {e.reverses && (
              <Link href={`/manage/finance/ledger/${e.reverses.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                <Link2 className="size-4 text-fg-2" aria-hidden />
                <span className="text-body">Reverses entry #{e.reverses.entryNo}</span>
              </Link>
            )}
            {e.corrects && !e.reverses && (
              <Link href={`/manage/finance/ledger/${e.corrects.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                <Link2 className="size-4 text-fg-2" aria-hidden />
                <span className="text-body">{e.kind === "ADJUSTMENT" ? "Adjusts" : "Replaces"} entry #{e.corrects.entryNo}</span>
              </Link>
            )}
            <div className="px-4 py-3">
              <p className="text-body font-medium">#{e.entryNo} recorded</p>
              <p className="text-subhead text-fg-2">
                {shortDate(e.occurredOn)} · {formatMoney(e.amountMinor, e.currency)} · {e.createdBy}
              </p>
            </div>
            {e.corrections.map((c) => (
              <Link key={c.id} href={`/manage/finance/ledger/${c.id}`} className="block px-4 py-3 hover:bg-hover">
                <p className="text-body font-medium">
                  #{c.entryNo} {c.kind === "ADJUSTMENT" ? "adjustment" : c.kind === "REVERSAL" ? "reversal" : "replacement"}{" "}
                  <span className="num font-normal text-fg-2">
                    {c.direction === "IN" ? "+" : "−"}
                    {formatMoney(c.amountMinor, e.currency)}
                  </span>
                </p>
                <p className="text-subhead text-fg-2">
                  {shortDate(c.occurredOn)}
                  {c.reason ? ` · ${c.reason}` : ""}
                </p>
              </Link>
            ))}
            {e.reversedBy && !e.corrections.some((c) => c.id === e.reversedBy!.id) && (
              <Link href={`/manage/finance/ledger/${e.reversedBy.id}`} className="block px-4 py-3 hover:bg-hover">
                <p className="text-body font-medium">#{e.reversedBy.entryNo} reversal</p>
                <p className="text-subhead text-fg-2">
                  {shortDate(e.reversedBy.occurredOn)}
                  {e.reversedBy.reason ? ` · ${e.reversedBy.reason}` : ""}
                </p>
              </Link>
            )}
          </Group>

          <Group title="Tamper check" footer="Each entry's fingerprint includes the one before it, so a changed or deleted row breaks the chain. Run Check integrity on the ledger to verify all of them.">
            <KV label="Fingerprint">
              <span className="font-mono text-footnote break-all">{e.hash}</span>
            </KV>
            <KV label="Previous">
              <span className="font-mono text-footnote break-all">{e.prevHash}</span>
            </KV>
          </Group>
        </div>
      </div>
    </Page>
  );
}
