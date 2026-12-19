import Link from "next/link";
import { ClipboardList, Flag } from "lucide-react";
import { Badge } from "@/platform/ui/badge";
import { Empty } from "@/platform/ui/empty";
import { AvatarStack } from "@/platform/ui/avatar";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { relativeTime } from "@/platform/lib/dates";
import { Due } from "@/platform/ui/due";
import { cn } from "@/platform/ui/cn";
import { ticketKindLabel, ticketStatusLabel, ticketStatusTone, type TicketStatus } from "../ticket-schema";
import type { TicketRowData } from "../tickets-queries";

type Reply = { by: string; body: string; at: Date };

export function TicketTable({
  rows,
  showProject = true,
  replies,
  empty,
}: {
  rows: TicketRowData[];
  showProject?: boolean;
  /** Newest reply per ticket; given, each row shows it (or that nobody has replied). */
  replies?: Map<string, Reply>;
  empty?: { title: string; text: string; action?: React.ReactNode };
}) {
  if (!rows.length)
    return (
      <div className="rounded-group border border-separator bg-surface">
        <Empty icon={<ClipboardList />} title={empty?.title ?? "No tickets here"} action={empty?.action}>
          {empty?.text}
        </Empty>
      </div>
    );
  return (
    <Table>
      <THead>
        <tr>
          <th>Ticket</th>
          {showProject && <th className="hidden md:table-cell">Project or area</th>}
          <th>Status</th>
          <th className="hidden lg:table-cell">Assigned</th>
          <th className="hidden sm:table-cell">Due</th>
          <th className="hidden xl:table-cell text-right">Updated</th>
        </tr>
      </THead>
      <TBody>
        {rows.map((t) => {
          const closed = t.status === "DONE" || t.status === "REJECTED";
          return (
            <TR key={t.id} className="relative">
              <td className="min-w-64">
                <Link href={`/manage/tickets/${t.id}`} className="block after:absolute after:inset-0">
                  <span className="flex items-center gap-2">
                    {t.priority === 1 && !closed && <span className="size-2 shrink-0 rounded-full bg-danger" title="Urgent" aria-label="Urgent" />}
                    <span className={cn("font-semibold text-fg", closed && "text-fg-2")}>{t.title}</span>
                  </span>
                  <span className="block text-subhead text-fg-2">
                    <span className="num">
                      {t.project.code}-{t.number}
                    </span>{" "}
                    · {ticketKindLabel[t.kind]}
                    {t.milestone && (
                      <span className="whitespace-nowrap">
                        {" "}
                        · <Flag className="inline size-3 align-[-1px] text-fg-3" aria-label="Milestone" /> {t.milestone.title}
                      </span>
                    )}
                  </span>
                  {replies && (
                    <span className="mt-1 block max-w-xl truncate text-subhead text-fg-2">
                      {replies.has(t.id) ? (
                        <>
                          <span className="font-medium text-fg">{replies.get(t.id)!.by}:</span> {replies.get(t.id)!.body} <span className="text-fg-3">· {relativeTime(replies.get(t.id)!.at)}</span>
                        </>
                      ) : (
                        <span className="text-fg-3">No reply yet</span>
                      )}
                    </span>
                  )}
                </Link>
              </td>
              {showProject && <td className="hidden max-w-56 truncate text-fg-2 md:table-cell">{t.project.name}</td>}
              <td>
                <Badge tone={ticketStatusTone[t.status as TicketStatus]}>{ticketStatusLabel[t.status as TicketStatus]}</Badge>
              </td>
              <td className="hidden lg:table-cell">{t.assignees.length ? <AvatarStack names={t.assignees.map((a) => a.employee.fullName)} /> : <span className="text-fg-3">—</span>}</td>
              <td className="hidden sm:table-cell">
                <Due date={t.dueOn} done={closed} />
              </td>
              <td className="hidden text-right text-subhead text-fg-2 xl:table-cell">{relativeTime(t.updatedAt)}</td>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
