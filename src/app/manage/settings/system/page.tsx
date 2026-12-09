import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { systemStatus } from "@/modules/system/queries";
import { StatusCard, type Health } from "@/modules/system/components/status";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { Page } from "@/platform/ui/page";
import { Group, Row } from "@/platform/ui/group";
import { ActionButton } from "@/platform/ui/form";
import { dateTime, relativeTime } from "@/platform/lib/dates";
import { retryParkedAction, sendTestEmailAction } from "../actions";

export const metadata: Metadata = { title: "System" };
export const dynamic = "force-dynamic";

const minutesAgo = (iso: string) => (Date.now() - new Date(iso).getTime()) / 60_000;
const size = (b?: number) => (b === undefined ? "—" : b === 0 ? "none" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
function uptime(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export default async function SystemPage() {
  const actor = await requireActor();
  if (!actor.can("settings.manage")) redirect("/manage/forbidden");
  const s = await systemStatus(actor);

  const cronAge = s.cron ? minutesAgo(s.cron.at) : null;
  const cronHealth: Health = cronAge === null ? (s.production ? "error" : "off") : cronAge > 30 ? "error" : cronAge > 15 ? "warning" : "ok";
  const backupAge = s.backup ? minutesAgo(s.backup.at) / 60 : null;
  const backupHealth: Health = !s.backup ? (s.production ? "warning" : "off") : !s.backup.ok || (backupAge ?? 0) > 30 ? "error" : "ok";
  const mailHealth: Health = !s.mail.configured ? (s.production ? "error" : "off") : s.mail.ok ? "ok" : "error";
  const parked = s.outbox.parked;

  return (
    <Page
      title="System"
      width="full"
      back={{ href: "/manage/settings", label: "Settings" }}
      subtitle="Whether BOS can send email, store files, run its scheduled work and keep backups. Checked live each time you open this page."
    >
      <SettingsTabs actor={actor} value="system" />

      {s.problems.length > 0 && (
        <div role="alert" className="mb-6 rounded-group border border-separator bg-surface p-5">
          <p className="flex items-center gap-2 text-headline font-semibold [&_svg]:size-5">
            <TriangleAlert className="text-[#b26f00] dark:text-warning" aria-hidden />
            {s.problems.length === 1 ? "One setting needs attention" : `${s.problems.length} settings need attention`}
          </p>
          <ul className="mt-3 space-y-2">
            {s.problems.map((p) => (
              <li key={p.key} className="text-body">
                <code className="mr-2 rounded bg-press px-1.5 py-0.5 text-subhead">{p.key}</code>
                <span className={p.level === "error" ? "text-danger" : "text-fg"}>{p.message}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-footnote text-fg-2">Change these in the server&rsquo;s .env file, then restart BOS.</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        <StatusCard title="Database" health="ok" headline={`Answering in ${s.database.ms} ms`}>
          <p>Latest change applied: {s.database.migration ?? "unknown"}</p>
          {s.database.migratedAt && <p>Applied {dateTime(s.database.migratedAt)}</p>}
        </StatusCard>

        <StatusCard
          title="Email"
          health={mailHealth}
          headline={!s.mail.configured ? "No mail server is set, so nothing is emailed." : s.mail.ok ? `Connected to ${s.mail.host}` : `Can't reach ${s.mail.host}: ${s.mail.error}`}
          action={s.mail.configured && <ActionButton size="sm" variant="secondary" action={sendTestEmailAction}>Send me a test email</ActionButton>}
        >
          {s.mail.from && <p>Sent from {s.mail.from}</p>}
          <p>Emails that fail are tried again for about two hours before they show below.</p>
        </StatusCard>

        <StatusCard title="File storage" health={s.storage.ok ? "ok" : "error"} headline={s.storage.ok ? `Bucket "${s.storage.bucket}" is reachable` : `Can't use storage: ${s.storage.error}`}>
          <p>Holds issued PDFs, logos, signatures and ledger attachments.</p>
        </StatusCard>

        <StatusCard
          title="Scheduled work"
          health={cronHealth}
          headline={s.cron ? `Last ran ${relativeTime(s.cron.at)}` : "Has never run on this server."}
        >
          {s.cron ? (
            <>
              <p>
                Sent {s.cron.dispatched} background {s.cron.dispatched === 1 ? "task" : "tasks"}, {s.cron.reminded} report {s.cron.reminded === 1 ? "reminder" : "reminders"} ({s.cron.ms} ms)
              </p>
              <p>Runs every 5–10 minutes: email retries, report reminders at 6 pm, hourly clean-up.</p>
            </>
          ) : (
            <p>On Docker the cron service calls it every 5 minutes; on Vercel, vercel.json does. Both need CRON_SECRET.</p>
          )}
        </StatusCard>

        <StatusCard
          title="Backups"
          health={backupHealth}
          headline={
            !s.backup
              ? "No backup recorded yet."
              : s.backup.ok
                ? `Last backup ${relativeTime(s.backup.at)}`
                : `The last backup failed ${relativeTime(s.backup.at)}: ${s.backup.error ?? "unknown error"}`
          }
        >
          {s.backup ? (
            <>
              <p>
                Database {size(s.backup.databaseBytes)}, files {size(s.backup.filesBytes)}
              </p>
              <p>
                {s.backup.kept ?? 0} nightly database backups kept ({s.backup.keepDays ?? 14} days). Copy the backups folder off the server too.
              </p>
            </>
          ) : (
            <p>The Docker backup service records each nightly run here. On a managed database, use the provider&rsquo;s backups.</p>
          )}
        </StatusCard>

        <StatusCard
          title="Background tasks"
          health={parked.length ? "error" : s.outbox.failing ? "warning" : "ok"}
          headline={parked.length ? `${parked.length} stuck after repeated failures` : s.outbox.failing ? `${s.outbox.failing} being retried` : "Nothing stuck"}
        >
          <p>
            {s.outbox.pending} waiting · {s.outbox.sentDay} done in the last 24 hours
          </p>
          <p>Notifications and emails that run after you save something.</p>
        </StatusCard>
      </div>

      {parked.length > 0 && (
        <Group
          className="mt-8"
          title="Stuck background tasks"
          description="These failed every try. Fix the cause (usually the mail settings), then try them again."
          action={parked.length > 1 && <ActionButton size="sm" variant="secondary" action={retryParkedAction.bind(null, null)}>Try all again</ActionButton>}
        >
          {parked.map((e) => (
            <Row
              key={e.id}
              title={e.summary}
              subtitle={`${dateTime(e.createdAt)} · ${e.attempts} tries · ${e.lastError ?? "no error recorded"}`}
              value={<ActionButton size="sm" variant="secondary" action={retryParkedAction.bind(null, e.id)}>Try again</ActionButton>}
            />
          ))}
        </Group>
      )}

      <p className="mt-8 px-1 text-footnote text-fg-2">
        Version {s.version} · Node {s.node} · running for {uptime(s.uptimeSec)}. Expired sign-ins and reset links are removed hourly; delivered
        background tasks after {s.retention.sentEventsDays} days; read notifications after {s.retention.readNotificationsDays} days. The audit trail and
        ledger are never removed.
      </p>
    </Page>
  );
}
