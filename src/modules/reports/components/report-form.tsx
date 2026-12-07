"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { ActionForm, F, useFormErrors, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";
import { MOODS, moodLabel } from "../schema";

type Options = {
  projects: { id: string; code: string; name: string }[];
  tickets: { id: string; key: string; title: string; projectId: string }[];
};

type Row = { key: number; projectId: string; ticketId: string; summary: string; hours: string; blockers: string; showBlockers: boolean };

export type ReportDefaults = {
  mood: string | null;
  notes: string | null;
  items: { projectId: string | null; ticketId: string | null; summary: string; hours: number | null; blockers: string | null }[];
} | null;

let seq = 0;
const blank = (): Row => ({ key: ++seq, projectId: "", ticketId: "", summary: "", hours: "", blockers: "", showBlockers: false });

function ItemsError() {
  const e = useFormErrors();
  const row = Object.entries(e).find(([k]) => k.startsWith("items."));
  const msg = e.items ?? (row ? `Work ${Number(row[0].split(".")[1]) + 1}: ${row[1]}` : undefined);
  return msg ? (
    <p role="alert" className="text-subhead text-danger">
      {msg}
    </p>
  ) : null;
}

export function ReportForm({ action, options, defaults, date }: { action: FormAction<{ id: string; updated: boolean }>; options: Options; defaults: ReportDefaults; date: string }) {
  const [rows, setRows] = useState<Row[]>(() =>
    defaults?.items.length
      ? defaults.items.map((i) => ({
          key: ++seq,
          projectId: i.projectId ?? "",
          ticketId: i.ticketId ?? "",
          summary: i.summary,
          hours: i.hours === null ? "" : String(i.hours),
          blockers: i.blockers ?? "",
          showBlockers: Boolean(i.blockers),
        }))
      : [blank()],
  );
  const [mood, setMood] = useState<string>(defaults?.mood ?? "good");
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const total = rows.reduce((s, r) => s + (Number(r.hours) || 0), 0);
  const payload = rows
    .filter((r) => r.summary.trim() || r.projectId || r.ticketId)
    .map((r) => ({ projectId: r.projectId, ticketId: r.ticketId, summary: r.summary, hours: r.hours, blockers: r.showBlockers ? r.blockers : "" }));

  return (
    <ActionForm action={action} className="space-y-5">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="mood" value={mood} />
      <input type="hidden" name="items" value={JSON.stringify(payload)} />

      <ol className="space-y-3">
        {rows.map((r, idx) => {
          const tickets = options.tickets.filter((t) => !r.projectId || t.projectId === r.projectId);
          return (
            <li key={r.key} className="rounded-group border border-separator bg-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-subhead font-semibold text-fg-2">Work {idx + 1}</span>
                {rows.length > 1 && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove work ${idx + 1}`}>
                    <Trash2 /> Remove
                  </Button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem]">
                <label className="block">
                  <span className="mb-1 block text-subhead text-fg-2">Project</span>
                  <Select value={r.projectId} onChange={(e) => set(r.key, { projectId: e.target.value, ticketId: "" })} aria-label={`Project for work ${idx + 1}`}>
                    <option value="">No project (internal work)</option>
                    {options.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-subhead text-fg-2">Ticket</span>
                  <Select
                    value={r.ticketId}
                    onChange={(e) => {
                      const t = options.tickets.find((x) => x.id === e.target.value);
                      set(r.key, { ticketId: e.target.value, ...(t ? { projectId: t.projectId } : {}) });
                    }}
                    aria-label={`Ticket for work ${idx + 1}`}
                    disabled={tickets.length === 0}
                  >
                    <option value="">{tickets.length ? "No ticket" : "No open tickets assigned to you"}</option>
                    {tickets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.key} · {t.title}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-subhead text-fg-2">Hours</span>
                  <Input value={r.hours} onChange={(e) => set(r.key, { hours: e.target.value })} inputMode="decimal" placeholder="0" className="num" aria-label={`Hours for work ${idx + 1}`} />
                </label>
              </div>
              <label className="mt-3 block">
                <span className="mb-1 block text-subhead text-fg-2">What you did</span>
                <Textarea value={r.summary} onChange={(e) => set(r.key, { summary: e.target.value })} rows={2} maxLength={1000} placeholder="Built the checkout page and fixed the payment callback" aria-label={`What you did, work ${idx + 1}`} />
              </label>
              {r.showBlockers ? (
                <label className="mt-3 block">
                  <span className="mb-1 block text-subhead text-fg-2">What is blocking you</span>
                  <Textarea value={r.blockers} onChange={(e) => set(r.key, { blockers: e.target.value })} rows={2} maxLength={1000} placeholder="Waiting for the client's logo files" aria-label={`Blockers for work ${idx + 1}`} />
                </label>
              ) : (
                <button type="button" className="mt-2 text-subhead text-accent hover:underline" onClick={() => set(r.key, { showBlockers: true })}>
                  Something is blocking this
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <ItemsError />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="plain" size="sm" onClick={() => setRows((rs) => [...rs, blank()])} disabled={rows.length >= 20}>
          <Plus /> Add more work
        </Button>
        <span className="num text-subhead text-fg-2">Total {total.toLocaleString("en-US", { maximumFractionDigits: 2 })} hours</span>
      </div>

      <div className="space-y-2">
        <span className="block text-subhead text-fg-2">How did the day go?</span>
        <Segmented aria-label="How did the day go" value={mood} onChange={setMood} options={MOODS.map((m) => ({ value: m, label: moodLabel[m] }))} />
      </div>
      <F name="notes" label="Anything else" optional hint="Plans for tomorrow, things your lead should know.">
        <Textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={defaults?.notes ?? ""} />
      </F>
      <div className="flex justify-end">
        <Button type="submit">{defaults ? "Update report" : "Submit report"}</Button>
      </div>
    </ActionForm>
  );
}
