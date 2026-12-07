"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Banknote, Lock, Mail, Pencil, Plus, Send, UserPlus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Checkbox } from "@/platform/ui/controls";
import { ActionButton, CopyButton, F, FormSheet, WhatsAppButton, type FormAction } from "@/platform/ui/form";
import { Sheet } from "@/platform/ui/sheet";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { Badge } from "@/platform/ui/badge";
import type { ActionResult } from "@/platform/action";
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, PAY_BASES, employeeStatusLabel, employmentTypeLabel, payBasisLabel } from "../schema";

export type OrgOptions = {
  departments: { id: string; name: string }[];
  designations: { id: string; name: string }[];
  managers: { id: string; fullName: string }[];
};

type Values = {
  fullName?: string;
  workEmail?: string;
  phone?: string | null;
  designationId?: string | null;
  departmentId?: string | null;
  employmentType?: string;
  payBasis?: string;
  status?: string;
  joinedOn?: string | null;
  exitedOn?: string | null;
  managerId?: string | null;
  skills?: string;
  sensitive?: {
    personalEmail: string | null;
    dateOfBirth: string | null;
    nationalId: string | null;
    address: string | null;
    emergencyContact: string | null;
    bankDetails: string | null;
    notes: string | null;
  } | null;
};

function PersonFields({ options, v = {}, selfId, showSensitive, isNew }: { options: OrgOptions; v?: Values; selfId?: string; showSensitive: boolean; isNew?: boolean }) {
  const [status, setStatus] = useState(v.status ?? "ACTIVE");
  const s = v.sensitive;
  return (
    <>
      <F name="fullName" label="Full name">
        <Input id="fullName" name="fullName" required maxLength={120} defaultValue={v.fullName} autoFocus={isNew} autoComplete="off" />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="workEmail" label="Work email" hint={isNew ? "They sign in with this. The invitation goes here." : "Changing it doesn't change their sign-in email."}>
          <Input id="workEmail" name="workEmail" type="email" required defaultValue={v.workEmail} autoComplete="off" />
        </F>
        <F name="phone" label="Phone" optional>
          <Input id="phone" name="phone" type="tel" defaultValue={v.phone ?? ""} autoComplete="off" />
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="designationId" label="Job title" optional>
          <Select id="designationId" name="designationId" defaultValue={v.designationId ?? ""}>
            <option value="">Not set</option>
            {options.designations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </F>
        <F name="departmentId" label="Department" optional>
          <Select id="departmentId" name="departmentId" defaultValue={v.departmentId ?? ""}>
            <option value="">Not set</option>
            {options.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="employmentType" label="Employment">
          <Select id="employmentType" name="employmentType" defaultValue={v.employmentType ?? "FULL_TIME"}>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {employmentTypeLabel[t]}
              </option>
            ))}
          </Select>
        </F>
        <F name="payBasis" label="Paid by" hint="Project basis people are paid from project budgets.">
          <Select id="payBasis" name="payBasis" defaultValue={v.payBasis ?? "SALARY"}>
            {PAY_BASES.map((t) => (
              <option key={t} value={t}>
                {payBasisLabel[t]}
              </option>
            ))}
          </Select>
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="managerId" label="Reports to" optional>
          <Select id="managerId" name="managerId" defaultValue={v.managerId ?? ""}>
            <option value="">Nobody</option>
            {options.managers
              .filter((m) => m.id !== selfId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
          </Select>
        </F>
        <F name="joinedOn" label="Joined on" optional>
          <Input id="joinedOn" name="joinedOn" type="date" defaultValue={v.joinedOn ?? ""} />
        </F>
      </div>
      {!isNew && (
        <div className="grid gap-4 sm:grid-cols-2">
          <F name="status" label="Status" hint={status === "EXITED" ? "Leaving turns their sign-in off. Their history stays." : undefined}>
            <Select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {EMPLOYEE_STATUSES.map((t) => (
                <option key={t} value={t}>
                  {employeeStatusLabel[t]}
                </option>
              ))}
            </Select>
          </F>
          {status === "EXITED" && (
            <F name="exitedOn" label="Last day">
              <Input id="exitedOn" name="exitedOn" type="date" required defaultValue={v.exitedOn ?? ""} />
            </F>
          )}
        </div>
      )}
      <F name="skills" label="Skills" optional hint="Separate with commas: react, figma, seo">
        <Input id="skills" name="skills" maxLength={500} defaultValue={v.skills ?? ""} autoComplete="off" />
      </F>
      {showSensitive && (
        <fieldset className="space-y-4 rounded-group border border-separator p-4">
          <legend className="flex items-center gap-1.5 px-1 text-subhead font-semibold text-fg-2">
            <Lock className="size-3.5" aria-hidden /> Personal details (HR only)
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <F name="personalEmail" label="Personal email" optional>
              <Input id="personalEmail" name="personalEmail" type="email" defaultValue={s?.personalEmail ?? ""} autoComplete="off" />
            </F>
            <F name="dateOfBirth" label="Date of birth" optional>
              <Input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={s?.dateOfBirth ?? ""} />
            </F>
          </div>
          <F name="nationalId" label="National ID" optional>
            <Input id="nationalId" name="nationalId" maxLength={60} defaultValue={s?.nationalId ?? ""} autoComplete="off" />
          </F>
          <F name="address" label="Address" optional>
            <Textarea id="address" name="address" rows={2} maxLength={500} defaultValue={s?.address ?? ""} />
          </F>
          <F name="emergencyContact" label="Emergency contact" optional hint="Name, relation and phone">
            <Input id="emergencyContact" name="emergencyContact" maxLength={300} defaultValue={s?.emergencyContact ?? ""} autoComplete="off" />
          </F>
          <F name="bankDetails" label="Bank or mobile wallet" optional hint="For salary transfers">
            <Textarea id="bankDetails" name="bankDetails" rows={2} maxLength={500} defaultValue={s?.bankDetails ?? ""} />
          </F>
          <F name="notes" label="HR notes" optional>
            <Textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={s?.notes ?? ""} />
          </F>
        </fieldset>
      )}
    </>
  );
}

type InviteResult = { url: string; email: string; phone: string | null; name: string | null };

/** Shows a fresh invitation link once, with copy, WhatsApp and email. */
function InviteLinkSheet({ result, onClose }: { result: InviteResult | null; onClose: () => void }) {
  const message = (r: InviteResult) => `Hello${r.name ? ` ${r.name.split(" ")[0]}` : ""}, you're invited to Qynesis BOS. Set your password here: ${r.url}\n\nThe link works once, for 7 days.`;
  return (
    <Sheet open={Boolean(result)} onOpenChange={(o) => !o && onClose()} title="Invitation sent" description={result ? `We emailed the link to ${result.email}. You can also share it yourself; it is shown only once.` : undefined}>
      {result && (
        <div className="space-y-5">
          <div className="break-all rounded-group bg-press px-4 py-3 text-subhead text-fg">{result.url}</div>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={result.url} />
            <WhatsAppButton phone={result.phone} text={message(result)} />
            <Button asChild size="sm" variant="secondary">
              <a href={`mailto:${result.email}?subject=${encodeURIComponent("Your Qynesis BOS account")}&body=${encodeURIComponent(message(result))}`}>
                <Mail /> Email
              </a>
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

export function NewPersonButton({ action, options, showSensitive }: { action: FormAction<{ id: string; name: string; invite: InviteResult | null }>; options: OrgOptions; showSensitive: boolean }) {
  const router = useRouter();
  const [invite, setInvite] = useState<InviteResult | null>(null);
  const [goTo, setGoTo] = useState<string | null>(null);
  return (
    <>
      <FormSheet
        title="Add person"
        description="Add them to the directory. Send an invitation now or later so they can sign in."
        size="lg"
        trigger={
          <Button size="sm">
            <UserPlus /> Add person
          </Button>
        }
        action={action}
        submitLabel="Add person"
        onSuccess={(d) => {
          if (d.invite) {
            setInvite({ ...d.invite, name: d.name });
            setGoTo(`/manage/people/${d.id}`);
          } else router.push(`/manage/people/${d.id}`);
        }}
      >
        <PersonFields options={options} showSensitive={showSensitive} isNew />
        <label className="flex items-start gap-3 rounded-group bg-press px-4 py-3 text-body">
          <Checkbox name="invite" defaultChecked className="mt-0.5" />
          <span>
            Send an invitation to sign in
            <span className="block text-subhead text-fg-2">They get a link by email to set a password. They start with the Staff role.</span>
          </span>
        </label>
      </FormSheet>
      <InviteLinkSheet
        result={invite}
        onClose={() => {
          setInvite(null);
          if (goTo) router.push(goTo);
        }}
      />
    </>
  );
}

export function EditPersonButton({ action, options, values, selfId, showSensitive }: { action: FormAction<unknown>; options: OrgOptions; values: Values; selfId: string; showSensitive: boolean }) {
  return (
    <FormSheet
      title="Edit person"
      size="lg"
      trigger={
        <Button size="sm" variant="secondary">
          <Pencil /> Edit
        </Button>
      }
      action={action}
      submitLabel="Save changes"
    >
      <PersonFields options={options} v={values} selfId={selfId} showSensitive={showSensitive} />
    </FormSheet>
  );
}

export function InviteButton({ action, again, variant = "tinted" }: { action: () => Promise<ActionResult<InviteResult>>; again?: boolean; variant?: "tinted" | "secondary" | "plain" }) {
  const [result, setResult] = useState<InviteResult | null>(null);
  return (
    <>
      <ActionButton size="sm" variant={variant} action={action} onSuccess={setResult}>
        <Send /> {again ? "Send a new invitation" : "Invite to sign in"}
      </ActionButton>
      <InviteLinkSheet result={result} onClose={() => setResult(null)} />
    </>
  );
}

export function CompensationButton({ action, today, currency = "BDT" }: { action: FormAction<unknown>; today: string; currency?: string }) {
  return (
    <FormSheet
      title="Record salary"
      description="Salary history can't be edited. A change is a new record from a date, which keeps the history."
      trigger={
        <Button size="sm" variant="tinted">
          <Banknote /> Record salary
        </Button>
      }
      action={action}
      submitLabel="Record salary"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <F name="monthly" label="Monthly amount">
          <Input id="monthly" name="monthly" inputMode="decimal" required className="num" placeholder="0" autoComplete="off" />
        </F>
        <F name="currency" label="Currency">
          <CurrencySelect name="currency" defaultValue={currency} />
        </F>
      </div>
      <F name="effectiveFrom" label="From" hint="A future date schedules the change.">
        <Input id="effectiveFrom" name="effectiveFrom" type="date" required defaultValue={today} />
      </F>
      <F name="reason" label="Reason">
        <Input id="reason" name="reason" required maxLength={500} placeholder="Annual review, promotion, joining salary" />
      </F>
    </FormSheet>
  );
}

type OrgItem = { id: string; name: string; archived: boolean; people: number };

export function NewOrgItemButton({ action, kind }: { action: FormAction<unknown>; kind: "department" | "designation" }) {
  const label = kind === "department" ? "department" : "job title";
  return (
    <FormSheet
      title={`New ${label}`}
      trigger={
        <Button size="sm" variant="plain">
          <Plus /> Add {label}
        </Button>
      }
      action={action}
      submitLabel={`Add ${label}`}
    >
      <F name="name" label="Name">
        <Input id="name" name="name" required maxLength={80} placeholder={kind === "department" ? "Engineering" : "Senior developer"} />
      </F>
    </FormSheet>
  );
}

export function OrgItemRow({ item, rename, archive, canManage }: { item: OrgItem; rename: FormAction<unknown>; archive: () => Promise<ActionResult<unknown>>; canManage: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {item.name}
          {item.archived && <Badge>Archived</Badge>}
        </p>
        <p className="text-subhead text-fg-2">
          {item.people} {item.people === 1 ? "person" : "people"}
        </p>
      </div>
      {canManage && (
        <>
          <FormSheet
            title={`Rename ${item.name}`}
            trigger={
              <Button size="sm" variant="ghost">
                <Pencil /> Rename
              </Button>
            }
            action={rename}
            submitLabel="Save"
          >
            <F name="name" label="Name">
              <Input id="name" name="name" required maxLength={80} defaultValue={item.name} />
            </F>
          </FormSheet>
          <ActionButton size="sm" variant="ghost" action={archive}>
            {item.archived ? <ArchiveRestore /> : <Archive />} {item.archived ? "Restore" : "Archive"}
          </ActionButton>
        </>
      )}
    </div>
  );
}
