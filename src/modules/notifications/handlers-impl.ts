import "server-only";
import { db } from "@/platform/db";
import { on } from "@/platform/events/outbox";
import { actionEmail, deliverMail } from "@/platform/mail";
import { usersWithPermission } from "@/modules/access/queries";
import { notify } from "./notify";
import { daysUntil, shortDate } from "@/platform/lib/dates";
import { generalChannelId, postNotice, type Notice } from "@/modules/messaging/notices";
import { audienceUserIds } from "@/modules/announcements/service";
import { decisionLabel, entryKindLabel } from "@/modules/research/schema";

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

// ── Milestones (broadcast to the project's team and its formal channel) ──────

/** Someone allowed to stand in as the author of an automatic channel post (shown as "BOS"). */
async function standInAuthor(candidates: (string | null | undefined)[]) {
  for (const id of candidates) if (id && (await db.user.count({ where: { id } }))) return id;
  for (const key of ["ceo", "superadmin"]) {
    const u = await db.user.findFirst({ where: { roleAssignments: { some: { role: { key } } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
    if (u) return u.id;
  }
  return null;
}

on("milestone.changed", async ({ milestoneId, change, byUserId, note, from, to }, { eventId }) => {
  const m = await db.projectMilestone.findUnique({
    where: { id: milestoneId },
    include: {
      project: { select: { id: true, code: true, name: true, createdById: true, channel: { select: { id: true, archivedAt: true } }, members: { where: { removedAt: null }, select: { employee: { select: { userId: true } } } } } },
      owner: { select: { userId: true, fullName: true } },
    },
  });
  if (!m) return;
  const url = `/manage/projects/${m.projectId}/milestones/${m.id}`;
  const who = byUserId ? ((await db.user.findUnique({ where: { id: byUserId }, select: { name: true } }))?.name ?? "Someone") : null;
  const name = `“${m.title}”`;

  if (change === "owner_set") {
    if (!m.owner?.userId) return;
    await notify([m.owner.userId], {
      type: "milestone.update",
      title: `You own the milestone ${name}`,
      body: `${who ?? "A project lead"} made you responsible for it on ${m.project.name}${m.dueOn ? `. Due ${shortDate(m.dueOn)}` : ""}.`,
      url,
      exclude: byUserId,
      dedupeKey: eventId,
    });
    return;
  }

  const [open, done] = await Promise.all([
    db.ticket.count({ where: { milestoneId, status: { in: ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"] } } }),
    db.ticket.count({ where: { milestoneId, status: "DONE" } }),
  ]);
  const left = open ? `${open} open ticket${open === 1 ? "" : "s"} left` : done ? "All its tickets are done" : null;
  const by = who ? ` by ${who}` : "";
  const msg: Record<Exclude<typeof change, "owner_set">, { title: string; text: string | null; tone: Notice["tone"]; email: boolean }> = {
    started: { title: `${name} has started`, text: [m.dueOn ? `Due ${shortDate(m.dueOn)}` : null, m.goal].filter(Boolean).join(". ") || null, tone: "accent", email: false },
    due_soon: { title: `${name} is due ${dueWords(to)}`, text: left, tone: "warning", email: true },
    overdue: { title: `${name} is overdue`, text: [`It was due ${shortDate(to ?? m.dueOn)}`, left].filter(Boolean).join(". "), tone: "danger", email: true },
    rescheduled: { title: `${name} moved to ${shortDate(to)}`, text: `Was ${shortDate(from)}${by}${note ? `: ${note}` : ""}`, tone: (to ?? "") > (from ?? "") ? "warning" : "accent", email: true },
    at_risk: { title: `${name} is at risk`, text: `${note ?? ""}${who ? ` (flagged by ${who})` : ""}`.trim() || null, tone: "warning", email: true },
    back_on_track: { title: `${name} is back on track`, text: note, tone: "success", email: false },
    done: { title: `${name} is done`, text: [note, who ? `Closed by ${who}` : null].filter(Boolean).join(". ") || null, tone: "success", email: true },
    cancelled: { title: `${name} was cancelled`, text: `${note ?? ""}${by ? ` (${by.trim()})` : ""}`.trim() || null, tone: "neutral", email: true },
    reopened: { title: `${name} was reopened`, text: `${note ?? ""}${by ? ` (${by.trim()})` : ""}`.trim() || null, tone: "accent", email: false },
  };
  const c = msg[change];
  await notify([...m.project.members.map((x) => x.employee.userId), m.owner?.userId], {
    type: "milestone.update",
    title: `${m.project.code}: ${c.title}`,
    body: c.text ?? undefined,
    url,
    email: c.email,
    exclude: byUserId,
    dedupeKey: eventId,
  });
  if (m.project.channel && !m.project.channel.archivedAt) {
    const author = await standInAuthor([byUserId, m.createdById, m.project.createdById]);
    if (author) await postNotice(m.project.channel.id, author, { type: "milestone", title: c.title, text: c.text, url, tone: c.tone, auto: !byUserId }, eventId);
  }
});

function dueWords(iso: string | null) {
  if (!iso) return "soon";
  const d = daysUntil(iso) ?? 0;
  return d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
}

// ── R&D ────────────────────────────────────────────────────────────────────

const researchTeam = async (projectId: string) => (await db.projectMember.findMany({ where: { projectId, removedAt: null }, select: { employee: { select: { userId: true } } } })).map((m) => m.employee.userId);

on("research.posted", async ({ entryId }, { eventId }) => {
  const e = await db.researchEntry.findUnique({ where: { id: entryId }, select: { title: true, kind: true, authorId: true, projectId: true, deletedAt: true, author: { select: { name: true } }, project: { select: { name: true } } } });
  if (!e || e.deletedAt) return;
  await notify(await researchTeam(e.projectId), {
    type: "research.update",
    title: `${e.author.name} added to ${e.project.name}`,
    body: `${entryKindLabel[e.kind]}: ${e.title}`,
    url: `/manage/research/${e.projectId}?post=${entryId}`,
    exclude: e.authorId,
    email: false,
    dedupeKey: eventId,
  });
});

on("research.commented", async ({ commentId }, { eventId }) => {
  const c = await db.researchComment.findUnique({
    where: { id: commentId },
    select: { body: true, authorId: true, createdAt: true, deletedAt: true, parentId: true, author: { select: { name: true } }, entry: { select: { id: true, title: true, authorId: true, projectId: true } } },
  });
  if (!c || c.deletedAt) return;
  // The person who posted, and everyone who already wrote in the same thread.
  const thread = c.parentId ? await db.researchComment.findMany({ where: { OR: [{ id: c.parentId }, { parentId: c.parentId }], deletedAt: null, createdAt: { lte: c.createdAt } }, select: { authorId: true } }) : [];
  await notify([c.entry.authorId, ...thread.map((t) => t.authorId)], {
    type: "research.update",
    title: `${c.author.name} ${c.parentId ? "replied" : "commented"} on “${c.entry.title}”`,
    body: c.body.slice(0, 280),
    url: `/manage/research/${c.entry.projectId}?post=${c.entry.id}`,
    exclude: c.authorId,
    dedupeKey: eventId,
  });
});

on("research.finished", async ({ projectId, byUserId }, { eventId }) => {
  const p = await db.project.findUnique({ where: { id: projectId }, select: { name: true, researchOutcome: { select: { decision: true, conclusion: true } } } });
  if (!p?.researchOutcome) return;
  await notify(await researchTeam(projectId), {
    type: "research.update",
    title: `Research finished: ${p.name}`,
    body: `${decisionLabel[p.researchOutcome.decision]}. ${p.researchOutcome.conclusion}`.slice(0, 280),
    url: `/manage/research/${projectId}`,
    exclude: byUserId,
    dedupeKey: eventId,
  });
});

// ── Announcements ──────────────────────────────────────────────────────────

on("announcement.posted", async ({ announcementId }, { eventId }) => {
  const a = await db.announcement.findUnique({
    where: { id: announcementId },
    include: { author: { select: { name: true } }, project: { select: { channel: { select: { id: true, archivedAt: true } } } } },
  });
  if (!a || a.withdrawnAt) return;
  const url = `/manage/announcements/${a.id}`;
  const people = await audienceUserIds({ audience: a.audience, departmentId: a.departmentId, projectId: a.projectId });
  const excerpt = a.body.length > 280 ? `${a.body.slice(0, 280).trimEnd()}…` : a.body;
  await notify(people, {
    type: "announcement",
    title: `${a.author.name}: ${a.title}`,
    body: `${excerpt}${a.requireAck ? "\n\nPlease open it and tap “Got it” to confirm you've read it." : ""}`,
    url,
    exclude: a.authorId,
    forceEmail: a.requireAck,
    dedupeKey: eventId,
  });
  const channelId = a.audience === "EVERYONE" ? await generalChannelId() : a.audience === "PROJECT" && a.project?.channel && !a.project.channel.archivedAt ? a.project.channel.id : null;
  if (channelId) await postNotice(channelId, a.authorId, { type: "announcement", title: a.title, text: excerpt, url, tone: "accent" }, eventId);
});
