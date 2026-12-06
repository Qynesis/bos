"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Mail, Pencil, Plus, UserPlus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Checkbox } from "@/platform/ui/controls";
import { CopyButton, F, FormSheet, WhatsAppButton, type FormAction } from "@/platform/ui/form";
import { Sheet } from "@/platform/ui/sheet";
import { Segmented } from "@/platform/ui/segmented";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { ActionForm } from "@/platform/ui/form";

type ClientValues = {
  kind?: "INDIVIDUAL" | "ORGANIZATION";
  name?: string;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  website?: string | null;
  status?: "LEAD" | "ACTIVE" | "INACTIVE";
};

function ClientFields({ v = {} }: { v?: ClientValues }) {
  const [kind, setKind] = useState<"INDIVIDUAL" | "ORGANIZATION">(v.kind ?? "INDIVIDUAL");
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <Segmented
        aria-label="Client type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "INDIVIDUAL", label: "Person" },
          { value: "ORGANIZATION", label: "Organization" },
        ]}
      />
      <F name="name" label={kind === "ORGANIZATION" ? "Organization name" : "Full name"}>
        <Input id="name" name="name" defaultValue={v.name ?? ""} required autoFocus />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="phone" label="Phone" optional>
          <Input id="phone" name="phone" type="tel" defaultValue={v.phone ?? ""} />
        </F>
        <F name="whatsapp" label="WhatsApp" optional hint="If different from phone">
          <Input id="whatsapp" name="whatsapp" type="tel" defaultValue={v.whatsapp ?? ""} />
        </F>
      </div>
      <F name="email" label="Email" optional>
        <Input id="email" name="email" type="email" defaultValue={v.email ?? ""} />
      </F>
      <F name="website" label="Website" optional>
        <Input id="website" name="website" defaultValue={v.website ?? ""} placeholder="example.com" />
      </F>
      <F name="address" label="Address" optional>
        <Textarea id="address" name="address" rows={2} defaultValue={v.address ?? ""} />
      </F>
      <F name="status" label="Status">
        <Select id="status" name="status" defaultValue={v.status ?? "LEAD"}>
          <option value="LEAD">Lead</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </Select>
      </F>
    </>
  );
}

export function NewClientButton({ action }: { action: FormAction<{ id: string }> }) {
  const router = useRouter();
  return (
    <FormSheet
      title="Add client"
      description="For clients you add yourself. To capture requirements with the client, use client mode."
      trigger={
        <Button size="sm">
          <Plus /> Add client
        </Button>
      }
      action={action}
      submitLabel="Add client"
      onSuccess={(d) => router.push(`/manage/clients/${d.id}`)}
    >
      <ClientFields />
    </FormSheet>
  );
}

export function EditClientButton({ action, values }: { action: FormAction<null>; values: ClientValues }) {
  return (
    <FormSheet
      title="Edit client"
      trigger={
        <Button size="sm" variant="secondary">
          <Pencil /> Edit
        </Button>
      }
      action={action}
      submitLabel="Save changes"
    >
      <ClientFields v={values} />
    </FormSheet>
  );
}

export function InternalNotesButton({
  action,
  values,
  owners,
}: {
  action: FormAction<void>;
  values: {
    source: string | null;
    priority: number | null;
    internalNotes: string | null;
    risk: string | null;
    accountOwnerId: string | null;
    conversionChance: number | null;
    expectedValue: string | null;
    expectedCurrency: string | null;
  };
  owners: { id: string; fullName: string }[];
}) {
  return (
    <FormSheet
      title="Internal notes"
      description="Only staff with access to internal client notes see these. Never shown to the client."
      trigger={
        <Button size="sm" variant="tinted">
          <Pencil /> Edit
        </Button>
      }
      action={action}
      submitLabel="Save notes"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="priority" label="Priority">
          <Select id="priority" name="priority" defaultValue={String(values.priority ?? 2)}>
            <option value="1">High</option>
            <option value="2">Normal</option>
            <option value="3">Low</option>
          </Select>
        </F>
        <F name="accountOwnerId" label="Account owner" optional>
          <Select id="accountOwnerId" name="accountOwnerId" defaultValue={values.accountOwnerId ?? ""}>
            <option value="">Nobody yet</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.fullName}
              </option>
            ))}
          </Select>
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <F name="conversionChance" label="Chance to close" optional hint="0–100%">
          <Input id="conversionChance" name="conversionChance" type="number" min={0} max={100} inputMode="numeric" defaultValue={values.conversionChance ?? ""} />
        </F>
        <F name="expectedValue" label="Expected value" optional>
          <Input id="expectedValue" name="expectedValue" inputMode="decimal" defaultValue={values.expectedValue ?? ""} placeholder="1,50,000" />
        </F>
        <F name="expectedCurrency" label="Currency">
          <CurrencySelect name="expectedCurrency" defaultValue={values.expectedCurrency ?? "BDT"} />
        </F>
      </div>
      <F name="source" label="Source" optional hint="How they found us">
        <Input id="source" name="source" defaultValue={values.source ?? ""} />
      </F>
      <F name="risk" label="Risks" optional hint="Payment history, scope creep, anything to watch">
        <Textarea id="risk" name="risk" rows={2} defaultValue={values.risk ?? ""} />
      </F>
      <F name="internalNotes" label="Notes" optional>
        <Textarea id="internalNotes" name="internalNotes" rows={6} defaultValue={values.internalNotes ?? ""} />
      </F>
    </FormSheet>
  );
}

export function AddContactButton({ action }: { action: FormAction<void> }) {
  return (
    <FormSheet
      title="Add contact"
      trigger={
        <Button size="sm" variant="plain">
          <UserPlus /> Add contact
        </Button>
      }
      action={action}
      submitLabel="Add contact"
    >
      <F name="name" label="Name">
        <Input id="name" name="name" required autoFocus />
      </F>
      <F name="designation" label="Role at the client" optional>
        <Input id="designation" name="designation" placeholder="Owner, CTO, Marketing lead…" />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="phone" label="Phone" optional>
          <Input id="phone" name="phone" type="tel" />
        </F>
        <F name="email" label="Email" optional>
          <Input id="email" name="email" type="email" />
        </F>
      </div>
      <label className="flex items-center gap-3 text-body">
        <Checkbox name="isPrimary" /> Main contact
      </label>
    </FormSheet>
  );
}

type LinkResult = { url: string; phone: string | null; name: string | null; days: number };

/** Creates a single-use requirement link, then offers copy / WhatsApp / email from this browser. */
export function RequirementLinkButton({ action, clientName, variant = "secondary" }: { action: FormAction<LinkResult>; clientName?: string | null; variant?: "secondary" | "primary" | "tinted" }) {
  const [result, setResult] = useState<LinkResult | null>(null);
  const [open, setOpen] = useState(false);
  const message = (r: LinkResult) =>
    `Hello${r.name ? ` ${r.name}` : ""}, thanks for considering Qynesis. Please tell us about your project here so we can prepare a quotation: ${r.url}\n\nThe link works for ${r.days} days.`;
  return (
    <>
      <FormSheet
        open={open}
        onOpenChange={setOpen}
        title="Send a requirement link"
        description={`The client fills in their requirements on their own device${clientName ? ` (${clientName})` : ""}. The link works once.`}
        trigger={
          <Button size="sm" variant={variant}>
            <Link2 /> Requirement link
          </Button>
        }
        action={action}
        submitLabel="Create link"
        onSuccess={(r) => setResult(r)}
      >
        <F name="days" label="Valid for">
          <Select id="days" name="days" defaultValue="7">
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </Select>
        </F>
        <F name="note" label="Note for yourself" optional hint="Shown in the audit trail, not to the client">
          <Input id="note" name="note" />
        </F>
      </FormSheet>
      <Sheet open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)} title="Link ready" description="Share it now. For security it is shown only once.">
        {result && (
          <div className="space-y-5">
            <div className="break-all rounded-group bg-press px-4 py-3 text-subhead text-fg">{result.url}</div>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={result.url} />
              <WhatsAppButton phone={result.phone} text={message(result)} />
              <Button asChild size="sm" variant="secondary">
                <a href={`mailto:?subject=${encodeURIComponent("Your project with Qynesis")}&body=${encodeURIComponent(message(result))}`}>
                  <Mail /> Email
                </a>
              </Button>
            </div>
            <p className="text-footnote text-fg-2">WhatsApp opens on this device with the message ready to send.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}

export function ClientNoteForm({ action }: { action: FormAction<void> }) {
  return (
    <ActionForm action={action} reset className="flex flex-col gap-2 px-4 py-3">
      <F name="body" label="New note" className="[&_label]:sr-only">
        <Textarea id="note-body" name="body" rows={2} required placeholder="Add an internal note: pricing decisions, how the meeting went, what to watch" />
      </F>
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="tinted">
          Add note
        </Button>
      </div>
    </ActionForm>
  );
}
