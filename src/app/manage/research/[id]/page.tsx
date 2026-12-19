import type { Metadata } from "next";
import { requireActor } from "@/platform/auth/actor";
import { getProject } from "@/modules/projects/queries";
import { ProjectView } from "../../projects/[id]/project-view";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const actor = await requireActor();
  const p = await getProject(actor, (await params).id);
  return { title: p ? `${p.name} · ${p.code}` : "Research" };
}

export default async function ResearchPage({ params, searchParams }: Props) {
  const [actor, { id }, sp] = await Promise.all([requireActor(), params, searchParams]);
  return <ProjectView actor={actor} id={id} sp={sp} section="research" />;
}
