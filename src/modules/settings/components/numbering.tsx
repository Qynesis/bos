"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { previewNumber } from "../schema";

export type SequenceValues = { key: string; label: string; format: string; padding: number; nextValue: number; lastUsed: string | null; lastValue: number | null };

export function SequenceSheet({ seq, action }: { seq: SequenceValues; action: FormAction<void> }) {
  const [format, setFormat] = useState(seq.format);
  const [padding, setPadding] = useState(String(seq.padding));
  const [next, setNext] = useState(String(seq.nextValue));
  const pad = Number(padding) || 1;
  const n = Number(next) || 0;
  const valid = /\{N\}/.test(format);
  const year = new Date().getFullYear();
  return (
    <FormSheet
      title={`${seq.label} numbering`}
      description="Numbers are taken in order and never reused. Changes apply to the next number handed out."
      submitLabel="Save numbering"
      action={action}
      trigger={
        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${seq.label.toLowerCase()} numbering`}>
          <Pencil />
        </Button>
      }
    >
      <F name="format" label="Format" htmlFor={`f-${seq.key}`} hint="{YYYY} is the year it's issued (Dhaka time), {N} the running number.">
        <Input id={`f-${seq.key}`} name="format" required maxLength={40} value={format} onChange={(e) => setFormat(e.target.value)} className="font-mono" spellCheck={false} />
      </F>
      <div className="flex flex-wrap gap-2">
        {["{YYYY}", "{N}"].map((t) => (
          <Button key={t} type="button" size="sm" variant="tinted" onClick={() => setFormat((f) => (f.includes(t) && t === "{N}" ? f : f + t))}>
            Add {t}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <F name="padding" label="Digits" htmlFor={`p-${seq.key}`} hint="Zeros fill the number up to this width.">
          <Input id={`p-${seq.key}`} name="padding" type="number" min={1} max={8} required value={padding} onChange={(e) => setPadding(e.target.value)} />
        </F>
        <F name="nextValue" label="Next number" htmlFor={`n-${seq.key}`} hint={seq.lastValue ? `Last used: ${seq.lastValue}` : "Nothing numbered in this format yet."}>
          <Input id={`n-${seq.key}`} name="nextValue" type="number" min={1} required value={next} onChange={(e) => setNext(e.target.value)} />
        </F>
      </div>
      <div className="rounded-group bg-grouped px-4 py-3">
        <p className="text-footnote text-fg-2">Next {seq.label.toLowerCase().replace(/s$/, "")} gets</p>
        <p className="num mt-0.5 font-mono text-headline font-semibold break-all">{valid ? previewNumber(format, n, pad, year) : "Add {N} to the format"}</p>
        {valid && <p className="num mt-1 font-mono text-footnote text-fg-3">then {previewNumber(format, n + 1, pad, year)}, {previewNumber(format, n + 2, pad, year)}…</p>}
      </div>
    </FormSheet>
  );
}
