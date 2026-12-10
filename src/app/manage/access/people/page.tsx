import type { Metadata } from "next";
import Link from "next/link";
import { requirePagePermission } from "@/platform/auth/actor";
import { accessPeople } from "@/modules/access/queries";
import { AccessTabs } from "@/modules/access/components/tabs";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { relativeTime } from "@/platform/lib/dates";

export const metadata: Metadata = { title: "Access per person" };

export default async function AccessPeoplePage() {
  const actor = await requirePagePermission("access.assign");
  const rows = await accessPeople(actor);
  const off = rows.filter((r) => r.disabled).length;
  const no2fa = rows.filter((r) => !r.disabled && !r.twoFactor).length;
  return (
    <Page title="Access" width="full" subtitle={`${rows.length - off} people can sign in${off ? `, ${off} turned off` : ""}. ${no2fa ? `${no2fa} without two-step sign-in.` : "Everyone uses two-step sign-in."}`}>
      <AccessTabs actor={actor} value="people" />
      <Table>
        <THead>
          <tr>
            <th>Person</th>
            <th>Roles</th>
            <th className="hidden md:table-cell">Exceptions</th>
            <th className="hidden lg:table-cell">Two-step</th>
            <th className="hidden lg:table-cell">Last active</th>
            <th>Sign-in</th>
          </tr>
        </THead>
        <TBody>
          {rows.map((u) => (
            <TR key={u.id} className={u.employeeId ? "relative" : undefined}>
              <td>
                {u.employeeId ? (
                  <Link href={`/manage/people/${u.employeeId}?tab=access`} className="flex items-center gap-3 after:absolute after:inset-0">
                    <Avatar name={u.name} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{u.name}</span>
                      <span className="block truncate text-subhead text-fg-2">{u.designation ?? u.email}</span>
                    </span>
                  </Link>
                ) : (
                  <span className="flex items-center gap-3">
                    <Avatar name={u.name} size={32} />
                    <span className="block truncate font-semibold">{u.name}</span>
                  </span>
                )}
              </td>
              <td>
                <span className="flex flex-wrap gap-1.5">
                  {u.roles.length ? u.roles.map((r) => <Badge key={r} tone={r === "CEO" ? "purple" : "accent"}>{r}</Badge>) : <span className="text-fg-3">None</span>}
                </span>
              </td>
              <td className="hidden md:table-cell">
                {u.grants + u.denies === 0 ? (
                  <span className="text-fg-3">—</span>
                ) : (
                  <span className="flex flex-wrap gap-1.5">
                    {u.grants > 0 && <Badge tone="success">{u.grants} allowed</Badge>}
                    {u.denies > 0 && <Badge tone="danger">{u.denies} blocked</Badge>}
                  </span>
                )}
              </td>
              <td className="hidden lg:table-cell">{u.twoFactor ? <Badge tone="success">On</Badge> : <span className="text-fg-2">Off</span>}</td>
              <td className="hidden text-fg-2 lg:table-cell">{u.lastSeen ? relativeTime(u.lastSeen) : "Never"}</td>
              <td>{u.disabled ? <Badge tone="danger">Off</Badge> : <Badge tone="success">On</Badge>}</td>
            </TR>
          ))}
        </TBody>
      </Table>
    </Page>
  );
}
