import "server-only";
import { db } from "@/platform/db";
import { configProblems, envSchema } from "@/platform/env-schema";
import { MAX_ATTEMPTS } from "@/platform/events/outbox";
import { mailConfigured, verifyMail } from "@/platform/mail";
import { checkStorage } from "@/platform/storage";
import type { Actor } from "@/platform/auth/actor";
import { ForbiddenError } from "@/platform/errors";
import { readSetting, RETENTION, type TickRecord } from "./maintenance";

export type BackupRecord = { at: string; ok: boolean; database?: string; databaseBytes?: number; filesBytes?: number; kept?: number; keepDays?: number; error?: string };

const within = <T,>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/** Everything Settings → System shows. Checks mail and storage live (5 s each at most). */
export async function systemStatus(actor: Actor) {
  if (!actor.can("settings.manage")) throw new ForbiddenError();
  const production = process.env.NODE_ENV === "production";
  const parsed = envSchema.safeParse(process.env);
  const problems = parsed.success ? configProblems(parsed.data, production) : [{ key: "settings", level: "error" as const, message: "Some required settings are missing." }];

  const dbStart = Date.now();
  const [migration, tick, backup, pending, failing, parked, sentDay, mail, storage] = await Promise.all([
    db.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`SELECT migration_name, finished_at FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`.catch(() => []),
    readSetting<TickRecord>("cron.lastTick"),
    readSetting<BackupRecord>("backup.lastRun"),
    db.outboxEvent.count({ where: { processedAt: null, attempts: { lt: MAX_ATTEMPTS } } }),
    db.outboxEvent.count({ where: { processedAt: null, attempts: { gt: 0, lt: MAX_ATTEMPTS }, lastError: { not: null } } }),
    db.outboxEvent.findMany({
      where: { processedAt: null, attempts: { gte: MAX_ATTEMPTS } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, payload: true, attempts: true, lastError: true, createdAt: true },
    }),
    db.outboxEvent.count({ where: { processedAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } }),
    mailConfigured() ? within(verifyMail(), 5000, { ok: false, error: "The mail server didn't answer within 5 seconds." }) : Promise.resolve({ ok: false, error: "No mail server is set (SMTP_HOST)." }),
    within(checkStorage(), 6000, { ok: false, error: "Storage didn't answer within 5 seconds." }),
  ]);
  const dbMs = Date.now() - dbStart;

  return {
    production,
    version: process.env.BOS_VERSION ?? (production ? "unknown" : "development"),
    node: process.version,
    uptimeSec: Math.round(process.uptime()),
    problems,
    database: { ok: true, ms: dbMs, migration: migration[0]?.migration_name ?? null, migratedAt: migration[0]?.finished_at ?? null },
    mail: { configured: mailConfigured(), ...mail, from: process.env.SMTP_FROM ?? null, host: process.env.SMTP_HOST ?? null },
    storage: { ...storage, bucket: process.env.S3_BUCKET ?? "bos-dev" },
    cron: tick,
    backup,
    outbox: {
      pending,
      failing,
      sentDay,
      parked: parked.map((e) => ({ ...e, summary: summarize(e.type, e.payload) })),
    },
    retention: RETENTION,
  };
}

export type SystemStatus = Awaited<ReturnType<typeof systemStatus>>;

const EVENT_LABEL: Record<string, string> = {
  "mail.send": "Email",
  "employee.invited": "Invitation email",
  "ticket.opened": "Ticket opened",
  "ticket.approved": "Ticket approved",
  "ticket.rejected": "Ticket rejected",
  "ticket.assigned": "Ticket assigned",
  "ticket.status_changed": "Ticket moved",
  "ticket.commented": "Ticket reply",
  "message.posted": "Message mention",
  "intake.submitted": "New requirement",
  "project.member_assigned": "Added to project",
  "document.issued": "Document issued",
  "research.posted": "Research post",
  "research.commented": "Research comment",
  "research.finished": "Research finished",
};

function summarize(type: string, payload: unknown) {
  const label = EVENT_LABEL[type] ?? type;
  const p = (payload ?? {}) as { to?: string; subject?: string };
  return type === "mail.send" && p.to ? `${label} to ${p.to}: ${p.subject ?? ""}` : label;
}
