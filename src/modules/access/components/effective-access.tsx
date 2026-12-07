import { Ban, Check, Lock } from "lucide-react";
import { PERMISSION_GROUPS } from "@/platform/authz/catalogue";
import type { PermissionState } from "../queries";

/** Read-only view of what one person can do company-wide, and why. */
export function EffectiveAccess({ states }: { states: Map<string, PermissionState> }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {PERMISSION_GROUPS.map((g) => {
        const on = g.permissions.filter((p) => states.get(p.key)?.has).length;
        return (
          <section key={g.key} className="rounded-group border border-separator bg-surface">
            <header className="flex items-center justify-between border-b border-separator px-4 py-2.5">
              <h3 className="text-subhead font-semibold">{g.label}</h3>
              <span className="num text-footnote text-fg-2">
                {on} of {g.permissions.length}
              </span>
            </header>
            <ul className="divide-y divide-separator">
              {g.permissions.map((p) => {
                const s = states.get(p.key);
                return (
                  <li key={p.key} className="flex items-start gap-2.5 px-4 py-2">
                    <span className={`mt-0.5 [&_svg]:size-4 ${s?.blocked ? "text-danger" : s?.has ? "text-success" : "text-fg-3"}`} aria-hidden>
                      {s?.blocked ? <Ban /> : s?.has ? <Check /> : <span className="block size-4 text-center leading-4">–</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-1 text-subhead ${s?.has ? "text-fg" : "text-fg-2"}`}>
                        {p.label}
                        {"sensitive" in p && p.sensitive && <Lock className="size-3 text-fg-3" aria-label="Sensitive" />}
                      </span>
                      <span className="block text-footnote text-fg-3">
                        {s?.blocked ? "Blocked by an exception" : s?.has ? `From ${s.via}` : "Not allowed"}
                        <span className="sr-only">{s?.has ? ": allowed" : ""}</span>
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
