"use client";
import { useState } from "react";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";
import { currencySymbol, formatMoney, toMajor } from "@/platform/money";
import { PAYMENT_METHODS } from "../schema";
import { FilesField } from "./entry-form";

function ChangeAmount({ currency, current, label }: { currency: string; current?: string; label: string }) {
  const [change, setChange] = useState<"add" | "reduce">("add");
  return (
    <>
      <input type="hidden" name="change" value={change} />
      <Segmented
        aria-label="Add or reduce"
        value={change}
        onChange={setChange}
        options={[
          { value: "add", label: "Add" },
          { value: "reduce", label: "Reduce" },
        ]}
      />
      <F name="amount" label={`${label} (${currencySymbol(currency)})`} hint={current}>
        <Input id="amount" name="amount" inputMode="decimal" required className="num" autoComplete="off" placeholder="0" />
      </F>
    </>
  );
}

export function BudgetSheet({
  trigger,
  action,
  currency,
  categories,
  budget,
}: {
  trigger: React.ReactNode;
  action: FormAction<unknown>;
  currency: string;
  categories: { id: string; name: string }[];
  budget: number;
}) {
  return (
    <FormSheet
      title="Change project budget"
      description="Budget changes are kept as a list of additions and reductions, each with its reason. Nothing is overwritten."
      trigger={trigger}
      action={action}
      submitLabel="Save budget change"
    >
      <ChangeAmount currency={currency} label="Amount" current={`Current budget: ${formatMoney(budget, currency)}`} />
      <F name="categoryId" label="For" optional hint="Leave as whole project, or set aside money for one kind of cost.">
        <Select id="categoryId" name="categoryId" defaultValue="">
          <option value="">Whole project</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </F>
      <F name="reason" label="Reason">
        <Textarea id="reason" name="reason" rows={2} required maxLength={500} placeholder="Initial budget agreed in kickoff" />
      </F>
    </FormSheet>
  );
}

export function StaffAllocationSheet({
  trigger,
  action,
  currency,
  people,
  employeeId,
}: {
  trigger: React.ReactNode;
  action: FormAction<unknown>;
  currency: string;
  people: { id: string; fullName: string; payBasis: string }[];
  employeeId?: string;
}) {
  return (
    <FormSheet
      title="Agreed amount for a person"
      description="What a project-basis person will be paid for this project. Payouts are counted against it; what's left shows as due."
      trigger={trigger}
      action={action}
      submitLabel="Save"
    >
      <F name="employeeId" label="Person">
        <Select id="employeeId" name="employeeId" required defaultValue={employeeId ?? ""}>
          <option value="" disabled>
            Choose…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
              {p.payBasis === "SALARY" ? " (salaried)" : ""}
            </option>
          ))}
        </Select>
      </F>
      <ChangeAmount currency={currency} label="Amount" />
      <F name="reason" label="Reason">
        <Textarea id="reason" name="reason" rows={2} required maxLength={500} placeholder="Front-end build, fixed fee" />
      </F>
    </FormSheet>
  );
}

export function PayoutSheet({
  trigger,
  action,
  projectId,
  employeeId,
  name,
  projectName,
  dueMinor,
  currency,
  today,
}: {
  trigger: React.ReactNode;
  action: FormAction<unknown>;
  projectId: string;
  employeeId: string;
  name: string;
  projectName: string;
  dueMinor: number;
  currency: string;
  today: string;
}) {
  return (
    <FormSheet title={`Pay ${name}`} description={`For ${projectName}. Still due: ${formatMoney(dueMinor, currency)}. Recorded as a project-basis payout in the ledger.`} trigger={trigger} action={action} submitLabel="Record payout">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="employeeId" value={employeeId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="amount" label={`Amount (${currencySymbol(currency)})`}>
          <Input id="amount" name="amount" inputMode="decimal" required className="num" autoComplete="off" defaultValue={String(toMajor(dueMinor, currency))} />
        </F>
        <F name="occurredOn" label="Paid on">
          <Input id="occurredOn" name="occurredOn" type="date" required max={today} defaultValue={today} />
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="method" label="Method" optional>
          <Select id="method" name="method" defaultValue="">
            <option value="">Not recorded</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </F>
        <F name="reference" label="Reference" optional>
          <Input id="reference" name="reference" maxLength={120} autoComplete="off" />
        </F>
      </div>
      <F name="note" label="Note" optional>
        <Input id="note" name="note" maxLength={300} placeholder="Milestone 2 delivered" />
      </F>
      <FilesField />
    </FormSheet>
  );
}
