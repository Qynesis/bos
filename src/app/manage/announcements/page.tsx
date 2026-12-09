import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { todayISO } from "@/platform/lib/dates";
import { listAnnouncements, postOptions } from "@/modules/announcements/queries";
import { MAX_PIN_DAYS } from "@/modules/announcements/schema";
import { AnnouncementRow } from "@/modules/announcements/components/display";
import { AckButton, NewAnnouncementButton } from "@/modules/announcements/components/announcement-forms";
import { acknowledgeAction, postAnnouncementAction } from "./actions";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const actor = await requireActor();
  const [items, options] = await Promise.all([listAnnouncements(actor), postOptions(actor)]);
  const canPost = options.company || options.projects.length > 0;
  const today = todayISO();
  const maxPin = new Date(Date.parse(`${today}T00:00:00Z`) + MAX_PIN_DAYS * 86_400_000).toISOString().slice(0, 10);
  const pinned = items.filter((a) => a.pinned);
  const rest = items.filter((a) => !a.pinned);
  const row = (a: (typeof items)[number]) => (
    <AnnouncementRow key={a.id} a={a} action={a.requireAck && !a.acked && !a.mineAuthor && !a.withdrawn ? <AckButton action={acknowledgeAction.bind(null, a.id)} /> : undefined} />
  );
  return (
    <Page
      title="Announcements"
      subtitle="News for the company, your department and your projects."
      actions={canPost ? <NewAnnouncementButton action={postAnnouncementAction} options={options} today={today} maxPin={maxPin} /> : null}
    >
      {items.length === 0 ? (
        <Empty icon={<Megaphone />} title="No announcements yet">
          {canPost ? "Post one to tell everyone, a department or a project's team what's going on." : "When the company, your department or your project posts news, it shows here."}
        </Empty>
      ) : (
        <div className="space-y-8">
          {pinned.length > 0 && (
            <section>
              <h2 className="px-4 pb-2 text-headline font-semibold">Pinned</h2>
              <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface" style={{ ["--inset" as string]: "60px" }}>
                {pinned.map(row)}
              </div>
            </section>
          )}
          {rest.length > 0 && (
            <section>
              {pinned.length > 0 && <h2 className="px-4 pb-2 text-headline font-semibold">Earlier</h2>}
              <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface" style={{ ["--inset" as string]: "60px" }}>
                {rest.map(row)}
              </div>
            </section>
          )}
        </div>
      )}
    </Page>
  );
}
