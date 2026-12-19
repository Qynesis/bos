"use client";
import { useState } from "react";
import { Paperclip } from "lucide-react";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";
import { formatMoney } from "@/platform/money";
import { PAYMENT_METHODS } from "../schema";

export type EntryOptions = {
  categories: { id: string; key: string; name: string; direction: "IN" | "OUT" | null; archived: boolean }[];
  projects: { id: string; code: string; name: string; currency: string; clientId: string | null; status: string }[];
  people: { id: string; fullName: string; payBasis: string }[];
  clients: { id: string; name: string; code: string }[];
  invoices: { id: string; number: string; currency: string; clientName: string | null; projectId: string | null; dueMinor: number }[];
};

export type EntryDefaults = {
  kind?: "INCOME" | "EXPENSE";
  amount?: string;
  currency?: string;
  categoryId?: string;
  occurredOn?: string;
  projectId?: string;
  clientId?: string;
  employeeId?: string;
  documentId?: string;
  method?: string;
  reference?: string;
  description?: string;
};

export function FilesField({ hint = "Bills, receipts or bank slips: PDF, images, Word or Excel. Up to 5 files, 4 MB in total." }: { hint?: string }) {
  const [names, setNames] = useState<string[]>([]);
  return (
    <F name="files" label="Attachments" optional hint={names.length ? names.join(", ") : hint}>
      <label className="flex h-10 cursor-pointer items-center gap-2 rounded-control border border-dashed border-line px-3 text-body text-fg-2 hover:border-accent hover:text-accent">
        <Paperclip className="size-4" aria-hidden />
        {names.length ? `${names.length} file${names.length > 1 ? "s" : ""} chosen` : "Choose files"}
        <input
          type="file"
          name="files"
          multiple
          className="sr-only"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.zip"
          onChange={(e) => setNames([...(e.target.files ?? [])].map((f) => f.name))}
        />
      </label>
    </F>
  );
}

/** Fields for one income or expense row. Controlled only where one choice filters another. */
export function EntryFields({ options, defaults = {}, today, lockKind }: { options: EntryOptions; defaults?: EntryDefaults; today: string; lockKind?: boolean }) {
  const [kind, setKind] = useState<"INCOME" | "EXPENSE">(defaults.kind ?? "EXPENSE");
  const [currency, setCurrency] = useState(defaults.currency ?? "BDT");
  const [projectId, setProjectId] = useState(defaults.projectId ?? "");
  const [documentId, setDocumentId] = useState(defaults.documentId ?? "");
  const dir = kind === "INCOME" ? "IN" : "OUT";
  const cats = options.categories.filter((c) => (!c.archived || c.id === defaults.categoryId) && (c.direction === dir || c.direction === null));
  const invoices = options.invoices.filter((i) => i.currency === currency && (!projectId || i.projectId === projectId));
  const invoice = options.invoices.find((i) => i.id === documentId);

  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      {!lockKind && (
        <Segmented
          aria-label="Income or expense"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setDocumentId("");
          }}
          options={[
            { value: "EXPENSE", label: "Money out (expense)" },
            { value: "INCOME", label: "Money in (income)" },
          ]}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <F name="amount" label="Amount" hint={invoice ? `Still due on ${invoice.number}: ${formatMoney(invoice.dueMinor, invoice.currency)}` : undefined}>
          <Input id="amount" name="amount" inputMode="decimal" required placeholder="0" defaultValue={defaults.amount} autoComplete="off" className="num" />
        </F>
        <F name="currency" label="Currency">
          <CurrencySelect value={currency} onChange={setCurrency} />
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="categoryId" label="Category">
          <Select id="categoryId" name="categoryId" required defaultValue={defaults.categoryId ?? ""} key={kind}>
            <option value="" disabled>
              Choose…
            </option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </F>
        <F name="occurredOn" label="Date">
          <Input id="occurredOn" name="occurredOn" type="date" required max={today} defaultValue={defaults.occurredOn ?? today} />
        </F>
      </div>
      <F name="description" label="Description" hint="What it was for, in words someone can understand in a year.">
        <Textarea id="description" name="description" rows={2} required maxLength={500} defaultValue={defaults.description} placeholder={kind === "INCOME" ? "Advance from client for phase 1" : "Hosting renewal for client sites, 12 months"} />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="projectId" label="Project" optional>
          <Select
            id="projectId"
            name="projectId"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setDocumentId("");
            }}
          >
            <option value="">No project (company-wide)</option>
            {options.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
        </F>
        {kind === "INCOME" ? (
          <F name="documentId" label="Invoice" optional hint={invoices.length ? undefined : `No ${currency} invoice${projectId ? " on this project" : ""} has money due.`}>
            <Select id="documentId" name="documentId" value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
              <option value="">Not against an invoice</option>
              {invoices.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.number} · {i.clientName ?? "No client"} · due {formatMoney(i.dueMinor, i.currency)}
                </option>
              ))}
            </Select>
          </F>
        ) : (
          <F name="employeeId" label="Paid to (staff)" optional hint="Payouts to a person on a project count against what they are owed.">
            <Select id="employeeId" name="employeeId" defaultValue={defaults.employeeId ?? ""}>
              <option value="">Not a staff payment</option>
              {options.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </Select>
          </F>
        )}
      </div>
      {kind === "INCOME" && !projectId && !documentId && (
        <F name="clientId" label="From client" optional>
          <Select id="clientId" name="clientId" defaultValue={defaults.clientId ?? ""}>
            <option value="">No client</option>
            {options.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </F>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="method" label="Method" optional>
          <Select id="method" name="method" defaultValue={defaults.method ?? ""}>
            <option value="">Not recorded</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </F>
        <F name="reference" label="Reference" optional hint="Transaction ID, cheque or bill number.">
          <Input id="reference" name="reference" maxLength={120} defaultValue={defaults.reference} autoComplete="off" />
        </F>
      </div>
      <FilesField />
    </>
  );
}

export function RecordEntrySheet({
  options,
  action,
  trigger,
  today,
  defaults,
  title = "Record income or expense",
}: {
  options: EntryOptions;
  action: FormAction<{ id: string; entryNo: number }>;
  trigger: React.ReactNode;
  today: string;
  defaults?: EntryDefaults;
  title?: string;
}) {
  return (
    <FormSheet
      title={title}
      description="Entries can't be edited or deleted later. A mistake is fixed with a reversal or an adjustment, which keeps the history."
      trigger={trigger}
      action={action}
      submitLabel="Record entry"
      size="lg"
    >
      <EntryFields options={options} defaults={defaults} today={today} />
    </FormSheet>
  );
}
