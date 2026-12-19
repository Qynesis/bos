"use client";
import { useState } from "react";
import { CheckCheck, Download, FileDown, Rocket } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/platform/ui/controls";
import { ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Textarea } from "@/platform/ui/input";
import { cn } from "@/platform/ui/cn";
import { decisionHint, decisionLabel, DECISIONS, type Decision } from "../schema";

/** The full report as PDF or Word, at any time: a working copy while the research is open, final once it is finished. */
export function ReportMenu({ projectId, final, primary }: { projectId: string; final: boolean; primary?: boolean }) {
  const base = `/api/research/${projectId}/report`;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button size="sm" variant={primary ? "primary" : "secondary"}>
          <Download /> {final ? "Download report" : "Download so far"}
        </Button>
      </MenuTrigger>
      <MenuContent>
        {[
          { label: "PDF", href: `${base}?format=pdf` },
          { label: "Word", href: `${base}?format=docx` },
          { label: "PDF without comments", href: `${base}?format=pdf&discussion=0` },
          { label: "Word without comments", href: `${base}?format=docx&discussion=0` },
        ].map((x) => (
          <MenuItem key={x.href} asChild>
            <a href={x.href}>
              <FileDown className="size-4" /> {x.label}
            </a>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function DecisionFields({ v }: { v: { decision?: Decision; conclusion?: string; nextSteps?: string | null } }) {
  const [decision, setDecision] = useState<Decision | null>(v.decision ?? null);
  return (
    <>
      <F name="decision" label="What did you decide?">
        <div role="radiogroup" aria-label="What did you decide?" className="space-y-2">
          {DECISIONS.map((d) => (
            <label key={d} className={cn("flex cursor-pointer items-start gap-3 rounded-group border px-4 py-3 transition-colors", decision === d ? "border-accent bg-accent-soft" : "border-separator hover:bg-hover")}>
              <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} className="mt-0.5 size-4 accent-[var(--accent)]" />
              <span>
                <span className="block text-body font-medium text-fg">{decisionLabel[d]}</span>
                <span className="block text-subhead text-fg-2">{decisionHint[d]}</span>
              </span>
            </label>
          ))}
        </div>
      </F>
      <F name="conclusion" label="Conclusion" hint="What you found out and why you decided this. It comes first in the report.">
        <Textarea id="conclusion" name="conclusion" rows={8} required defaultValue={v.conclusion ?? ""} />
      </F>
      <F name="nextSteps" label="Next steps" optional hint="Start a line with “- ” for a bullet">
        <Textarea id="nextSteps" name="nextSteps" rows={5} defaultValue={v.nextSteps ?? ""} />
      </F>
    </>
  );
}

export function FinishButton({ action, values, openTasks }: { action: FormAction<void>; values: { decision?: Decision; conclusion?: string; nextSteps?: string | null }; openTasks: number }) {
  return (
    <FormSheet
      title="Finish the research"
      description={`The findings are locked and the report becomes final. A lead can reopen it later.${openTasks ? ` ${openTasks === 1 ? "1 task is" : `${openTasks} tasks are`} still open.` : ""}`}
      size="lg"
      trigger={
        <Button size="sm">
          <CheckCheck /> Finish research
        </Button>
      }
      action={action}
      submitLabel="Finish research"
    >
      <DecisionFields v={values} />
    </FormSheet>
  );
}

export function ReopenButton({ action }: { action: FormAction<void> }) {
  return (
    <ConfirmAction
      trigger={
        <Button size="sm" variant="secondary">
          Reopen
        </Button>
      }
      title="Reopen the research?"
      description="Members can add and change findings again. The conclusion is kept as a starting point for when you finish next."
      confirmLabel="Reopen"
      action={action}
    />
  );
}

export function StartExecutionButton({ action }: { action: FormAction<void> }) {
  return (
    <ConfirmAction
      trigger={
        <Button size="sm">
          <Rocket /> Start execution
        </Button>
      }
      title="Start building it?"
      description="This project moves from R&D to In-house products and is in progress again. Its team, tasks and channel stay, and the research stays on its Research tab."
      confirmLabel="Start execution"
      action={action}
    />
  );
}
