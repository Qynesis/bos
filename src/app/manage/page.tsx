import { requireActor } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Group, Row } from "@/platform/ui/group";
import { FolderKanban, BookUser } from "lucide-react";

export default async function Home() {
  const actor = await requireActor();
  return (
    <Page title={`Good to see you, ${actor.name.split(" ")[0]}`} subtitle="Here's what needs you today.">
      <Group title="Start">
        <Row icon={<BookUser />} iconTone="accent" title="Take a new client's requirements" href="/client/onboard" document />
        <Row icon={<FolderKanban />} iconTone="purple" title="Projects" href="/manage/projects" />
      </Group>
    </Page>
  );
}
