import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, ExternalLink, Link2, Mail, ReceiptText, Share2 } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Sheet } from "@/platform/ui/sheet";
import { Badge } from "@/platform/ui/badge";
import { CopyButton, F, FormSheet, WhatsAppButton, type FormAction } from "@/platform/ui/form";
import { dateTime, shortDate, todayISO } from "@/platform/lib/dates";
import { currencySymbol, formatMoney } from "@/platform/money";
import { documentTotal, termAmount } from "../model";
import type { StudioDocument } from "../queries";
import type { StudioPerms } from "./studio";

type ShareResult = { url: string; message: string; phone: string | null; email: string | null; days: number };

export function ShareSheet({
  open,
  onOpenChange,
  doc,
  shareAction,
  revokeAction,
  onEmail,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  doc: StudioDocument;
  shareAction: (days: number) => Promise<ActionResult<ShareResult>>;
  revokeAction: (id: string) => Promise<ActionResult<void>>;
  onEmail: () => void;
}) {
  const router = useRouter();
  const [days, setDays] = useState(30);
  const [link, setLink] = useState<ShareResult | null>(null);
  const [pending, start] = useTransition();
  const active = doc.shareLinks.filter((l) => !l.revokedAt && (!l.expiresAt || new Date(l.expiresAt) > new Date()));
  const canNativeShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) setLink(null);
        onOpenChange(o);
      }}
      title={`Share ${doc.number}`}
      description="A private link to the issued PDF. Anyone with the link can view and download it; no login needed."
    >
      <div className="space-y-5">
        {!link ? (
          <div className="space-y-3">
            <F name="days" label="Link works for" htmlFor="share-days">
              <Select id="share-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
                <option value={365}>1 year</option>
              </Select>
            </F>
            <Button
              pending={pending}
              onClick={() =>
                start(async () => {
                  const r = await shareAction(days);
                  if (r.ok) {
                    setLink(r.data);
                    router.refresh();
                  } else toast.error(r.error);
                })
              }
            >
              <Link2 /> Create link
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-[10px] bg-grouped p-3">
              <p className="break-all text-subhead">{link.url}</p>
              <p className="mt-1 text-footnote text-fg-2">Works for {link.days} days. Copy it now: for security it can’t be shown again (you can always make a new one).</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={link.url} />
              <WhatsAppButton phone={link.phone} text={link.message} label={link.phone ? "WhatsApp the client" : "Send on WhatsApp"} />
              {canNativeShare && (
                <Button size="sm" variant="secondary" onClick={() => navigator.share({ title: doc.number ?? "Document", text: link.message, url: link.url }).catch(() => {})}>
                  <Share2 /> More…
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={onEmail}>
                <Mail /> Email with PDF
              </Button>
            </div>
          </div>
        )}

        {doc.shareLinks.length > 0 && (
          <section>
            <h3 className="pb-2 text-subhead font-semibold text-fg-2">Links ({active.length} active)</h3>
            <ul className="inset-rows rounded-group border border-separator">
              {doc.shareLinks.map((l) => {
                const expired = l.expiresAt && new Date(l.expiresAt) < new Date();
                return (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-body">
                        Rev {l.revision} · made {shortDate(l.createdAt)}
                      </span>
                      <span className="block text-footnote text-fg-2">
                        {l.viewCount ? `Opened ${l.viewCount} time${l.viewCount === 1 ? "" : "s"}, last ${dateTime(l.lastViewedAt)}` : "Not opened yet"}
                        {l.expiresAt && !l.revokedAt && !expired ? ` · until ${shortDate(l.expiresAt)}` : ""}
                      </span>
                    </span>
                    {l.revokedAt ? (
                      <Badge>Turned off</Badge>
                    ) : expired ? (
                      <Badge>Expired</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger-plain"
                        onClick={async () => {
                          const r = await revokeAction(l.id);
                          if (r.ok) {
                            toast.success("Link turned off");
                            router.refresh();
                          } else toast.error(r.error);
                        }}
                      >
                        Turn off
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}

export function EmailSheet({ open, onOpenChange, doc, company, emailAction }: { open: boolean; onOpenChange: (o: boolean) => void; doc: StudioDocument; company: string; emailAction: FormAction<void> }) {
  const label = doc.kind === "INVOICE" ? "invoice" : doc.kind === "RECEIPT" ? "money receipt" : "quotation";
  const name = doc.model.clientName || doc.client?.name || "";
  return (
    <FormSheet open={open} onOpenChange={onOpenChange} title={`Email ${doc.number}`} description="The PDF is attached, with a link to view it online." submitLabel="Send email" action={emailAction}>
      <F name="to" label="To" htmlFor="em-to">
        <Input id="em-to" name="to" type="email" required defaultValue={doc.client?.email ?? ""} />
      </F>
      <F name="subject" label="Subject" htmlFor="em-subject">
        <Input id="em-subject" name="subject" required maxLength={200} defaultValue={`${label[0].toUpperCase()}${label.slice(1)} ${doc.number} from ${company}`} />
      </F>
      <F name="message" label="Message" htmlFor="em-msg">
        <Textarea
          id="em-msg"
          name="message"
          rows={6}
          defaultValue={`Dear ${name || "Sir/Madam"},\n\nPlease find our ${label} ${doc.number}${doc.model.projectName ? ` for ${doc.model.projectName}` : ""} attached.\n\nBest regards,\n${company}`}
        />
      </F>
    </FormSheet>
  );
}

export function PaymentSheet({
  open,
  onOpenChange,
  doc,
  due,
  paymentAction,
  receiptAction,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  doc: StudioDocument;
  due: number;
  paymentAction: FormAction<{ entryId: string; fullyPaid: boolean }>;
  receiptAction: (entryId: string) => Promise<ActionResult<{ id: string }>>;
}) {
  const router = useRouter();
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Record payment for ${doc.number}`}
      description={`Still due: ${formatMoney(due, doc.currency)}. The payment goes into the finance ledger as income for this project.`}
      submitLabel="Record payment"
      action={paymentAction}
      onSuccess={(d) =>
        toast.success(d.fullyPaid ? "Invoice fully paid" : "Payment recorded", {
          action: {
            label: "Make receipt",
            onClick: async () => {
              const r = await receiptAction(d.entryId);
              if (r.ok) router.push(`/manage/documents/${r.data.id}`);
              else toast.error(r.error);
            },
          },
          duration: 10000,
        })
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="amount" label={`Amount (${currencySymbol(doc.currency)})`} htmlFor="pay-amount">
          <Input id="pay-amount" name="amount" inputMode="decimal" required defaultValue={formatMoney(due, doc.currency, "none")} className="num" />
        </F>
        <F name="occurredOn" label="Received on" htmlFor="pay-date">
          <Input id="pay-date" name="occurredOn" type="date" required max={todayISO()} defaultValue={todayISO()} />
        </F>
      </div>
      <F name="method" label="Method" htmlFor="pay-method">
        <Select id="pay-method" name="method" defaultValue="Bank transfer">
          {["Bank transfer", "bKash", "Nagad", "Rocket", "Cash", "Card", "Cheque", "Other"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Select>
      </F>
      <F name="reference" label="Reference" optional hint="Transaction ID, cheque number…" htmlFor="pay-ref">
        <Input id="pay-ref" name="reference" maxLength={120} />
      </F>
      <F name="note" label="Note" optional htmlFor="pay-note">
        <Input id="pay-note" name="note" maxLength={500} />
      </F>
    </FormSheet>
  );
}

export function InvoiceFromQuoteSheet({ open, onOpenChange, doc, invoiceAction }: { open: boolean; onOpenChange: (o: boolean) => void; doc: StudioDocument; invoiceAction: FormAction<{ id: string }> }) {
  const router = useRouter();
  const m = doc.issuedModel ?? doc.model;
  const total = documentTotal(m);
  const terms = m.blocks.flatMap((b) => (b.type === "paymentTerms" && !b.hidden ? b.items : []));
  const invoiced = doc.derived.filter((d) => d.kind === "INVOICE" && d.status !== "VOID");
  const [term, setTerm] = useState(terms[invoiced.length]?.id ?? terms[0]?.id ?? "full");
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Invoice from ${doc.number}`}
      description={`Quotation total ${formatMoney(total, m.currency)}. The invoice opens as a draft you can check before issuing.`}
      submitLabel="Create invoice"
      action={invoiceAction}
      onSuccess={(d) => router.push(`/manage/documents/${d.id}`)}
    >
      <fieldset className="space-y-2">
        <legend className="mb-1 text-subhead font-medium text-fg-2">What to invoice</legend>
        {terms.map((t) => {
          const amt = termAmount(t, total);
          return (
            <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-separator px-3 py-2.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="radio" name="term" value={t.id} checked={term === t.id} onChange={() => setTerm(t.id)} className="accent-[var(--accent)]" />
              <span className="flex-1">
                <span className="block text-body font-medium">{t.label}</span>
                {t.text && <span className="block text-footnote text-fg-2">{t.text}</span>}
              </span>
              {amt !== null && <span className="num text-body font-semibold">{formatMoney(amt, m.currency)}</span>}
            </label>
          );
        })}
        <label className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-separator px-3 py-2.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
          <input type="radio" name="term" value="full" checked={term === "full"} onChange={() => setTerm("full")} className="accent-[var(--accent)]" />
          <span className="flex-1 text-body font-medium">Full amount, item by item</span>
          <span className="num text-body font-semibold">{formatMoney(total, m.currency)}</span>
        </label>
        <label className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-separator px-3 py-2.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
          <input type="radio" name="term" value="custom" checked={term === "custom"} onChange={() => setTerm("custom")} className="accent-[var(--accent)]" />
          <span className="flex-1 text-body font-medium">Another percentage</span>
        </label>
        {term === "custom" && (
          <F name="percent" label="Percent of the total" htmlFor="inv-pct">
            <Input id="inv-pct" name="percent" type="number" min={1} max={100} step="0.01" required defaultValue={25} className="w-32" />
          </F>
        )}
      </fieldset>
      {invoiced.length > 0 && (
        <p className="text-footnote text-fg-2">
          Already invoiced: {invoiced.map((d) => `${d.number ?? "draft"} (${formatMoney(d.totalMinor, m.currency)})`).join(", ")}
        </p>
      )}
    </FormSheet>
  );
}

/** Revisions, payments, share links and related documents. */
export function RecordPanel({
  doc,
  perms,
  onShare,
  onPayment,
  receiptAction,
  canOpenClient = true,
}: {
  doc: StudioDocument;
  perms: StudioPerms;
  /** The client record opens only for people who can see clients. */
  canOpenClient?: boolean;
  onShare: () => void;
  onPayment: () => void;
  receiptAction: (entryId: string) => Promise<ActionResult<{ id: string }>>;
  revokeAction: (id: string) => Promise<ActionResult<void>>;
}) {
  const router = useRouter();
  const due = doc.totalMinor - doc.receivedMinor;
  const kindName = (k: string) => (k === "INVOICE" ? "Invoice" : k === "RECEIPT" ? "Receipt" : "Quotation");
  return (
    <div className="space-y-6 p-4 md:p-5">
      {doc.kind === "INVOICE" && doc.status !== "DRAFT" && doc.showsPayments && (
        <section className="rounded-group border border-separator bg-surface p-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-footnote text-fg-2">Invoiced</p>
              <p className="num text-headline font-semibold">{formatMoney(doc.totalMinor, doc.currency)}</p>
            </div>
            <div>
              <p className="text-footnote text-fg-2">Received</p>
              <p className="num text-headline font-semibold text-success">{formatMoney(doc.receivedMinor, doc.currency)}</p>
            </div>
            <div>
              <p className="text-footnote text-fg-2">Due</p>
              <p className={`num text-headline font-semibold ${due > 0 ? "text-warning" : ""}`}>{formatMoney(Math.max(due, 0), doc.currency)}</p>
            </div>
          </div>
          {perms.pay && due > 0 && doc.status === "ISSUED" && (
            <Button className="mt-3 w-full" onClick={onPayment}>
              Record payment
            </Button>
          )}
          {doc.payments.length > 0 && (
            <ul className="inset-rows mt-3 rounded-group border border-separator">
              {doc.payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="num block text-body font-medium">
                      {p.direction === "OUT" ? "−" : ""}
                      {formatMoney(p.amountMinor, doc.currency)}
                      {p.reversed && <Badge className="ml-2">Reversed</Badge>}
                    </span>
                    <span className="block text-footnote text-fg-2">
                      {shortDate(p.occurredOn)} · {p.method ?? "—"}
                      {p.reference ? ` · ${p.reference}` : ""} · entry #{p.entryNo}
                    </span>
                  </span>
                  {p.direction === "IN" && !p.reversed && perms.invoice && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const r = await receiptAction(p.id);
                        if (r.ok) router.push(`/manage/documents/${r.data.id}`);
                        else toast.error(r.error);
                      }}
                    >
                      <ReceiptText /> Receipt
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section>
        <h3 className="px-1 pb-2 text-subhead font-semibold text-fg-2">Issued versions</h3>
        {doc.issues.length === 0 ? (
          <p className="rounded-group border border-separator bg-surface px-4 py-3 text-body text-fg-2">Not issued yet. Issuing gives it its number and freezes this version.</p>
        ) : (
          <ul className="inset-rows rounded-group border border-separator bg-surface">
            {doc.issues.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium">
                    {doc.number} · Rev {i.revision}
                  </span>
                  <span className="block text-footnote text-fg-2">
                    {dateTime(i.issuedAt)} by {i.issuedBy} · {formatMoney(i.totalMinor, doc.currency)}
                  </span>
                </span>
                <Button size="icon-sm" variant="ghost" asChild aria-label={`Open rev ${i.revision}`}>
                  <a href={`/api/documents/${doc.id}/file?rev=${i.revision}&inline=1`} target="_blank" rel="noopener">
                    <ExternalLink />
                  </a>
                </Button>
                <Button size="icon-sm" variant="ghost" asChild aria-label={`Download rev ${i.revision}`}>
                  <a href={`/api/documents/${doc.id}/file?rev=${i.revision}`}>
                    <Download />
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {doc.issues.length > 0 && doc.status !== "VOID" && (
        <section>
          <div className="flex items-center justify-between px-1 pb-2">
            <h3 className="text-subhead font-semibold text-fg-2">Share links</h3>
            <Button size="sm" variant="ghost" onClick={onShare}>
              <Share2 /> Share
            </Button>
          </div>
          {doc.shareLinks.length === 0 ? (
            <p className="rounded-group border border-separator bg-surface px-4 py-3 text-body text-fg-2">No links yet.</p>
          ) : (
            <ul className="inset-rows rounded-group border border-separator bg-surface">
              {doc.shareLinks.map((l) => (
                <li key={l.id} className="px-4 py-2.5">
                  <span className="block text-body">
                    Rev {l.revision} · {shortDate(l.createdAt)} {l.revokedAt ? "· turned off" : ""}
                  </span>
                  <span className="block text-footnote text-fg-2">{l.viewCount ? `Opened ${l.viewCount}×, last ${dateTime(l.lastViewedAt)}` : "Not opened yet"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(doc.source || doc.derived.length > 0) && (
        <section>
          <h3 className="px-1 pb-2 text-subhead font-semibold text-fg-2">Related documents</h3>
          <ul className="inset-rows rounded-group border border-separator bg-surface">
            {doc.source && (
              <li>
                <a href={`/manage/documents/${doc.source.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover">
                  <span className="flex-1 text-body">Made from {kindName(doc.source.kind).toLowerCase()} {doc.source.number ?? "(draft)"}</span>
                </a>
              </li>
            )}
            {doc.derived.map((d) => (
              <li key={d.id}>
                <a href={`/manage/documents/${d.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">
                      {kindName(d.kind)} {d.number ?? "(draft)"}
                    </span>
                    <span className="block truncate text-footnote text-fg-2">{d.title}</span>
                  </span>
                  <span className="num text-body">{formatMoney(d.totalMinor, doc.currency)}</span>
                  {d.status === "DRAFT" ? <Badge>Draft</Badge> : d.status === "VOID" ? <Badge tone="danger">Void</Badge> : <Badge tone="accent">Issued</Badge>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {((doc.client && canOpenClient) || doc.project) && (
        <section>
          <h3 className="px-1 pb-2 text-subhead font-semibold text-fg-2">Linked records</h3>
          <ul className="inset-rows rounded-group border border-separator bg-surface">
            {doc.client && canOpenClient && (
              <li>
                <a href={`/manage/clients/${doc.client.id}`} className="block px-4 py-2.5 text-body hover:bg-hover">
                  Client: {doc.client.name}
                </a>
              </li>
            )}
            {doc.project && (
              <li>
                <a href={`/manage/projects/${doc.project.id}`} className="block px-4 py-2.5 text-body hover:bg-hover">
                  Project: {doc.project.name} ({doc.project.code})
                </a>
              </li>
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
