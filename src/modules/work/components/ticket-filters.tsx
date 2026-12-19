import { Kanban, List } from "lucide-react";
import { ParamSelect, SearchField } from "@/platform/ui/search";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { withParam } from "@/platform/lib/url";
import { PROJECT_KINDS, projectKindPlural } from "@/modules/projects/schema";
import { ProjectOptions, type ProjectOption } from "@/modules/projects/components/project-options";
import { TICKET_KINDS, ticketKindLabel } from "../ticket-schema";

export type TicketLayout = "board" | "table";

/** Board | Table switch. `fallback` is the layout used when the URL doesn't name one. */
export function LayoutSwitch({ base, sp, value, fallback }: { base: string; sp: Record<string, string | undefined>; value: TicketLayout; fallback: TicketLayout }) {
  return (
    <SegmentedLinks
      value={value}
      options={[
        {
          value: "board",
          label: (
            <>
              <Kanban className="size-4" aria-hidden /> Board
            </>
          ),
          href: withParam(base, sp, "layout", fallback === "board" ? undefined : "board"),
        },
        {
          value: "table",
          label: (
            <>
              <List className="size-4" aria-hidden /> Table
            </>
          ),
          href: withParam(base, sp, "layout", fallback === "table" ? undefined : "table"),
        },
      ]}
    />
  );
}

/** Kind, assignee and (optionally) project filters plus search, all kept in the URL. */
export function TicketFilterBar({
  people,
  projects,
  milestones,
  canBeAssigned,
  projectTeamLabel = "Project team",
}: {
  people: { id: string; name: string; member: boolean }[];
  projects?: ProjectOption[];
  /** A project's milestones (project page only). */
  milestones?: { id: string; title: string }[];
  /** Whether "Assigned to me" makes sense (the viewer has an employee record). */
  canBeAssigned: boolean;
  projectTeamLabel?: string;
}) {
  const team = people.filter((p) => p.member);
  const others = people.filter((p) => !p.member);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {projects && (
        <ParamSelect param="area" label="Type of work" className="w-44">
          <option value="">All work</option>
          {PROJECT_KINDS.map((k) => (
            <option key={k} value={k}>
              {projectKindPlural[k]}
            </option>
          ))}
        </ParamSelect>
      )}
      {projects && (
        <ParamSelect param="project" label="Project or area" className="w-44">
          <option value="">Any project or area</option>
          <ProjectOptions projects={projects} />
        </ParamSelect>
      )}
      {milestones && milestones.length > 0 && (
        <ParamSelect param="ms" label="Milestone" className="w-48">
          <option value="">Any milestone</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
          <option value="none">Not in a milestone</option>
        </ParamSelect>
      )}
      <ParamSelect param="kind" label="Kind" className="w-36">
        <option value="">Any kind</option>
        {TICKET_KINDS.map((k) => (
          <option key={k} value={k}>
            {ticketKindLabel[k]}
          </option>
        ))}
      </ParamSelect>
      <ParamSelect param="who" label="Assigned to" className="w-44">
        <option value="">Anyone</option>
        {canBeAssigned && <option value="me">Assigned to me</option>}
        <option value="none">Not assigned</option>
        {team.length > 0 && (
          <optgroup label={projectTeamLabel}>
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        )}
        {others.length > 0 && (
          <optgroup label={team.length ? "Others" : "People"}>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        )}
      </ParamSelect>
      <SearchField placeholder="Search title or number" className="w-full sm:w-56" />
    </div>
  );
}
