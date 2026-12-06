"use client";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "./input";
import { Checkbox } from "./controls";

export type Person = { id: string; name: string; detail: string | null; member?: boolean };

/** Searchable multi-select of people (checkbox list). Values submit as `name`. */
export function PeoplePicker({
  people,
  name = "assigneeIds",
  selected = [],
  memberLabel = "On project",
}: {
  people: Person[];
  name?: string;
  selected?: string[];
  memberLabel?: string;
}) {
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set(selected));
  const shown = useMemo(() => people.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), [people, q]);
  return (
    <div>
      {[...chosen].map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" className="pl-9" aria-label="Find a person" />
      </div>
      <div className="inset-rows max-h-72 overflow-y-auto rounded-group border border-separator scrollbar-thin">
        {shown.length === 0 && <p className="px-4 py-3 text-subhead text-fg-2">Nobody matches.</p>}
        {shown.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-hover">
            <Checkbox
              checked={chosen.has(p.id)}
              onCheckedChange={(v) =>
                setChosen((s) => {
                  const n = new Set(s);
                  if (v) n.add(p.id);
                  else n.delete(p.id);
                  return n;
                })
              }
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body">{p.name}</span>
              {p.detail && <span className="block truncate text-subhead text-fg-2">{p.detail}</span>}
            </span>
            {p.member && <span className="text-footnote text-fg-3">{memberLabel}</span>}
          </label>
        ))}
      </div>
      <p className="mt-2 text-footnote text-fg-2">{chosen.size ? `${chosen.size} selected` : "Nobody selected"}</p>
    </div>
  );
}
