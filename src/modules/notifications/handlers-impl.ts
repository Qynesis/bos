import "server-only";
import { db } from "@/platform/db";
import { on } from "@/platform/events/outbox";
import { actionEmail, deliverMail } from "@/platform/mail";
import { usersWithPermission } from "@/modules/access/queries";
import { notify } from "./notify";

// Sends one queued email; a refusal throws so the outbox retries with back-off.
on("mail.send", async (p) => {
  await deliverMail(p);
});

on("employee.invited", async ({ invitationId, url }) => {
  const inv = await db.invitation.findUnique({ where: { id: invitationId }, include: { employee: true } });
  if (!inv || inv.acceptedAt || inv.revokedAt) return;
  await deliverMail({
    to: inv.email,
    subject: "You're invited to Qynesis BOS",
    html: actionEmail({
      heading: `Welcome, ${inv.employee.fullName.split(" ")[0]}`,
      intro: "You've been invited to Qynesis BOS, where we run clients, projects, tickets and daily reports. Set your password to get started.",
      action: { label: "Set up my account", url },
      outro: "This link works for 7 days and only once.",
    }),
  });
});

// ── Tickets ────────────────────────────────────────────────────────────────

async function ticketInfo(ticketId: string) {
  return db.ticket.findUnique({
    where: { id: ticketId },
    include: { project: { select: { code: true, name: true } }, assignees: { select: { employee: { select: { userId: true } } } }, route: { select: { ownerUserId: true, autoApprove: true } } },
  });
}
const ref = (t: { number: number; project: { code: string } }) => `${t.project.code}-${t.number}`;

on("ticket.opened", async ({ ticketId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  if (!t || t.status !== "OPEN") return; // auto-approved tickets notify through ticket.approved/assigned
  const approvers = t.route ? [t.route.ownerUserId] : await usersWithPermission("tickets.approve", t.projectId);
  await notify(approvers, {
    type: "ticket.opened",
    title: `Approve ${ref(t)}: ${t.title}`,
    body: `A new ${t.kind.toLowerCase().replace("_", " ")} on ${t.project.name} is waiting for someone to approve it and take responsibility.`,
    url: `/manage/tickets/${t.id}`,
    exclude: t.openedById,
    dedupeKey: eventId,
  });
});

on("ticket.approved", async ({ ticketId, byUserId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  if (!t) return;
  const auto = t.route?.autoApprove && byUserId === t.route.ownerUserId && t.responsibleId === byUserId;
  await notify([t.openedById], {
    type: "ticket.updated",
    title: `${ref(t)} approved`,
    body: `“${t.title}” was approved${auto ? " by the routing rule" : ""}. Its responsible person will assign the work.`,
    url: `/manage/tickets/${t.id}`,
    exclude: byUserId,
    dedupeKey: eventId,
  });
  if (auto) await notify([t.responsibleId], { type: "ticket.assigned", title: `You're responsible for ${ref(t)}`, body: t.title, url: `/manage/tickets/${t.id}`, dedupeKey: `${eventId}:owner` });
});

on("ticket.rejected", async ({ ticketId, reason, byUserId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  if (!t) return;
  await notify([t.openedById], { type: "ticket.updated", title: `${ref(t)} rejected`, body: `“${t.title}”: ${reason}`, url: `/manage/tickets/${t.id}`, exclude: byUserId, dedupeKey: eventId });
});

on("ticket.assigned", async ({ ticketId, employeeIds, byUserId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  if (!t) return;
  const people = await db.employee.findMany({ where: { id: { in: employeeIds } }, select: { userId: true } });
  await notify(
    people.map((p) => p.userId),
    { type: "ticket.assigned", title: `${ref(t)} assigned to you`, body: `${t.title} (${t.project.name})`, url: `/manage/tickets/${t.id}`, exclude: byUserId, dedupeKey: eventId },
  );
});

on("ticket.status_changed", async ({ ticketId, status, byUserId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  if (!t) return;
  const label = { IN_PROGRESS: "is in progress", IN_REVIEW: "is ready for review", DONE: "is done" }[status] ?? "changed";
  const to = status === "IN_REVIEW" ? [t.responsibleId] : [t.openedById, t.responsibleId, ...t.assignees.map((a) => a.employee.userId)];
  await notify(to, { type: "ticket.updated", title: `${ref(t)} ${label}`, body: t.title, url: `/manage/tickets/${t.id}`, exclude: byUserId, dedupeKey: eventId });
});

on("ticket.commented", async ({ ticketId, eventId: commentId, byUserId }, { eventId }) => {
  const t = await ticketInfo(ticketId);
  const c = await db.ticketEvent.findUnique({ where: { id: commentId }, select: { body: true } });
  if (!t || !c) return;
  const who = await db.user.findUnique({ where: { id: byUserId }, select: { name: true } });
  const participants = await db.ticketEvent.findMany({ where: { ticketId, type: "comment" }, select: { actorId: true }, distinct: ["actorId"] });
  await notify([t.openedById, t.responsibleId, ...t.assignees.map((a) => a.employee.userId), ...participants.map((p) => p.actorId)], {
    type: "ticket.updated",
    title: `${who?.name ?? "Someone"} replied on ${ref(t)}`,
    body: (c.body ?? "").slice(0, 280),
    url: `/manage/tickets/${t.id}`,
    exclude: byUserId,
    dedupeKey: eventId,
  });
});

// ── Projects & intake ──────────────────────────────────────────────────────

on("project.member_assigned", async ({ projectId, employeeId, roleName }, { eventId }) => {
  const [p, e] = await Promise.all([
    db.project.findUnique({ where: { id: projectId }, select: { code: true, name: true } }),
    db.employee.findUnique({ where: { id: employeeId }, select: { userId: true } }),
  ]);
  if (!p || !e?.userId) return;
  await notify([e.userId], { type: "project.member", title: `You're on ${p.name}`, body: `You were added to ${p.code} as ${roleName}.`, url: `/manage/projects/${projectId}`, dedupeKey: eventId });
});

on("intake.submitted", async ({ intakeId, clientId, via }, { eventId }) => {
  const i = await db.intake.findUnique({ where: { id: intakeId }, select: { title: true, client: { select: { name: true } } } });
  if (!i) return;
  const reviewers = await usersWithPermission("intake.review");
  await notify(reviewers, {
    type: "intake.new",
    title: `New requirements from ${i.client.name}`,
    body: `“${i.title}” arrived ${via === "LINK" ? "through a requirement link" : "in client mode"}.`,
    url: `/manage/clients/${clientId}/requirements/${intakeId}`,
    email: false,
    dedupeKey: eventId,
  });
});

// ── Messaging ──────────────────────────────────────────────────────────────

on("message.posted", async ({ messageId, mentions }, { eventId }) => {
  const m = await db.message.findUnique({ where: { id: messageId }, select: { body: true, deletedAt: true, authorId: true, channelId: true, author: { select: { name: true } }, channel: { select: { name: true, kind: true } } } });
  if (!m || m.deletedAt) return;
  const where = m.channel.kind === "GENERAL" ? "the company channel" : m.channel.name;
  await notify(mentions, {
    type: "message.mention",
    title: `${m.author.name} mentioned you in ${where}`,
    body: m.body.slice(0, 280),
    url: `/manage/messages/${m.channelId}#m-${messageId}`,
    exclude: m.authorId,
    dedupeKey: eventId,
  });
});
