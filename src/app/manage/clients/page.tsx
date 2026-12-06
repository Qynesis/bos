import type { Metadata } from "next";
import Link from "next/link";
import { BookUser, Building2, Inbox, Presentation, User } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { listClients, clientCounts, listOpenIntakes } from "@/modules/clients/queries";
import { clientStatusLabel, intakeStatusLabel } from "@/modules/clients/schema";
import { NewClientButton, RequirementLinkButton } from "@/modules/clients/components/client-forms";
import { Page } from "@/platform/ui/page";
import { Group, Row } from "@/platform/ui/group";
import { Badge, type Tone } from "@/platform/ui/badge";
import { Empty } from "@/platform/ui/empty";
import { Button } from "@/platform/ui/button";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { SearchField } from "@/platform/ui/search";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { withParam } from "@/platform/lib/url";
import { relativeTime } from "@/platform/lib/dates";
import { createClientAction, createIntakeLinkAction } from "./actions";

export const metadata: Metadata = { title: "Clients" };

const tone: Record<string, Tone> = { LEAD: "purple", ACTIVE: "success", INACTIVE: "neutral" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePagePermission("clients.view");
  const sp = await searchParams;
  const [rows, counts, intakes] = await Promise.all([listClients(actor, { q: sp.q, status: sp.status }), clientCounts(), listOpenIntakes(actor)]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const canCreate = actor.can("clients.create");

  return (
    <Page
      title="Clients"
      width="wide"
      actions={
        <>
          {canCreate && (
            <Button asChild size="sm" variant="secondary">
              {/* Full page load: client mode locks this browser until the staff password is entered. */}
              <a href="/client/onboard">
                <Presentation /> Client mode
              </a>
            </Button>
          )}
          {actor.can("intake.link.create") && <RequirementLinkButton action={createIntakeLinkAction.bind(null, null)} />}
          {canCreate && <NewClientButton action={createClientAction} />}
        </>
      }
    >
      {intakes.length > 0 && (
        <Group title="New requirements" description="Captured in client mode or through a requirement link. Review them and create projects." className="mb-8">
          {intakes.map((i) => (
            <Row
              key={i.id}
              icon={<Inbox />}
              iconTone={i.status === "NEW" ? "accent" : "neutral"}
              title={i.title}
              subtitle={`${i.client.name} · ${i.via === "LINK" ? "Requirement link" : "Client mode"} · ${relativeTime(i.createdAt)}`}
              value={<Badge tone={i.status === "NEW" ? "accent" : "neutral"}>{intakeStatusLabel[i.status]}</Badge>}
              href={`/manage/clients/${i.client.id}/requirements/${i.id}`}
            />
          ))}
        </Group>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedLinks
          value={sp.status ?? "all"}
          options={[
            { value: "all", label: "All", count: total, href: withParam("/manage/clients", sp, "status", undefined) },
            { value: "LEAD", label: "Leads", count: counts.LEAD ?? 0, href: withParam("/manage/clients", sp, "status", "LEAD") },
            { value: "ACTIVE", label: "Active", count: counts.ACTIVE ?? 0, href: withParam("/manage/clients", sp, "status", "ACTIVE") },
            { value: "INACTIVE", label: "Inactive", count: counts.INACTIVE ?? 0, href: withParam("/manage/clients", sp, "status", "INACTIVE") },
          ]}
        />
        <SearchField placeholder="Search name, code, phone, email" className="sm:w-80" />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<BookUser />} title={sp.q ? "No clients match" : "No clients yet"} action={!sp.q && canCreate ? <NewClientButton action={createClientAction} /> : undefined}>
            {sp.q ? "Try a shorter search, a phone number or a client code." : "Clients appear here when you capture requirements in client mode, send a requirement link or add them yourself."}
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Client</th>
              <th className="hidden md:table-cell">Contact</th>
              <th className="text-right">Projects</th>
              <th>Status</th>
            </tr>
          </THead>
          <TBody>
            {rows.map((c) => (
              <TR key={c.id} className="relative">
                <td>
                  <Link href={`/manage/clients/${c.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-press text-fg-2 [&_svg]:size-4">
                      {c.kind === "ORGANIZATION" ? <Building2 /> : <User />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-fg">{c.name}</span>
                      <span className="num block text-subhead text-fg-2">
                        {c.code}
                        {c._count.intakes > 0 && <span className="ml-2 text-accent">{c._count.intakes} new requirement{c._count.intakes > 1 ? "s" : ""}</span>}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="hidden text-fg-2 md:table-cell">
                  <span className="block">{c.phone ?? "—"}</span>
                  <span className="block text-subhead">{c.email}</span>
                </td>
                <td className="num text-right">{c._count.projects}</td>
                <td>
                  <Badge tone={tone[c.status]}>{clientStatusLabel[c.status]}</Badge>
                </td>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Page>
  );
}
