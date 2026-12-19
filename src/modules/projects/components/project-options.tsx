import { PROJECT_KINDS, projectKindPlural, type ProjectKind } from "../schema";

export type ProjectOption = { id: string; code: string; name: string; kind: ProjectKind };

/** <option>s for a project picker, grouped into client projects, in-house products, team areas and research. */
export function ProjectOptions({ projects }: { projects: ProjectOption[] }) {
  return PROJECT_KINDS.map((kind) => {
    const of = projects.filter((p) => p.kind === kind);
    if (!of.length) return null;
    return (
      <optgroup key={kind} label={projectKindPlural[kind]}>
        {of.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.code})
          </option>
        ))}
      </optgroup>
    );
  });
}
