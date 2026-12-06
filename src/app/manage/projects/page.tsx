import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, FolderOpen, Plus } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listProjects, projectStatusCounts } from "@/modules/projects/queries";
import { projectStatusLabel, projectStatusTone } from "@/modules/projects/schema";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { Empty } from "@/platform/ui/empty";
import { AvatarStack } from "@/platform/ui/avatar";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { SearchField } from "@/platform/ui/search";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { Due, Progress } from "@/platform/ui/due";
import { withParam } from "@/platform/lib/url";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const view = sp.view ?? "open";
  const filter =
    view === "mine" ? { scope: "mine" as const, status: "open" } : view === "all" ? {} : view === "open" ? { status: "open" } : { status: view };
  const [rows, counts] = await Promise.all([listProjects(actor, { ...filter, q: sp.q }), projectStatusCounts(actor)]);
  const open = (counts.LEAD ?? 0) + (counts.QUOTED ?? 0) + (counts.ACTIVE ?? 0) + (counts.ON_HOLD ?? 0);
  const all = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  const base = "/manage/projects";

  return (
    <Page
      title="Projects"
      width="full"
      actions={
        actor.can("projects.create") ? (
          <Button asChild size="sm">
            <Link href="/manage/projects/new">
              <Plus /> New project
            </Link>
          </Button>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedLinks
          value={view}
          options={[
            { value: "open", label: "Running", count: open, href: withParam(base, sp, "view", undefined) },
            ...(actor.access.memberProjectIds.size ? [{ value: "mine", label: "Mine", href: withParam(base, sp, "view", "mine") }] : []),
            { value: "DELIVERED", label: "Delivered", count: counts.DELIVERED ?? 0, href: withParam(base, sp, "view", "DELIVERED") },
            { value: "CLOSED", label: "Closed", count: counts.CLOSED ?? 0, href: withParam(base, sp, "view", "CLOSED") },
            { value: "all", label: "All", count: all, href: withParam(base, sp, "view", "all") },
          ]}
        />
        <SearchField placeholder="Search projects or clients" className="lg:w-80" />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<FolderKanban />} title={sp.q ? "No projects match" : "No projects here"}>
            {sp.q ? "Try the project code or the client's name." : "Projects are created from a client's requirements or with New project."}
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Project</th>
              <th>Status</th>
              <th>Internal delivery</th>
              <th>Client delivery</th>
              <th className="hidden lg:table-cell">Team</th>
              <th className="text-right">Open issues</th>
              <th className="hidden xl:table-cell">Requirements</th>
              <th className="w-10">
                <span className="sr-only">Drive folder</span>
              </th>
            </tr>
          </THead>
          <TBody>
            {rows.map((p) => {
              const done = p.status === "DELIVERED" || p.status === "CLOSED" || p.status === "CANCELLED";
              const pm = p.members.find((m) => m.role.key === "project_manager");
              return (
                <TR key={p.id} className="relative">
                  <td className="min-w-64">
                    <Link href={`/manage/projects/${p.id}`} className="block after:absolute after:inset-0">
                      <span className="block font-semibold text-fg">{p.name}</span>
                      <span className="block text-subhead text-fg-2">
                        <span className="num">{p.code}</span> · {p.client.name}
                        {pm && <> · PM {pm.employee.fullName}</>}
                      </span>
                    </Link>
                  </td>
                  <td>
                    <Badge tone={projectStatusTone[p.status]}>{projectStatusLabel[p.status]}</Badge>
                  </td>
                  <td>
                    <Due date={p.internalDeliveryOn} done={done} />
                  </td>
                  <td>
                    <Due date={p.clientDeliveryOn} done={done} />
                  </td>
                  <td className="hidden lg:table-cell">
                    {p.members.length ? <AvatarStack names={[...new Set(p.members.map((m) => m.employee.fullName))]} /> : <span className="text-fg-3">—</span>}
                  </td>
                  <td className="num text-right">{p._count.tickets ? <span className="font-semibold text-fg">{p._count.tickets}</span> : <span className="text-fg-3">0</span>}</td>
                  <td className="hidden xl:table-cell">{p._count.requirements ? <Progress value={p.requirements.length} total={p._count.requirements} /> : <span className="text-fg-3">—</span>}</td>
                  <td>
                    {p.driveUrl && (
                      <a href={p.driveUrl} target="_blank" rel="noopener noreferrer" className="relative z-10 flex size-8 items-center justify-center rounded-full text-fg-2 hover:bg-press hover:text-accent" aria-label={`Drive folder for ${p.name}`}>
                        <FolderOpen className="size-4" />
                      </a>
                    )}
                  </td>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </Page>
  );
}
