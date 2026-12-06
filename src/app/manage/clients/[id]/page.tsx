import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FolderKanban, Inbox, Phone, Plus, Presentation, Star, Trash2 } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { getClient } from "@/modules/clients/queries";
import { clientStatusLabel, intakeStatusLabel, priorityLabel } from "@/modules/clients/schema";
import { projectStatusLabel, projectStatusTone } from "@/modules/projects/schema";
import { employeeOptions } from "@/modules/projects/queries";
import { AddContactButton, ClientNoteForm, EditClientButton, InternalNotesButton, RequirementLinkButton } from "@/modules/clients/components/client-forms";
import { Page } from "@/platform/ui/page";
import { Group, KV, Row } from "@/platform/ui/group";
import { Badge, InternalBadge } from "@/platform/ui/badge";
import { formatMoney, toMajor } from "@/platform/money";
import { userNames } from "@/modules/projects/queries";
import { Button } from "@/platform/ui/button";
import { ConfirmAction, WhatsAppButton } from "@/platform/ui/form";
import { Empty } from "@/platform/ui/empty";
import { relativeTime, shortDate } from "@/platform/lib/dates";
import { listDocuments, studioOptions, templateOptions } from "@/modules/documents/queries";
import { DocumentTable } from "@/modules/documents/components/document-table";
import { NewDocumentButton } from "@/modules/documents/components/new-document";
import { createDocumentAction } from "../../documents/actions";
import { addClientNoteAction, addContactAction, createIntakeLinkAction, removeContactAction, updateClientAction, updateClientInternalAction } from "../actions";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePagePermission("clients.view");
  const { id } = await params;
  const c = await getClient(actor, id);
  if (!c) notFound();
  const canEdit = actor.can("clients.update");
  const owners = c.internal && canEdit ? await employeeOptions() : [];
  const noteAuthors = await userNames(c.notes.map((n) => n.createdById));
  const canDocs = actor.canAnywhere("documents.view");
  const [docs, docOpts, docTemplates] = canDocs ? await Promise.all([listDocuments(actor, { clientId: c.id, status: "all" }), studioOptions(actor), templateOptions("QUOTATION")]) : [[], null, []];

  return (
    <Page
      title={c.name}
      back={{ href: "/manage/clients", label: "Clients" }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className="num">{c.code}</span>
          <span aria-hidden>·</span>
          <span>{c.kind === "ORGANIZATION" ? "Organization" : "Person"}</span>
          <Badge tone={c.status === "ACTIVE" ? "success" : c.status === "LEAD" ? "purple" : "neutral"}>{clientStatusLabel[c.status]}</Badge>
        </span>
      }
      actions={
        <>
          {actor.can("clients.create") && (
            <Button asChild size="sm" variant="secondary">
              <a href={`/client/onboard?client=${c.id}`}>
                <Presentation /> Client mode
              </a>
            </Button>
          )}
          {actor.can("intake.link.create") && <RequirementLinkButton action={createIntakeLinkAction.bind(null, c.id)} clientName={c.name} />}
          {canEdit && (
            <EditClientButton
              action={updateClientAction.bind(null, c.id)}
              values={{ kind: c.kind, name: c.name, email: c.email, phone: c.phone, whatsapp: c.whatsapp, address: c.address, website: c.website, status: c.status }}
            />
          )}
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <Group title="Details">
            <KV label="Phone">{c.phone ? <a href={`tel:${c.phone}`} className="text-accent">{c.phone}</a> : null}</KV>
            <KV label="WhatsApp">{c.whatsapp ?? null}</KV>
            <KV label="Email">{c.email ? <a href={`mailto:${c.email}`} className="text-accent">{c.email}</a> : null}</KV>
            <KV label="Website">{c.website ? <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-accent">{c.website.replace(/^https?:\/\//, "")}</a> : null}</KV>
            <KV label="Address">{c.address}</KV>
            <KV label="Client since">{shortDate(c.createdAt)}</KV>
          </Group>
          {(c.whatsapp || c.phone) && (
            <div className="-mt-5 flex gap-2 px-4">
              <WhatsAppButton phone={c.whatsapp ?? c.phone} text={`Hello ${c.name}, `} label="Message on WhatsApp" />
              {c.phone && (
                <Button asChild size="sm" variant="secondary">
                  <a href={`tel:${c.phone}`}>
                    <Phone /> Call
                  </a>
                </Button>
              )}
            </div>
          )}

          {c.kind === "ORGANIZATION" || c.contacts.length > 0 ? (
            <Group title="Contacts" action={canEdit ? <AddContactButton action={addContactAction.bind(null, c.id)} /> : undefined}>
              {c.contacts.length === 0 ? (
                <p className="px-4 py-4 text-body text-fg-2">No contacts yet. Add the people you talk to at {c.name}.</p>
              ) : (
                c.contacts.map((p) => (
                  <Row
                    key={p.id}
                    icon={p.isPrimary ? <Star /> : undefined}
                    iconTone={p.isPrimary ? "warning" : undefined}
                    title={p.name}
                    subtitle={[p.designation, p.phone, p.email].filter(Boolean).join(" · ")}
                  >
                    {canEdit && (
                      <ConfirmAction
                        trigger={
                          <Button size="icon-sm" variant="ghost" aria-label={`Remove ${p.name}`}>
                            <Trash2 />
                          </Button>
                        }
                        title={`Remove ${p.name}?`}
                        description="The contact is removed from this client. The change is recorded in the audit trail."
                        confirmLabel="Remove contact"
                        danger
                        action={removeContactAction.bind(null, p.id)}
                      />
                    )}
                  </Row>
                ))
              )}
            </Group>
          ) : null}

          {c.internal && (
            <Group
              title={
                <span className="inline-flex items-center gap-2">
                  Internal <InternalBadge />
                </span>
              }
              description="Staff only. Never shown in client mode, on client links or on documents."
              action={
                canEdit ? (
                  <InternalNotesButton
                    action={updateClientInternalAction.bind(null, c.id)}
                    owners={owners}
                    values={{
                      source: c.source,
                      priority: c.priority,
                      internalNotes: c.internalNotes,
                      risk: c.risk,
                      accountOwnerId: c.accountOwnerId,
                      conversionChance: c.conversionChance,
                      expectedValue: c.expectedValueMinor !== null && c.expectedCurrency ? String(toMajor(c.expectedValueMinor, c.expectedCurrency)) : null,
                      expectedCurrency: c.expectedCurrency,
                    }}
                  />
                ) : undefined
              }
            >
              <KV label="Chance to close">{c.conversionChance !== null ? <span className="num">{c.conversionChance}%</span> : null}</KV>
              <KV label="Expected value">{c.expectedValueMinor !== null && c.expectedCurrency ? <span className="num">{formatMoney(c.expectedValueMinor, c.expectedCurrency)}</span> : null}</KV>
              <KV label="Priority">{c.priority ? priorityLabel[c.priority] : null}</KV>
              <KV label="Account owner">{c.accountOwner?.fullName ?? null}</KV>
              <KV label="Source">{c.source}</KV>
              <KV label="Risks">{c.risk}</KV>
              {c.internalNotes && <p className="whitespace-pre-wrap px-4 py-3 text-body text-fg">{c.internalNotes}</p>}
            </Group>
          )}

          {c.internal && (
            <Group
              title={
                <span className="inline-flex items-center gap-2">
                  Internal notes <InternalBadge />
                </span>
              }
              description="A running log. Notes can't be edited, so the history stays honest."
            >
              <ClientNoteForm action={addClientNoteAction.bind(null, c.id)} />
              {c.notes.map((n) => (
                <div key={n.id} className="px-4 py-3">
                  <p className="whitespace-pre-wrap text-body">{n.body}</p>
                  <p className="mt-1 text-subhead text-fg-2">
                    {noteAuthors.get(n.createdById) ?? "Someone"} · {relativeTime(n.createdAt)}
                  </p>
                </div>
              ))}
            </Group>
          )}
        </div>

        <div className="space-y-8">
          <Group title="Requirements" description="What the client asked for, in their words.">
            {c.intakes.length === 0 ? (
              <Empty icon={<Inbox />} title="No requirements yet" className="py-8">
                Use client mode with the client, or send them a requirement link.
              </Empty>
            ) : (
              c.intakes.map((i) => (
                <Row
                  key={i.id}
                  icon={<Inbox />}
                  iconTone={i.status === "NEW" ? "accent" : "neutral"}
                  title={i.title}
                  subtitle={`${i.via === "LINK" ? "Requirement link" : "Client mode"} · ${relativeTime(i.createdAt)}`}
                  value={<Badge tone={i.status === "NEW" ? "accent" : i.status === "CONVERTED" ? "success" : "neutral"}>{intakeStatusLabel[i.status]}</Badge>}
                  href={`/manage/clients/${c.id}/requirements/${i.id}`}
                />
              ))
            )}
          </Group>

          <Group
            title="Projects"
            action={
              actor.can("projects.create") ? (
                <Button asChild size="sm" variant="plain">
                  <a href={`/manage/projects/new?client=${c.id}`}>
                    <Plus /> New project
                  </a>
                </Button>
              ) : undefined
            }
          >
            {c.projects.length === 0 ? (
              <p className="px-4 py-4 text-body text-fg-2">No projects yet.</p>
            ) : (
              c.projects.map((p) => (
                <Row
                  key={p.id}
                  icon={<FolderKanban />}
                  iconTone="purple"
                  title={p.name}
                  subtitle={`${p.code}${p.clientDeliveryOn ? ` · due ${shortDate(p.clientDeliveryOn)}` : ""}`}
                  value={<Badge tone={projectStatusTone[p.status]}>{projectStatusLabel[p.status]}</Badge>}
                  href={`/manage/projects/${p.id}`}
                />
              ))
            )}
          </Group>
        </div>
      </div>

      {canDocs && (
        <section className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 pb-2">
            <h2 className="text-headline font-semibold">Quotes & invoices</h2>
            {docOpts && actor.canAnywhere("documents.quote.create") && (
              <NewDocumentButton kind="QUOTATION" label="New quotation" action={createDocumentAction} clients={docOpts.clients} projects={docOpts.projects} templates={docTemplates} clientId={c.id} />
            )}
          </div>
          {docs.length === 0 ? (
            <p className="rounded-group border border-separator bg-surface px-4 py-6 text-body text-fg-2">No quotations or invoices for this client yet.</p>
          ) : (
            <DocumentTable rows={docs} showKind showReceived />
          )}
        </section>
      )}
    </Page>
  );
}
