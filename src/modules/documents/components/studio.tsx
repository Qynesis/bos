"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  GripVertical,
  LayoutTemplate,
  Loader2,
  Lock,
  Mail,
  MoreHorizontal,
  Plus,
  ReceiptText,
  RotateCcw,
  Send,
  Share2,
  Trash2,
  XCircle,
  Presentation,
} from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Badge, InternalBadge } from "@/platform/ui/badge";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/platform/ui/controls";
import { ConfirmAction, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { cn } from "@/platform/ui/cn";
import { formatMoney } from "@/platform/money";
import { BLOCK_LABELS, documentTotal, type Block, type BlockType, type DocumentModel } from "../model";
import { blockExtras, makeResolver } from "../resolve";
import type { StudioDocument } from "../queries";
import { DocStatusBadge } from "./status";
import { AreaIn, Label, NumIn, SelectIn, TextIn, Toggle } from "./fields";
import {
  BulletsEditor,
  ClosingEditor,
  ImageEditor,
  PricingEditor,
  RichTextEditor,
  SignaturesEditor,
  SpacerEditor,
  TableEditor,
  TermsEditor,
  newBlock,
  type Internal,
  type StudioOpts,
} from "./block-editors";
import { PdfPreview } from "./pdf-preview";
import { EmailSheet, InvoiceFromQuoteSheet, PaymentSheet, RecordPanel, ShareSheet } from "./studio-sheets";
import { SaveAsTemplateSheet } from "@/modules/settings/components/templates";

const KIND_LABEL = { QUOTATION: "Quotation", INVOICE: "Invoice", RECEIPT: "Money receipt" } as const;

const KIND_WORD = { QUOTATION: "quotation", INVOICE: "invoice", RECEIPT: "receipt" } as const;

export type StudioActions = {
  saveAction: (input: { model: unknown; internal?: unknown; title?: string; clientId?: string | null; projectId?: string | null; base?: string }) => Promise<ActionResult<{ savedAt: string }>>;
  issueAction: () => Promise<ActionResult<{ number: string; revision: number }>>;
  acceptAction: () => Promise<ActionResult<undefined | void>>;
  voidAction: FormAction<void>;
  deleteAction: () => Promise<ActionResult<void>>;
  duplicateAction: () => Promise<ActionResult<{ id: string }>>;
  invoiceAction: FormAction<{ id: string }>;
  paymentAction: FormAction<{ entryId: string; fullyPaid: boolean }>;
  receiptAction: (entryId: string) => Promise<ActionResult<{ id: string }>>;
  shareAction: (days: number) => Promise<ActionResult<{ url: string; message: string; phone: string | null; email: string | null; days: number }>>;
  revokeAction: (linkId: string) => Promise<ActionResult<void>>;
  emailAction: FormAction<void>;
};

export type TemplateTools = {
  templates: { id: string; name: string; isDefault: boolean }[];
  saveAction: FormAction<{ id: string; name: string }>;
  /** Set while this draft is a scratch copy for editing a template's layout. */
  editing: { id: string; name: string } | null;
  finishAction: (() => Promise<ActionResult<{ id: string }> | undefined>) | null;
};

export type StudioPerms = { edit: boolean; issue: boolean; void: boolean; pay: boolean; invoice: boolean };

const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

type SaveState = "saved" | "dirty" | "saving" | "error" | "stale";

export function Studio({
  doc,
  opts,
  perms,
  previewUrl,
  backHref,
  clientMode = false,
  templateTools = null,
  ...actions
}: {
  doc: StudioDocument;
  opts: StudioOpts & {
    clients: { id: string; name: string; code: string }[];
    projects: { id: string; name: string; code: string; clientId: string | null }[];
    /** May link the document to client and project records (off when making own invoices for new clients). */
    canLink?: boolean;
    canSeeClients?: boolean;
  };
  perms: StudioPerms;
  previewUrl: string;
  backHref: string;
  clientMode?: boolean;
  templateTools?: TemplateTools | null;
} & StudioActions) {
  const router = useRouter();
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia("(min-width: 1024px)").matches, () => true);
  const [model, setModel] = useState<DocumentModel>(doc.model);
  const [internal, setInternalState] = useState<Internal | null>(doc.internal);
  const [title, setTitleState] = useState(doc.title);
  const [clientId, setClientId] = useState(doc.clientId);
  const [projectId, setProjectId] = useState(doc.projectId);
  const [save, setSave] = useState<SaveState>("saved");
  const [pane, setPane] = useState<"edit" | "preview" | "record">("edit");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [sheet, setSheet] = useState<null | "share" | "email" | "payment" | "invoice" | "template">(null);
  const [finishing, startFinish] = useTransition();
  const editingTemplate = clientMode ? null : (templateTools?.editing ?? null);
  const [issuing, startIssue] = useTransition();

  const locked = doc.status === "VOID" || doc.status === "ACCEPTED" || !perms.edit;
  const issued = doc.issuedModel !== null;
  const unissued = issued && JSON.stringify(model) !== JSON.stringify(doc.issuedModel);
  const kindWord = KIND_WORD[doc.kind];
  const total = documentTotal(model);
  const due = doc.totalMinor - doc.receivedMinor;

  // ── autosave ──
  const latest = useRef({ model, internal, title, clientId, projectId });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<boolean> | null>(null);
  // The version this editor is based on. A server refresh (issue, payment, …) moves it forward.
  const base = useRef(doc.updatedAt);
  const stale = useRef(false);
  useEffect(() => {
    if (doc.updatedAt > base.current) base.current = doc.updatedAt;
  }, [doc.updatedAt]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inflight.current) await inflight.current;
    if (stale.current) return false;
    const snap = latest.current;
    setSave("saving");
    const p = actions
      .saveAction({ model: snap.model, internal: snap.internal ?? undefined, title: snap.title.trim() || undefined, clientId: snap.clientId, projectId: snap.projectId, base: base.current })
      .then((res) => {
        if (res.ok) {
          base.current = res.data.savedAt;
          // Only "saved" if nothing changed while saving.
          setSave(latest.current === snap ? "saved" : "dirty");
          return true;
        }
        if (res.fields?.base === "stale") {
          // Stop autosaving: every further save would be refused too. The indicator offers a reload.
          stale.current = true;
          setSave("stale");
          toast.error(res.error, { duration: 15_000 });
          return false;
        }
        setSave("error");
        toast.error(res.error);
        return false;
      })
      .catch(() => {
        setSave("error");
        return false;
      });
    inflight.current = p;
    const ok = await p;
    inflight.current = null;
    return ok;
  }, [actions]);

  function schedule(patch: Partial<typeof latest.current>) {
    latest.current = { ...latest.current, ...patch };
    if (stale.current) return;
    setSave("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }
  function update(next: DocumentModel) {
    if (locked) return;
    setModel(next);
    schedule({ model: next });
  }
  const set = <K extends keyof DocumentModel>(k: K, v: DocumentModel[K]) => update({ ...model, [k]: v });
  const setInternal = (i: Internal) => {
    setInternalState(i);
    schedule({ internal: i });
  };
  const setBlock = (b: Block) => update({ ...model, blocks: model.blocks.map((x) => (x.id === b.id ? b : x)) });

  const r = useMemo(() => makeResolver(model, { number: doc.number, revision: doc.revision, company: model.header.companyName, draft: true }), [model, doc.number, doc.revision]);

  // ── preview ──
  const previewBody = useMemo(() => JSON.stringify({ model, asIssued: issued && !unissued }), [model, issued, unissued]);

  // ── drag & drop ──
  const dndId = useId(); // stable dnd-kit aria ids between server and client
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = model.blocks.findIndex((b) => b.id === active.id);
    const to = model.blocks.findIndex((b) => b.id === over.id);
    update({ ...model, blocks: arrayMove(model.blocks, from, to) });
  }

  // ── actions ──
  async function run<T>(fn: () => Promise<ActionResult<T>>, after?: (d: T) => void) {
    const res = await fn();
    if (res.ok) {
      if (res.message) toast.success(res.message);
      after?.(res.data);
      router.refresh();
    } else toast.error(res.error);
  }

  function issue() {
    startIssue(async () => {
      if (!(await flush())) return;
      const res = await actions.issueAction();
      if (res.ok) {
        toast.success(res.data.revision > 1 ? `Revision ${res.data.revision} of ${res.data.number} issued` : `${kindWord[0].toUpperCase()}${kindWord.slice(1)} ${res.data.number} issued`);
        router.refresh();
      } else toast.error(res.error);
    });
  }

  function discard() {
    if (!doc.issuedModel) return;
    setModel(doc.issuedModel);
    schedule({ model: doc.issuedModel });
  }

  const issueLabel = !issued ? `Issue ${kindWord}` : `Issue revision ${doc.revision + 1}`;
  const showIssue = perms.issue && !locked && (!issued || unissued) && !editingTemplate;
  const fileHref = (format: "pdf" | "docx", draft = false) => `/api/documents/${doc.id}/file?format=${format}${draft ? "&draft=1" : ""}`;

  const editor = (
    <fieldset disabled={locked} className="min-w-0 space-y-3 p-4 md:p-5">
      <DetailsCard model={model} set={set} doc={doc} opts={opts} clientId={clientId} projectId={projectId} clientMode={clientMode || opts.canLink === false}
        onClient={(id, name) => {
          setClientId(id);
          const next = { ...model, clientName: name ?? model.clientName };
          setModel(next);
          schedule({ clientId: id, model: next });
        }}
        onProject={(id, name, cid) => {
          setProjectId(id);
          const next = { ...model, projectName: name ?? model.projectName };
          setModel(next);
          const patch: Partial<typeof latest.current> = { projectId: id, model: next };
          if (cid) {
            setClientId(cid);
            patch.clientId = cid;
            const c = opts.clients.find((x) => x.id === cid);
            if (c) next.clientName = c.name;
          }
          schedule(patch);
        }}
      />
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={model.blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          {model.blocks.map((b, i) => (
            <BlockCard
              key={b.id}
              b={b}
              index={i}
              count={model.blocks.length}
              open={open[b.id] ?? !["spacer", "pageBreak"].includes(b.type)}
              setOpen={(v) => setOpen((o) => ({ ...o, [b.id]: v }))}
              title={r(b.title, blockExtras(b))}
              locked={locked}
              onChange={setBlock}
              onMove={(d) => update({ ...model, blocks: arrayMove(model.blocks, i, i + d) })}
              onRemove={() => update({ ...model, blocks: model.blocks.filter((x) => x.id !== b.id) })}
              onDuplicate={() => {
                const copy = { ...structuredClone(b), id: newBlock(b.type).id };
                const next = [...model.blocks];
                next.splice(i + 1, 0, copy);
                update({ ...model, blocks: next });
              }}
            >
              <BlockBody b={b} set={setBlock} m={model} opts={opts} internal={clientMode || doc.kind !== "QUOTATION" ? null : internal} setInternal={setInternal} />
            </BlockCard>
          ))}
        </SortableContext>
      </DndContext>
      {!locked && <AddSection onAdd={(t) => {
        const nb = newBlock(t);
        // New sections go above the closing line and signatures when those end the document.
        const tail = model.blocks.findIndex((b, idx) => idx >= model.blocks.length - 2 && (b.type === "closing" || b.type === "signatures"));
        const blocks = [...model.blocks];
        blocks.splice(tail === -1 ? blocks.length : tail, 0, nb);
        update({ ...model, blocks });
        setOpen((o) => ({ ...o, [nb.id]: true }));
      }} />}
      <LayoutCard model={model} set={set} update={update} />
      {internal && !clientMode && doc.kind === "QUOTATION" && (
        <section className="rounded-group border border-purple/30 bg-surface p-4">
          <p className="mb-2 flex items-center gap-2 text-headline font-semibold">
            Internal notes <InternalBadge />
          </p>
          <AreaIn value={internal.notes} onChange={(notes) => setInternal({ ...internal, notes })} placeholder="Negotiation notes, what the client pushed back on, our assumptions…" aria-label="Internal notes" />
        </section>
      )}
    </fieldset>
  );

  const preview = (
    <PdfPreview url={previewUrl} body={previewBody} className="px-3 py-6 md:px-8 md:py-10" />
  );

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col md:h-dvh">
      {/* toolbar */}
      <header className="material z-20 flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-separator px-3 py-2 md:px-5">
        <Link href={backHref} className="-ml-1 flex items-center rounded-full py-1.5 pl-0.5 pr-2 text-body text-accent hover:bg-accent-soft" aria-label="Back to the list">
          <ChevronLeft className="size-5" />
          <span className="hidden xl:inline">{clientMode ? "Back" : opts.canLink === false ? "My invoices" : "Quotes & invoices"}</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="hidden shrink-0 text-fg-2 sm:inline">{doc.kind === "QUOTATION" ? <FileText className="size-5" /> : doc.kind === "INVOICE" ? <ReceiptText className="size-5" /> : <FileCheck2 className="size-5" />}</span>
          <div className="min-w-0">
            <input
              value={title}
              disabled={locked || clientMode}
              onChange={(e) => {
                setTitleState(e.target.value);
                schedule({ title: e.target.value });
              }}
              aria-label="Document name (internal)"
              className="w-full min-w-0 truncate rounded-[6px] bg-transparent px-1 text-headline font-semibold hover:bg-hover focus:bg-hover focus:outline-none disabled:hover:bg-transparent"
            />
            <div className="flex items-center gap-2 px-1 text-footnote text-fg-2">
              <span className="num">{doc.number ? `${doc.number}${doc.revision > 1 ? ` · Rev ${doc.revision}` : ""}` : "Number assigned when issued"}</span>
              <span aria-hidden>·</span>
              <span className="num">{formatMoney(total, model.currency)}</span>
              <SaveIndicator state={save} onRetry={() => void flush()} />
            </div>
          </div>
          <DocStatusBadge status={doc.status} payment={doc.kind === "INVOICE" && doc.status === "ISSUED" ? (doc.receivedMinor <= 0 ? "unpaid" : due <= 0 ? "paid" : "partial") : null} />
        </div>

        <div className="flex items-center gap-2">
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="secondary" aria-label="Download">
                <Download /> <span className="hidden sm:inline">Download</span> <ChevronDown className="!size-3.5" />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              {issued && <MenuLabel>{doc.number}{doc.revision > 1 ? ` rev ${doc.revision}` : ""} (official)</MenuLabel>}
              {issued && (
                <>
                  <MenuItem asChild><a href={fileHref("pdf")}><FileText /> PDF</a></MenuItem>
                  <MenuItem asChild><a href={fileHref("docx")}><FileText /> Word (.docx)</a></MenuItem>
                </>
              )}
              {(!issued || unissued) && (
                <>
                  {issued && <MenuSeparator />}
                  <MenuLabel>{issued ? "With your unissued changes" : "Draft"}</MenuLabel>
                  <MenuItem onSelect={() => void flush().then(() => window.location.assign(fileHref("pdf", true)))}><FileText /> Draft PDF</MenuItem>
                  <MenuItem onSelect={() => void flush().then(() => window.location.assign(fileHref("docx", true)))}><FileText /> Draft Word</MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>

          {issued && doc.status !== "VOID" && !clientMode && (
            <Button size="sm" variant={showIssue ? "secondary" : "primary"} onClick={() => setSheet("share")}>
              <Share2 /> <span className="hidden sm:inline">Share</span>
            </Button>
          )}
          {showIssue && !clientMode && (
            <Button size="sm" onClick={issue} pending={issuing}>
              <Send /> {issueLabel}
            </Button>
          )}

          {!clientMode && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="icon-sm" variant="secondary" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                {doc.kind !== "RECEIPT" && doc.status !== "VOID" && (
                  <>
                    {/* Full page load: client mode locks this browser until the staff password is entered. */}
                    {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is required to enter client mode */}
                    <MenuItem onSelect={() => void flush().then(() => window.location.assign(`/client/documents/${doc.id}`))}>
                      <Presentation /> Show to client
                    </MenuItem>
                    <MenuSeparator />
                  </>
                )}
                {doc.kind === "QUOTATION" && doc.status === "ISSUED" && perms.issue && (
                  <ConfirmAction
                    title={`Mark ${doc.number} as accepted?`}
                    description="Use this when the client confirms. The project becomes active, its contract value is set from this quotation, and the quotation is locked."
                    confirmLabel="Mark accepted"
                    action={async () => actions.acceptAction() as Promise<ActionResult<void>>}
                    trigger={<MenuItem onSelect={(e) => e.preventDefault()}><Check /> Client accepted</MenuItem>}
                  />
                )}
                {doc.kind === "QUOTATION" && issued && doc.status !== "VOID" && perms.invoice && (
                  <MenuItem onSelect={() => setSheet("invoice")}><ReceiptText /> Create invoice</MenuItem>
                )}
                {doc.kind === "INVOICE" && doc.status === "ISSUED" && perms.pay && due > 0 && (
                  <MenuItem onSelect={() => setSheet("payment")}><CircleDollarSign /> Record payment</MenuItem>
                )}
                {issued && doc.status !== "VOID" && <MenuItem onSelect={() => setSheet("email")}><Mail /> Email to client</MenuItem>}
                {unissued && !locked && <MenuItem onSelect={discard}><RotateCcw /> Discard unissued changes</MenuItem>}
                {perms.edit && !editingTemplate && <MenuItem onSelect={() => run(actions.duplicateAction, (d) => router.push(`/manage/documents/${d.id}`))}><Copy /> Duplicate</MenuItem>}
                {templateTools && !editingTemplate && <MenuItem onSelect={() => void flush().then(() => setSheet("template"))}><LayoutTemplate /> Save as template</MenuItem>}
                {issued && doc.status !== "VOID" && perms.void && (
                  <>
                    <MenuSeparator />
                    <ConfirmAction
                      title={`Void ${doc.number}?`}
                      description="It stays on record marked VOID, its share links stop working, and the number is never reused."
                      confirmLabel="Void document"
                      danger
                      reason={{ label: "Why is it void?", required: true, placeholder: "Wrong amount, client cancelled…" }}
                      action={actions.voidAction}
                      trigger={<MenuItem destructive onSelect={(e) => e.preventDefault()}><XCircle /> Void…</MenuItem>}
                    />
                  </>
                )}
                {!issued && perms.edit && (
                  <>
                    <MenuSeparator />
                    <ConfirmAction
                      title="Delete this draft?"
                      description="It has never been issued, so nothing is lost from the record."
                      confirmLabel="Delete draft"
                      danger
                      action={async () => actions.deleteAction()}
                      onSuccess={() => router.push(backHref)}
                      trigger={<MenuItem destructive onSelect={(e) => e.preventDefault()}><Trash2 /> Delete draft</MenuItem>}
                    />
                  </>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>
      </header>

      {/* state banners */}
      {editingTemplate && templateTools?.finishAction && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-accent/30 bg-accent-soft px-4 py-2.5 text-subhead md:px-5">
          <LayoutTemplate className="size-4 shrink-0 text-accent" aria-hidden />
          <p className="min-w-0 flex-1">
            You’re editing the layout of the template <strong>“{editingTemplate.name}”</strong>. This is a scratch draft: when the layout is right, update the template.
          </p>
          <span className="flex gap-2">
            <ConfirmAction
              title="Discard these layout changes?"
              description="The scratch draft is deleted and the template stays as it was."
              confirmLabel="Discard"
              danger
              action={async () => actions.deleteAction()}
              onSuccess={() => router.push("/manage/settings/templates")}
              trigger={<Button size="sm" variant="secondary">Discard</Button>}
            />
            <Button
              size="sm"
              pending={finishing}
              onClick={() =>
                startFinish(async () => {
                  if (!(await flush())) return void toast.error("Your last changes didn't save. Try again.");
                  const res = await templateTools.finishAction!();
                  if (res && !res.ok) toast.error(res.error);
                })
              }
            >
              <Check /> Update template
            </Button>
          </span>
        </div>
      )}
      {doc.status === "VOID" && <Banner tone="danger" icon={<XCircle />}>Void{doc.voidReason ? `: ${doc.voidReason}` : ""}. Kept for the record; duplicate it to start again.</Banner>}
      {doc.status === "ACCEPTED" && <Banner tone="success" icon={<Lock />}>Accepted by the client. The quotation is locked; make invoices from it with Create invoice.</Banner>}
      {unissued && !locked && (
        <Banner tone="warning" icon={<AlertTriangle />}>
          You changed it since {doc.number}{doc.revision > 1 ? ` rev ${doc.revision}` : ""} was issued. The client still sees the issued version until you issue revision {doc.revision + 1}.
        </Banner>
      )}

      <div className="flex min-h-0 flex-1">
        <section className="flex min-h-0 w-full flex-col border-separator lg:w-[min(600px,46%)] lg:shrink-0 lg:border-r">
          <div className="shrink-0 border-b border-separator px-4 py-2 md:px-5">
            <Segmented
              aria-label="View"
              value={wide && pane === "preview" ? "edit" : pane}
              onChange={setPane}
              options={[
                { value: "edit", label: "Edit" },
                ...(!wide ? [{ value: "preview" as const, label: "Preview" }] : []),
                ...(!clientMode ? [{ value: "record" as const, label: doc.kind === "INVOICE" && doc.showsPayments ? "Payments & history" : "History" }] : []),
              ]}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin bg-grouped">
            {pane === "record" && !clientMode ? (
              <RecordPanel doc={doc} perms={perms} canOpenClient={opts.canSeeClients !== false} onShare={() => setSheet("share")} onPayment={() => setSheet("payment")} receiptAction={actions.receiptAction} revokeAction={actions.revokeAction} />
            ) : pane === "preview" && !wide ? (
              preview
            ) : (
              editor
            )}
          </div>
        </section>
        {wide && <section className="hidden min-h-0 flex-1 overflow-y-auto scrollbar-thin bg-[#E9ECEF] dark:bg-[#0b0b0c] lg:block" aria-label="Preview">{preview}</section>}
      </div>

      {!clientMode && (
        <>
          <ShareSheet open={sheet === "share"} onOpenChange={(o) => setSheet(o ? "share" : null)} doc={doc} shareAction={actions.shareAction} revokeAction={actions.revokeAction} onEmail={() => setSheet("email")} />
          <EmailSheet open={sheet === "email"} onOpenChange={(o) => setSheet(o ? "email" : null)} doc={doc} company={model.header.companyName} emailAction={actions.emailAction} />
          {doc.kind === "INVOICE" && <PaymentSheet open={sheet === "payment"} onOpenChange={(o) => setSheet(o ? "payment" : null)} doc={doc} due={due} paymentAction={actions.paymentAction} receiptAction={actions.receiptAction} />}
          {templateTools && !editingTemplate && (
            <SaveAsTemplateSheet
              open={sheet === "template"}
              onOpenChange={(o) => setSheet(o ? "template" : null)}
              kindLabel={KIND_LABEL[doc.kind]}
              templates={templateTools.templates}
              action={templateTools.saveAction}
            />
          )}
          {doc.kind === "QUOTATION" && <InvoiceFromQuoteSheet open={sheet === "invoice"} onOpenChange={(o) => setSheet(o ? "invoice" : null)} doc={doc} invoiceAction={actions.invoiceAction} />}
        </>
      )}
    </div>
  );
}

function Banner({ tone, icon, children }: { tone: "danger" | "success" | "warning"; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={cn("flex shrink-0 items-start gap-2 px-4 py-2 text-subhead md:px-5 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0", { danger: "bg-danger-soft text-danger", success: "bg-success-soft text-success", warning: "bg-warning-soft text-fg" }[tone])}>
      {icon}
      <p>{children}</p>
    </div>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "saving" || state === "dirty")
    return (
      <span className="flex items-center gap-1 text-fg-3">
        <Loader2 className="size-3 animate-spin" aria-hidden /> Saving
      </span>
    );
  if (state === "stale")
    return (
      <button
        type="button"
        onClick={() => window.location.reload()}
        title="Someone else saved this document since you opened it. Reload to continue from their version."
        className="whitespace-nowrap font-semibold text-danger hover:underline"
      >
        Reload
      </button>
    );
  if (state === "error")
    return (
      <button type="button" onClick={onRetry} className="font-semibold text-danger hover:underline">
        Not saved. Retry
      </button>
    );
  return (
    <span className="flex items-center gap-1 text-fg-3">
      <Check className="size-3" aria-hidden /> Saved
    </span>
  );
}

// ───────── cards ─────────

function Card({ title, extra, children, open, setOpen }: { title: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode; open: boolean; setOpen: (v: boolean) => void }) {
  return (
    <section className="rounded-group border border-separator bg-surface">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-left hover:bg-hover" aria-expanded={open}>
          <ChevronRight className={cn("size-4 shrink-0 text-fg-3 transition-transform", open && "rotate-90")} />
          <span className="truncate text-headline font-semibold">{title}</span>
        </button>
        {extra}
      </div>
      {open && <div className="border-t border-separator px-4 pb-4 pt-3">{children}</div>}
    </section>
  );
}

function DetailsCard({
  model,
  set,
  doc,
  opts,
  clientId,
  projectId,
  clientMode,
  onClient,
  onProject,
}: {
  model: DocumentModel;
  set: <K extends keyof DocumentModel>(k: K, v: DocumentModel[K]) => void;
  doc: StudioDocument;
  opts: { clients: { id: string; name: string; code: string }[]; projects: { id: string; name: string; code: string; clientId: string | null }[] };
  clientId: string | null;
  projectId: string | null;
  clientMode: boolean;
  onClient: (id: string | null, name: string | null) => void;
  onProject: (id: string | null, name: string | null, clientId: string | null) => void;
}) {
  const [open, setOpen] = useState(true);
  const projects = opts.projects.filter((p) => !clientId || p.clientId === clientId);
  return (
    <Card title="Details" open={open} setOpen={setOpen}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!clientMode && (
          <div>
            <Label htmlFor="d-client">Client record</Label>
            <SelectIn id="d-client" value={clientId ?? ""} onChange={(v) => onClient(v || null, opts.clients.find((c) => c.id === v)?.name ?? null)}>
              <option value="">Not linked</option>
              {opts.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </SelectIn>
          </div>
        )}
        {!clientMode && (
          <div>
            <Label htmlFor="d-project">Project record</Label>
            <SelectIn id="d-project" value={projectId ?? ""} disabled={Boolean(doc.number)} onChange={(v) => {
              const p = opts.projects.find((x) => x.id === v);
              onProject(v || null, p?.name ?? null, p?.clientId ?? null);
            }}>
              <option value="">Not linked</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </SelectIn>
          </div>
        )}
        <div>
          <Label htmlFor="d-cname">{doc.kind === "INVOICE" ? "Bill to (on the document)" : doc.kind === "RECEIPT" ? "Received from" : "Prepared for (on the document)"}</Label>
          <TextIn id="d-cname" value={model.clientName} onChange={(v) => set("clientName", v)} maxLength={200} />
        </div>
        <div>
          <Label htmlFor="d-pname">Project (on the document)</Label>
          <TextIn id="d-pname" value={model.projectName} onChange={(v) => set("projectName", v)} maxLength={200} />
        </div>
        <div>
          <Label htmlFor="d-date">Date</Label>
          <TextIn id="d-date" type="date" value={model.date} onChange={(v) => v && set("date", v)} />
        </div>
        {doc.kind === "QUOTATION" ? (
          <div>
            <Label htmlFor="d-valid">Valid for (days)</Label>
            <NumIn id="d-valid" value={model.validDays} min={0} max={3650} onChange={(v) => set("validDays", Math.round(v ?? 0))} className="text-left" />
          </div>
        ) : doc.kind === "INVOICE" ? (
          <div>
            <Label htmlFor="d-due">Due date</Label>
            <TextIn id="d-due" type="date" value={model.dueDate ?? ""} onChange={(v) => set("dueDate", v || null)} />
          </div>
        ) : (
          <div />
        )}
        <div>
          <Label htmlFor="d-cur">Currency</Label>
          <CurrencySelect id="d-cur" value={model.currency} onChange={(v: string) => set("currency", v)} />
        </div>
        <div>
          <Label htmlFor="d-curd">Show amounts as</Label>
          <SelectIn id="d-curd" value={model.currencyDisplay} onChange={(v) => set("currencyDisplay", v as "code" | "symbol")}>
            <option value="code">{model.currency} 8,500</option>
            <option value="symbol">{formatMoney(850000, model.currency, "symbol")}</option>
          </SelectIn>
        </div>
      </div>
    </Card>
  );
}

function SortableShell({ id, children }: { id: string; children: (handle: React.HTMLAttributes<HTMLButtonElement>, dragging: boolean) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "relative z-10 opacity-90 shadow-float")}>
      {children({ ...attributes, ...listeners }, isDragging)}
    </div>
  );
}

function BlockCard({
  b,
  index,
  count,
  open,
  setOpen,
  title,
  locked,
  onChange,
  onMove,
  onRemove,
  onDuplicate,
  children,
}: {
  b: Block;
  index: number;
  count: number;
  open: boolean;
  setOpen: (v: boolean) => void;
  title: string;
  locked: boolean;
  onChange: (b: Block) => void;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  children: React.ReactNode;
}) {
  const hasTitle = !["spacer", "pageBreak", "signatures", "closing", "image"].includes(b.type) || b.title;
  return (
    <SortableShell id={b.id}>
      {(handle) => (
        <section className={cn("rounded-group border border-separator bg-surface", b.hidden && "opacity-60")}>
          <div className="flex items-center gap-0.5 px-1.5 py-1.5">
            {!locked && (
              <button type="button" {...handle} className="cursor-grab touch-none rounded-[6px] p-1.5 text-fg-3 hover:bg-hover hover:text-fg-2 active:cursor-grabbing" aria-label={`Drag to reorder ${title || BLOCK_LABELS[b.type]}`}>
                <GripVertical className="size-4" />
              </button>
            )}
            <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[8px] px-1.5 py-1.5 text-left hover:bg-hover" aria-expanded={open}>
              <ChevronRight className={cn("size-4 shrink-0 text-fg-3 transition-transform", open && "rotate-90")} />
              <span className="truncate text-headline font-semibold">{title || BLOCK_LABELS[b.type]}</span>
              {title && <span className="hidden shrink-0 text-footnote text-fg-3 sm:inline">{BLOCK_LABELS[b.type]}</span>}
              {b.hidden && <Badge className="ml-1">Hidden</Badge>}
            </button>
            {!locked && (
              <>
                <button type="button" onClick={() => onChange({ ...b, hidden: !b.hidden })} className="rounded-full p-1.5 text-fg-2 hover:bg-press hover:text-fg" aria-label={b.hidden ? "Show on the document" : "Hide from the document"} title={b.hidden ? "Show on the document" : "Hide from the document"}>
                  {b.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
                <Menu>
                  <MenuTrigger className="rounded-full p-1.5 text-fg-2 hover:bg-press hover:text-fg" aria-label="Section options">
                    <MoreHorizontal className="size-4" />
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem disabled={index === 0} onSelect={() => onMove(-1)}>Move up</MenuItem>
                    <MenuItem disabled={index === count - 1} onSelect={() => onMove(1)}>Move down</MenuItem>
                    <MenuItem onSelect={onDuplicate}><Copy /> Duplicate</MenuItem>
                    <MenuSeparator />
                    <MenuItem destructive onSelect={onRemove}><Trash2 /> Remove section</MenuItem>
                  </MenuContent>
                </Menu>
              </>
            )}
          </div>
          {open && (
            <div className="space-y-3 border-t border-separator px-4 pb-4 pt-3">
              {hasTitle && b.type !== "pageBreak" && b.type !== "spacer" && (
                <label className="block">
                  <span className="mb-1 block text-footnote font-medium text-fg-2">Heading</span>
                  <TextIn value={b.title} onChange={(t) => onChange({ ...b, title: t })} placeholder="No heading" />
                </label>
              )}
              {children}
            </div>
          )}
        </section>
      )}
    </SortableShell>
  );
}

function BlockBody({ b, set, m, opts, internal, setInternal }: { b: Block; set: (b: Block) => void; m: DocumentModel; opts: StudioOpts; internal: Internal | null; setInternal: (i: Internal) => void }) {
  switch (b.type) {
    case "richText":
      return <RichTextEditor b={b} set={set} />;
    case "table":
      return <TableEditor b={b} set={set} />;
    case "pricing":
      return <PricingEditor b={b} set={set} m={m} internal={internal} setInternal={setInternal} />;
    case "paymentTerms":
      return <TermsEditor b={b} set={set} m={m} />;
    case "bullets":
      return <BulletsEditor b={b} set={set} />;
    case "closing":
      return <ClosingEditor b={b} set={set} />;
    case "signatures":
      return <SignaturesEditor b={b} set={set} opts={opts} />;
    case "spacer":
      return <SpacerEditor b={b} set={set} />;
    case "pageBreak":
      return <p className="text-subhead text-fg-2">Everything after this starts on a new page.</p>;
    case "image":
      return <ImageEditor b={b} set={set} opts={opts} />;
  }
}

const ADDABLE: BlockType[] = ["richText", "table", "pricing", "paymentTerms", "bullets", "signatures", "closing", "image", "spacer", "pageBreak"];

function AddSection({ onAdd }: { onAdd: (t: BlockType) => void }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" className="flex w-full items-center justify-center gap-1.5 rounded-group border border-dashed border-line py-3 text-body font-semibold text-accent hover:bg-accent-soft">
          <Plus className="size-4" /> Add section
        </button>
      </MenuTrigger>
      <MenuContent align="center">
        {ADDABLE.map((t) => (
          <MenuItem key={t} onSelect={() => onAdd(t)}>
            {BLOCK_LABELS[t]}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function LayoutCard({ model, set, update }: { model: DocumentModel; set: <K extends keyof DocumentModel>(k: K, v: DocumentModel[K]) => void; update: (m: DocumentModel) => void }) {
  const [open, setOpen] = useState(false);
  const h = model.header;
  const setH = (patch: Partial<DocumentModel["header"]>) => set("header", { ...h, ...patch });
  const metaSide = (side: "left" | "right") => (
    <div className="space-y-2">
      <p className="text-footnote font-semibold text-fg-2">{side === "left" ? "Left column" : "Right column"}</p>
      {model.meta[side].map((f) => (
        <div key={f.id} className="flex items-center gap-1.5">
          <TextIn value={f.label} onChange={(label) => set("meta", { ...model.meta, [side]: model.meta[side].map((x) => (x.id === f.id ? { ...x, label } : x)) })} className="w-32" aria-label="Label" />
          <TextIn value={f.value} onChange={(value) => set("meta", { ...model.meta, [side]: model.meta[side].map((x) => (x.id === f.id ? { ...x, value } : x)) })} aria-label="Value" />
          <button type="button" onClick={() => set("meta", { ...model.meta, [side]: model.meta[side].filter((x) => x.id !== f.id) })} className="rounded-full p-1.5 text-fg-2 hover:bg-press hover:text-danger" aria-label="Remove field">
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ))}
      {model.meta[side].length < 6 && (
        <button type="button" className="text-subhead font-semibold text-accent hover:underline" onClick={() => set("meta", { ...model.meta, [side]: [...model.meta[side], { id: `m${Date.now().toString(36)}`, label: "Label", value: "" }] })}>
          Add field
        </button>
      )}
    </div>
  );
  return (
    <Card title="Header, details rows and page" open={open} setOpen={setOpen}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Title</span>
            <TextIn value={h.title} onChange={(title) => setH({ title })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Company name</span>
            <TextIn value={h.companyName} onChange={(companyName) => setH({ companyName })} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Lines under the company name</span>
            <AreaIn value={h.lines.join("\n")} minRows={1} onChange={(v) => setH({ lines: v.split("\n").slice(0, 6) })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Logo</span>
            <SelectIn value={h.logo.show ? h.logo.position : "hide"} onChange={(v) => setH({ logo: v === "hide" ? { ...h.logo, show: false } : { ...h.logo, show: true, position: v as "left" | "center" | "right" } })}>
              <option value="left">On the left</option>
              <option value="center">Centred on top</option>
              <option value="right">On the right</option>
              <option value="hide">Don’t show</option>
            </SelectIn>
          </label>
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Logo width (pt)</span>
            <NumIn value={h.logo.width} min={20} max={260} onChange={(w) => w && setH({ logo: { ...h.logo, width: w } })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Title position</span>
            <SelectIn value={h.titleAlign} onChange={(v) => setH({ titleAlign: v as "left" | "center" | "right" })}>
              <option value="left">Left</option>
              <option value="center">Centre</option>
              <option value="right">Right</option>
            </SelectIn>
          </label>
          <Toggle checked={h.showCompanyName} onChange={(showCompanyName) => setH({ showCompanyName })} label="Show company name" />
        </div>
        <div>
          <p className="mb-1 text-body font-semibold">Details rows</p>
          <p className="mb-2 text-footnote text-fg-2">Placeholders: {"{client} {project} {number} {date} {validDays} {validUntil} {dueDate} {total}"}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {metaSide("left")}
            {metaSide("right")}
          </div>
          <Toggle checked={model.meta.rules} onChange={(rules) => set("meta", { ...model.meta, rules })} label="Lines above and below" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <Label as="span">Paper</Label>
            <SelectIn value={model.page.size} onChange={(size) => set("page", { ...model.page, size: size as "A4" | "LETTER" })}>
              <option value="A4">A4</option>
              <option value="LETTER">US Letter</option>
            </SelectIn>
          </label>
          <label className="block">
            <Label as="span">Font</Label>
            <SelectIn value={model.theme.font} onChange={(font) => set("theme", { ...model.theme, font: font as DocumentModel["theme"]["font"] })}>
              <option value="Arimo">Arial style (Arimo)</option>
              <option value="Helvetica">Helvetica</option>
              <option value="Times-Roman">Times</option>
            </SelectIn>
          </label>
          <div>
            <Label as="span">Table header colour</Label>
            <input type="color" value={model.theme.accent} onChange={(e) => set("theme", { ...model.theme, accent: e.target.value.toUpperCase() })} className="h-9 w-full cursor-pointer rounded-control border border-line bg-surface" aria-label="Table header colour" />
          </div>
          <label className="block">
            <span className="mb-1 block text-footnote font-medium text-fg-2">Footer text</span>
            <TextIn value={model.footer.text} onChange={(text) => update({ ...model, footer: { ...model.footer, text } })} />
          </label>
          <Toggle checked={model.footer.pageNumbers} onChange={(pageNumbers) => update({ ...model, footer: { ...model.footer, pageNumbers } })} label="Page numbers" />
        </div>
      </div>
    </Card>
  );
}
