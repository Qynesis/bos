import type { Metadata } from "next";
import Link from "next/link";
import { MailPlus } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { listInvitations, orgOptions, peopleWithoutAccount } from "@/modules/employees/queries";
import { InviteButton, NewPersonButton } from "@/modules/employees/components/person-forms";
import { PeopleTabs } from "@/modules/employees/components/tabs";
import { Page } from "@/platform/ui/page";
import { Group, Row } from "@/platform/ui/group";
import { Badge, type Tone } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { Empty } from "@/platform/ui/empty";
import { ActionButton } from "@/platform/ui/form";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { relativeTime, shortDate } from "@/platform/lib/dates";
import { createPersonAction, invitePersonAction, revokeInvitationAction } from "../actions";

export const metadata: Metadata = { title: "Invitations" };

const tone: Record<string, Tone> = { pending: "accent", accepted: "success", expired: "warning", revoked: "neutral" };
const label: Record<string, string> = { pending: "Waiting", accepted: "Joined", expired: "Expired", revoked: "Cancelled" };

export default async function InvitesPage() {
  const actor = await requirePagePermission("employees.manage");
  const [invites, waiting, options] = await Promise.all([listInvitations(actor), peopleWithoutAccount(actor), orgOptions()]);
  return (
    <Page title="People" width="full" actions={<NewPersonButton action={createPersonAction} options={options} showSensitive={actor.can("employees.sensitive.view")} />}>
      <PeopleTabs actor={actor} value="invites" />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-3 text-title-3 font-semibold">Sent invitations</h2>
          {invites.length === 0 ? (
            <div className="rounded-group border border-separator bg-surface">
              <Empty icon={<MailPlus />} title="No invitations yet">
                Add a person and send an invitation. They set their own password from the link.
              </Empty>
            </div>
          ) : (
            <Table>
              <THead>
                <tr>
                  <th>Person</th>
                  <th className="hidden md:table-cell">Sent</th>
                  <th className="hidden lg:table-cell">By</th>
                  <th>Status</th>
                  <th className="w-0" />
                </tr>
              </THead>
              <TBody>
                {invites.map((i) => (
                  <TR key={i.id}>
                    <td>
                      <Link href={`/manage/people/${i.employee.id}`} className="flex items-center gap-3">
                        <Avatar name={i.employee.fullName} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{i.employee.fullName}</span>
                          <span className="block truncate text-subhead text-fg-2">{i.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="hidden text-fg-2 md:table-cell">
                      {relativeTime(i.createdAt)}
                      {i.state === "pending" && <span className="block text-footnote">Works until {shortDate(i.expiresAt)}</span>}
                    </td>
                    <td className="hidden text-fg-2 lg:table-cell">{i.invitedBy}</td>
                    <td>
                      <Badge tone={tone[i.state]}>{label[i.state]}</Badge>
                    </td>
                    <td className="whitespace-nowrap text-right">
                      {i.state === "pending" && (
                        <ActionButton size="sm" variant="ghost" action={revokeInvitationAction.bind(null, i.id)}>
                          Cancel
                        </ActionButton>
                      )}
                      {i.state === "expired" && !i.employee.userId && i.employee.status !== "EXITED" && <InviteButton action={invitePersonAction.bind(null, i.employee.id)} again variant="plain" />}
                    </td>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </section>
        <Group title="Still without an account" description="People in the directory who can't sign in yet and have no open invitation." inset={56}>
          {waiting.length === 0 ? (
            <p className="px-4 py-3 text-body text-fg-2">Everyone has an account or an open invitation.</p>
          ) : (
            waiting.map((e) => (
              <Row key={e.id} icon={<Avatar name={e.fullName} size={28} />} title={e.fullName} subtitle={e.workEmail}>
                <InviteButton action={invitePersonAction.bind(null, e.id)} variant="plain" />
              </Row>
            ))
          )}
        </Group>
      </div>
    </Page>
  );
}
