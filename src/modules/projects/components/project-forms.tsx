"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Checkbox } from "@/platform/ui/controls";
import { ActionForm, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { Panel } from "@/platform/ui/group";
import { Segmented } from "@/platform/ui/segmented";
import { PROJECT_KINDS, projectKindHint, projectKindLabel, projectStatusLabel, statusesFor, type ProjectKind, type ProjectStatus } from "../schema";

export type ProjectValues = {
  kind?: ProjectKind;
  name?: string;
  clientId?: string;
  summary?: string | null;
  status?: string;
  priority?: number;
  startOn?: string | null;
  clientDeliveryOn?: string | null;
  internalDeliveryOn?: string | null;
  driveUrl?: string | null;
  repoUrl?: string | null;
  currency?: string;
};

type Option = { id: string; name: string; code?: string };

const namePlaceholder: Record<ProjectKind, string> = { CLIENT: "e.g. ShoeStore e-commerce website", INTERNAL: "e.g. Qynpos", TEAM: "e.g. Marketing", RESEARCH: "e.g. Voice ordering for Qynpos" };

function Fields({ v, clients, lockClient, create }: { v: ProjectValues; clients: Option[]; lockClient?: boolean; create?: boolean }) {
  const [kind, setKind] = useState<ProjectKind>(v.kind ?? "CLIENT");
  const forClient = kind === "CLIENT";
  const statuses = statusesFor(kind);
  const status = v.status && statuses.includes(v.status as ProjectStatus) ? v.status : forClient ? "LEAD" : "ACTIVE";
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      {!lockClient && (
        <F name="kind" label="Type" hint={projectKindHint[kind]}>
          <Segmented aria-label="Type" value={kind} onChange={setKind} options={PROJECT_KINDS.map((k) => ({ value: k, label: projectKindLabel[k] }))} className="flex w-full [&>*]:flex-1 [&>*]:px-1.5" />
        </F>
      )}
      <F name="name" label="Name">
        <Input id="name" name="name" defaultValue={v.name ?? ""} required placeholder={namePlaceholder[kind]} />
      </F>
      {create && !forClient && (
        <F name="code" label="Short code" optional hint="Shown on its tickets, e.g. QYNPOS-12. Leave empty for the next project number.">
          <Input id="code" name="code" maxLength={12} autoComplete="off" className="uppercase placeholder:normal-case" placeholder={kind === "TEAM" ? "e.g. MKT" : "e.g. QYNPOS"} />
        </F>
      )}
      {!forClient ? null : lockClient ? (
        <input type="hidden" name="clientId" value={v.clientId} />
      ) : (
        <F name="clientId" label="Client">
          <Select id="clientId" name="clientId" defaultValue={v.clientId ?? ""} required>
            <option value="" disabled>
              Choose a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.code ? ` (${c.code})` : ""}
              </option>
            ))}
          </Select>
        </F>
      )}
      <F name="summary" label="What it is" optional hint={forClient ? "What we're building and what the client needs, in a few lines" : "What it covers and what the goal is, in a few lines"}>
        <Textarea id="summary" name="summary" rows={5} defaultValue={v.summary ?? ""} />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="status" label="Status">
          <Select id="status" name="status" defaultValue={status} key={kind}>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {projectStatusLabel[s]}
              </option>
            ))}
          </Select>
        </F>
        <F name="priority" label="Priority">
          <Select id="priority" name="priority" defaultValue={String(v.priority ?? 2)}>
            <option value="1">High</option>
            <option value="2">Normal</option>
            <option value="3">Low</option>
          </Select>
        </F>
      </div>
      <div className={forClient ? "grid gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-2"}>
        <F name="startOn" label="Start" optional>
          <Input id="startOn" name="startOn" type="date" defaultValue={v.startOn ?? ""} />
        </F>
        <F name="internalDeliveryOn" label={forClient ? "Internal delivery" : "Target date"} optional hint={forClient ? "Team target" : undefined}>
          <Input id="internalDeliveryOn" name="internalDeliveryOn" type="date" defaultValue={v.internalDeliveryOn ?? ""} />
        </F>
        {forClient && (
          <F name="clientDeliveryOn" label="Client delivery" optional hint="Promised to the client">
            <Input id="clientDeliveryOn" name="clientDeliveryOn" type="date" defaultValue={v.clientDeliveryOn ?? ""} />
          </F>
        )}
      </div>
      <F name="driveUrl" label="Drive folder" optional>
        <Input id="driveUrl" name="driveUrl" defaultValue={v.driveUrl ?? ""} placeholder="https://drive.google.com/…" />
      </F>
      <F name="repoUrl" label="Code repository" optional>
        <Input id="repoUrl" name="repoUrl" defaultValue={v.repoUrl ?? ""} placeholder="https://github.com/…" />
      </F>
      <F name="currency" label="Currency" hint={forClient ? "Quotations and invoices start in this currency" : "For its budget and spending"}>
        <CurrencySelect defaultValue={v.currency ?? "BDT"} />
      </F>
    </>
  );
}

export function NewProjectForm({
  action,
  clients,
  values,
  intake,
  managers,
}: {
  action: FormAction<{ id: string }>;
  clients: Option[];
  values: ProjectValues;
  intake: { id: string; requirementCount: number } | null;
  managers: { id: string; fullName: string }[] | null;
}) {
  const router = useRouter();
  return (
    <ActionForm action={action} onSuccess={(d) => router.push(`/manage/projects/${d.id}`)} className="grid items-start gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {intake && <input type="hidden" name="intakeId" value={intake.id} />}
      <Panel>
        <Fields v={values} clients={clients} lockClient={Boolean(intake)} create />
      </Panel>
      {(managers || intake) && (
        <Panel title="Team and requirements">
          {managers && (
            <F name="managerEmployeeId" label="Project manager or lead" optional hint="Add the rest of the team on the Team tab after creating it">
              <Select id="managerEmployeeId" name="managerEmployeeId" defaultValue="">
                <option value="">Decide later</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </Select>
            </F>
          )}
          {intake && intake.requirementCount > 0 && (
            <label className="flex items-start gap-3 text-body">
              <Checkbox name="importRequirements" defaultChecked className="mt-0.5" />
              <span>
                Add the client&apos;s {intake.requirementCount} listed feature{intake.requirementCount > 1 ? "s" : ""} as requirements
                <span className="block text-subhead text-fg-2">The requirements are marked as turned into a project.</span>
              </span>
            </label>
          )}
        </Panel>
      )}
      <div className="flex justify-end gap-2 xl:col-start-2">
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit">Create</Button>
      </div>
    </ActionForm>
  );
}

export function EditProjectButton({ action, values, clients }: { action: FormAction<null>; values: ProjectValues; clients: Option[] }) {
  return (
    <FormSheet
      title="Edit project"
      size="lg"
      trigger={
        <Button size="sm" variant="secondary">
          <Pencil /> Edit
        </Button>
      }
      action={action}
      submitLabel="Save changes"
    >
      <Fields v={values} clients={clients} />
    </FormSheet>
  );
}
