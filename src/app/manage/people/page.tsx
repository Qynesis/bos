import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { listPeople, orgOptions, peopleCounts } from "@/modules/employees/queries";
import { employeeStatusLabel, employmentTypeLabel } from "@/modules/employees/schema";
import { NewPersonButton } from "@/modules/employees/components/person-forms";
import { PeopleTabs } from "@/modules/employees/components/tabs";
import { Page } from "@/platform/ui/page";
import { Badge, type Tone } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { Empty } from "@/platform/ui/empty";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { ParamSelect, SearchField } from "@/platform/ui/search";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { withParam } from "@/platform/lib/url";
import { createPersonAction } from "./actions";

export const metadata: Metadata = { title: "People" };

const statusTone: Record<string, Tone> = { ACTIVE: "success", ON_LEAVE: "warning", EXITED: "neutral" };

function AccountState({ a }: { a: NonNullable<Awaited<ReturnType<typeof listPeople>>[number]["account"]> }) {
  if (a.invite === "joined") return a.disabled ? <Badge tone="danger">Sign-in off</Badge> : <span className="text-fg-2">{a.roles.join(", ") || "No role"}</span>;
  if (a.invite === "pending") return <Badge tone="accent">Invited</Badge>;
  if (a.invite === "expired") return <Badge tone="warning">Invite expired</Badge>;
  return <Badge>No account</Badge>;
}

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePagePermission("employees.view");
  const sp = await searchParams;
  const canManage = actor.can("employees.manage");
  const [rows, counts, options] = await Promise.all([listPeople(actor, sp), peopleCounts(), orgOptions()]);
  const current = (counts.ACTIVE ?? 0) + (counts.ON_LEAVE ?? 0);
  const showAccount = rows.some((r) => r.account);
  const addButton = canManage ? <NewPersonButton action={createPersonAction} options={options} showSensitive={actor.can("employees.sensitive.view")} /> : undefined;

  return (
    <Page title="People" width="full" actions={addButton}>
      <PeopleTabs actor={actor} value="directory" />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
          <SegmentedLinks
            value={sp.status ?? "current"}
            options={[
              { value: "current", label: "Current", count: current, href: withParam("/manage/people", sp, "status", undefined) },
              { value: "ON_LEAVE", label: "On leave", count: counts.ON_LEAVE ?? 0, href: withParam("/manage/people", sp, "status", "ON_LEAVE") },
              { value: "EXITED", label: "Left", count: counts.EXITED ?? 0, href: withParam("/manage/people", sp, "status", "EXITED") },
              { value: "all", label: "All", href: withParam("/manage/people", sp, "status", "all") },
            ]}
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {options.departments.length > 0 && (
            <ParamSelect param="department" label="Department" className="sm:w-52">
              <option value="">All departments</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </ParamSelect>
          )}
          <SearchField placeholder="Search name, code, email, phone, skill" className="sm:w-80" />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Users />} title={sp.q ? "Nobody matches" : "Nobody here"} action={!sp.q ? addButton : undefined}>
            {sp.q ? "Try part of a name, a staff code or a skill." : "People you add appear here. Invite them so they can sign in."}
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Person</th>
              <th className="hidden md:table-cell">Department</th>
              <th className="hidden lg:table-cell">Contact</th>
              <th className="hidden text-right sm:table-cell">Projects</th>
              {showAccount && <th className="hidden xl:table-cell">Access</th>}
              <th>Status</th>
            </tr>
          </THead>
          <TBody>
            {rows.map((p) => (
              <TR key={p.id} className="relative">
                <td>
                  <Link href={`/manage/people/${p.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                    <Avatar name={p.fullName} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-fg">{p.fullName}</span>
                      <span className="block truncate text-subhead text-fg-2">
                        {p.designation ?? employmentTypeLabel[p.employmentType]} · <span className="num">{p.code}</span>
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="hidden text-fg-2 md:table-cell">{p.department ?? "—"}</td>
                <td className="hidden text-fg-2 lg:table-cell">
                  <span className="block truncate">{p.workEmail}</span>
                  {p.phone && <span className="block text-subhead">{p.phone}</span>}
                </td>
                <td className="num hidden text-right sm:table-cell">{p.projects}</td>
                {showAccount && <td className="hidden xl:table-cell">{p.account && <AccountState a={p.account} />}</td>}
                <td>
                  <Badge tone={statusTone[p.status]}>{employeeStatusLabel[p.status]}</Badge>
                </td>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Page>
  );
}
