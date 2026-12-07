"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Search } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";
import { ActionButton, ActionForm, F, type FormAction } from "@/platform/ui/form";
import type { ActionResult } from "@/platform/action";
import { Segmented } from "@/platform/ui/segmented";

export function FindClientForm({ action }: { action: FormAction<{ id: string }> }) {
  const router = useRouter();
  return (
    <ActionForm action={action} refresh={false} onSuccess={(d) => router.push(`/client?client=${d.id}`)} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <F name="q" label="Client code, phone or email" className="flex-1">
        <Input id="q" name="q" required autoComplete="off" placeholder="CL-0007 or 01711…" />
      </F>
      <Button type="submit" variant="secondary" className="sm:mt-6">
        <Search /> Find
      </Button>
    </ActionForm>
  );
}

export function OpenByNumberForm({ action }: { action: FormAction<{ id: string }> }) {
  const router = useRouter();
  return (
    <ActionForm action={action} refresh={false} onSuccess={(d) => router.push(`/client/documents/${d.id}`)} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <F name="number" label="Quotation or invoice number" className="flex-1">
        <Input id="number" name="number" required autoComplete="off" placeholder="QYN-2026-1016" />
      </F>
      <Button type="submit" variant="secondary" className="sm:mt-6">
        Open
      </Button>
    </ActionForm>
  );
}

export function NewDocButton({ action, label, variant }: { action: () => Promise<ActionResult<{ id: string }>>; label: string; variant?: "secondary" }) {
  const router = useRouter();
  return (
    <ActionButton action={action} variant={variant} onSuccess={(d) => router.push(`/client/documents/${d.id}`)}>
      <FilePlus2 /> {label}
    </ActionButton>
  );
}

/** New client and a draft quotation in one step, for when there is no time to capture requirements first. */
export function QuickQuoteForm({ action }: { action: FormAction<{ id: string }> }) {
  const router = useRouter();
  const [kind, setKind] = useState<"INDIVIDUAL" | "ORGANIZATION">("INDIVIDUAL");
  return (
    <ActionForm action={action} refresh={false} onSuccess={(d) => router.push(`/client/documents/${d.id}`)} className="space-y-3">
      <input type="hidden" name="kind" value={kind} />
      <Segmented
        aria-label="Person or company"
        value={kind}
        onChange={setKind}
        options={[
          { value: "INDIVIDUAL", label: "Person" },
          { value: "ORGANIZATION", label: "Company" },
        ]}
      />
      <F name="name" label={kind === "ORGANIZATION" ? "Company name" : "Your name"} htmlFor="qq-name">
        <Input id="qq-name" name="name" required minLength={2} maxLength={160} autoComplete="off" />
      </F>
      <div className="grid gap-3 sm:grid-cols-2">
        <F name="phone" label="Phone" htmlFor="qq-phone">
          <Input id="qq-phone" name="phone" type="tel" inputMode="tel" maxLength={40} autoComplete="off" placeholder="01711…" />
        </F>
        <F name="email" label="Email" optional htmlFor="qq-email">
          <Input id="qq-email" name="email" type="email" maxLength={200} autoComplete="off" />
        </F>
      </div>
      <F name="projectName" label="What is it for?" optional htmlFor="qq-project">
        <Input id="qq-project" name="projectName" maxLength={200} autoComplete="off" placeholder="Online store, mobile app…" />
      </F>
      <Button type="submit">
        <FilePlus2 /> Start the quotation
      </Button>
    </ActionForm>
  );
}
