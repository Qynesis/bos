import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FolderKanban, Plus } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { getIntake } from "@/modules/clients/queries";
import { intakeStatusLabel } from "@/modules/clients/schema";
import { ReviewIntakeButton } from "@/modules/clients/components/review-intake";
import { Page } from "@/platform/ui/page";
import { Group, KV, Row } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { longDate, relativeTime } from "@/platform/lib/dates";
import { reviewIntakeAction } from "../../../actions";

export const metadata: Metadata = { title: "Requirements" };

function Text({ children }: { children: string | null | undefined }) {
  if (!children) return <p className="px-4 py-3 text-body text-fg-3">Not given</p>;
  return <p className="whitespace-pre-wrap px-4 py-3 text-body leading-relaxed text-fg">{children}</p>;
}

export default async function IntakePage({ params }: { params: Promise<{ id: string; intakeId: string }> }) {
  const actor = await requirePagePermission("clients.view");
  const { id, intakeId } = await params;
  const i = await getIntake(actor, intakeId);
  if (!i || i.clientId !== id) notFound();
  const internal = actor.can("clients.internal.view");
  return (
    <Page
      title={i.title}
      back={{ href: `/manage/clients/${id}`, label: i.client.name }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={i.status === "NEW" ? "accent" : i.status === "CONVERTED" ? "success" : "neutral"}>{intakeStatusLabel[i.status]}</Badge>
          <span>
            {i.via === "LINK" ? "Sent through a requirement link" : "Captured in client mode"} {relativeTime(i.createdAt)}
          </span>
        </span>
      }
      actions={
        <>
          {actor.can("intake.review") && internal && (
            <ReviewIntakeButton action={reviewIntakeAction.bind(null, i.id)} values={{ status: i.status, internalNotes: i.internalNotes, internalEstimate: i.internalEstimate }} />
          )}
          {actor.can("projects.create") && actor.can("intake.review") && i.status !== "CONVERTED" && i.status !== "DROPPED" && (
            <Button asChild size="sm">
              <a href={`/manage/projects/new?intake=${i.id}`}>
                <Plus /> Create project
              </a>
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-8">
        <Group title="What they need">
          <Text>{i.brief}</Text>
        </Group>
        <Group title="Features and pages" footer="Each line becomes a requirement on the project when you create it.">
          <Text>{i.features}</Text>
        </Group>
        <Group title="References">
          <Text>{i.references}</Text>
        </Group>
        <Group title="Timing and budget">
          <KV label="Wanted by">{i.desiredDeadline ? longDate(i.desiredDeadline) : null}</KV>
          <KV label="Budget range">{i.budgetRange}</KV>
          <KV label="Contact person">{i.contactName}</KV>
        </Group>
        {internal && (i.internalEstimate || i.internalNotes) && (
          <Group title="Internal review">
            <KV label="Our estimate">{i.internalEstimate}</KV>
            {i.internalNotes && <Text>{i.internalNotes}</Text>}
          </Group>
        )}
        {i.projects.length > 0 && (
          <Group title="Projects from these requirements">
            {i.projects.map((p) => (
              <Row key={p.id} icon={<FolderKanban />} iconTone="purple" title={p.name} subtitle={p.code} href={`/manage/projects/${p.id}`} />
            ))}
          </Group>
        )}
      </div>
    </Page>
  );
}
