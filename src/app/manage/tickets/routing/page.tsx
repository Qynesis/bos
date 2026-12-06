import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Pencil, Plus, Route } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listRoutes, routeOwnerOptions } from "@/modules/work/tickets-queries";
import { projectOptions, employeeOptions } from "@/modules/projects/queries";
import { ticketKindLabel } from "@/modules/work/ticket-schema";
import { RouteSheet } from "@/modules/work/components/ticket-forms";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { ActionButton } from "@/platform/ui/form";
import { Empty } from "@/platform/ui/empty";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { saveRouteAction, setRouteActiveAction } from "../actions";

export const metadata: Metadata = { title: "Ticket routing" };

export default async function RoutingPage() {
  const actor = await requireActor();
  if (!actor.canAnywhere("tickets.routing.manage")) redirect("/manage/forbidden");
  const [routes, owners, allProjects, people] = await Promise.all([listRoutes(actor), routeOwnerOptions(), projectOptions(actor), employeeOptions()]);
  const projects = allProjects.filter((p) => actor.can("tickets.routing.manage", p.id));
  const globalAllowed = actor.can("tickets.routing.manage");
  const peopleOpts = people.filter((p) => p.userId).map((p) => ({ id: p.id, name: p.fullName }));
  const sheet = { projects, owners, people: peopleOpts, globalAllowed };

  return (
    <Page
      title="Ticket routing"
      width="full"
      back={{ href: "/manage/tickets", label: "Tickets" }}
      subtitle="Decide who handles new tickets: a dedicated support person, a project's lead, or a company-wide desk. The most specific rule wins."
      actions={
        <RouteSheet
          {...sheet}
          title="Add rule"
          action={saveRouteAction.bind(null, null)}
          trigger={
            <Button size="sm">
              <Plus /> Add rule
            </Button>
          }
        />
      }
    >
      {routes.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Route />} title="No routing rules yet">
            Without rules, new tickets wait for anyone who can approve them on that project. Add a rule to send, for example, every support ticket to your support desk.
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Applies to</th>
              <th>Responsible</th>
              <th className="hidden md:table-cell">Assigned to</th>
              <th>Approval</th>
              <th className="text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </THead>
          <TBody>
            {routes.map((r) => (
              <TR key={r.id} className={r.active ? "" : "opacity-60"}>
                <td>
                  <span className="block font-semibold">{r.kind ? `${ticketKindLabel[r.kind]} tickets` : "All tickets"}</span>
                  <span className="block text-subhead text-fg-2">{r.project ? `${r.project.code} · ${r.project.name}` : "Every project"}</span>
                  {r.note && <span className="block text-subhead text-fg-3">{r.note}</span>}
                </td>
                <td>{r.ownerName}</td>
                <td className="hidden md:table-cell">{r.assignee?.fullName ?? <span className="text-fg-3">—</span>}</td>
                <td>{r.active ? <Badge tone={r.autoApprove ? "success" : "accent"}>{r.autoApprove ? "Automatic" : "Owner approves"}</Badge> : <Badge>Off</Badge>}</td>
                <td className="text-right whitespace-nowrap">
                  {r.editable && (
                    <span className="inline-flex gap-1">
                      <RouteSheet
                        {...sheet}
                        title="Edit rule"
                        action={saveRouteAction.bind(null, r.id)}
                        values={{ projectId: r.projectId, kind: r.kind, ownerUserId: r.ownerUserId, assigneeId: r.assigneeId, autoApprove: r.autoApprove, note: r.note }}
                        trigger={
                          <Button size="icon-sm" variant="ghost" aria-label="Edit rule">
                            <Pencil />
                          </Button>
                        }
                      />
                      <ActionButton size="sm" variant="ghost" action={setRouteActiveAction.bind(null, r.id, !r.active)}>
                        {r.active ? "Turn off" : "Turn on"}
                      </ActionButton>
                    </span>
                  )}
                </td>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Page>
  );
}
