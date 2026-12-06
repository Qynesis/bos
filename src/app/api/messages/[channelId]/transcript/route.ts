import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { audit } from "@/platform/audit";
import { channelAccess } from "@/modules/messaging/access";
import { channelTranscript } from "@/modules/messaging/queries";

export const dynamic = "force-dynamic";

const stamp = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" })
    .format(new Date(iso))
    .replace(",", "");

/** Plain-text transcript. Anyone who reads a formal channel may export it (it's the record); otherwise channel admins. */
export async function GET(_req: Request, { params }: { params: Promise<{ channelId: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { channelId } = await params;
  const access = await channelAccess(actor, channelId);
  if (!access.read) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { channel, messages } = await channelTranscript(channelId);
  if (!channel.formal && !access.admin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const lines = [
    `${channel.project ? `${channel.project.code} · ` : ""}${channel.name}`,
    `${channel.formal ? "Formal channel (official record)" : "Channel"} · exported ${stamp(new Date().toISOString())} (Dhaka time) by ${actor.name}`,
    `${messages.length} messages`,
    "",
  ];
  for (const m of messages) {
    const reply = m.replyTo ? ` (replying to ${m.replyTo.author})` : "";
    const body = m.deleted ? "[message deleted]" : m.body.replace(/\n/g, "\n    ");
    lines.push(`[${stamp(m.at)}] ${m.author}${reply}${m.editedAt ? " (edited)" : ""}:`, `    ${body}`, "");
  }
  await db.$transaction((tx) =>
    audit(tx, actor.userId, { action: "channel.transcript.export", entity: "channel", entityId: channelId, summary: `Exported the transcript of “${channel.name}”` }),
  );
  const file = `${channel.name.replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "channel"}-transcript.txt`;
  return new NextResponse(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${file}"`, "cache-control": "no-store" },
  });
}
