import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FolderKanban, History, Lock, Mail, UserRound } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { getPerson, orgOptions, personFormValues } from "@/modules/employees/queries";
import { OWNER_ONLY_ROLE_KEYS } from "@/modules/access/guards";
import { employeeStatusLabel, employmentTypeLabel, payBasisLabel } from "@/modules/employees/schema";
import { CompensationButton, EditPersonButton, InviteButton } from "@/modules/employees/components/person-forms";
import { accessBreakdown, globalRoles } from "@/modules/access/queries";
import { ExceptionsPanel, RolesPanel, SignInPanel } from "@/modules/access/components/person-access";
import { EffectiveAccess } from "@/modules/access/components/effective-access";
import { auditByUser, auditForPerson } from "@/modules/audit/queries";
import { projectStatusLabel, projectStatusTone } from "@/modules/projects/schema";
import { projectVisibility } from "@/modules/projects/queries";
import type { Prisma } from "@/generated/prisma/client";
import { Page } from "@/platform/ui/page";
import { Group, KV, Row } from "@/platform/ui/group";
import { Badge, type Tone } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { Empty } from "@/platform/ui/empty";
import { WhatsAppButton } from "@/platform/ui/form";
import { formatMoney } from "@/platform/money";
import { dateTime, longDate, relativeTime, shortDate, todayISO } from "@/platform/lib/dates";
import { invitePersonAction, recordCompensationAction, setSignInAction, updatePersonAction } from "../actions";
import { assignRoleAction, removeOverrideAction, removeRoleAction, setOverrideAction } from "../../access/actions";

export const metadata: Metadata = { title: "Person" };

type Tab = "overview" | "projects" | "access" | "salary" | "activity";
const statusTone: Record<string, Tone> = { ACTIVE: "success", ON_LEAVE: "warning", EXITED: "neutral" };

export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const actor = await requirePagePermission("employees.view");
  const { id } = await params;
  const sp = await searchParams;
  const p = await getPerson(actor, id);
  if (!p) notFound();

  const canManage = actor.can("employees.manage");
  const canAssign = actor.can("access.assign");
  const canAudit = actor.can("audit.view");
  const available: Tab[] = ["overview", "projects"];
  if (p.account && canAssign) available.push("access");
  if (p.compensation) available.push("salary");
  if (canAudit) available.push("activity");
  const tab: Tab = available.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  const base = `/manage/people/${p.id}`;
  const options = canManage ? await orgOptions() : null;
  const currentProjects = p.projects.filter((x) => x.current);

  return (
    <Page
      title={p.fullName}
      back={{ href: "/manage/people", label: "People" }}
      width="full"
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span>{p.designation?.name ?? employmentTypeLabel[p.employmentType]}</span>
          <span aria-hidden>·</span>
          <span className="num">{p.code}</span>
          <Badge tone={statusTone[p.status]}>{employeeStatusLabel[p.status]}</Badge>
          {p.isSelf && <Badge tone="accent">You</Badge>}
        </span>
      }
      actions={
        <>
          {canManage && p.invite && p.invite.state !== "joined" && p.status !== "EXITED" && <InviteButton action={invitePersonAction.bind(null, p.id)} again={p.invite.state !== "none"} />}
          {canManage && options && (
            <EditPersonButton action={updatePersonAction.bind(null, p.id)} options={options} values={personFormValues(p)} selfId={p.id} showSensitive={Boolean(p.sensitive)} />
          )}
        </>
      }
    >
      <div className="-mx-4 mb-6 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
        <SegmentedLinks
          value={tab}
          options={[
            { value: "overview", label: "Overview", href: base },
            { value: "projects", label: "Projects", count: currentProjects.length, href: `${base}?tab=projects` },
            ...(available.includes("access") ? [{ value: "access", label: "Access", href: `${base}?tab=access` }] : []),
            ...(available.includes("salary") ? [{ value: "salary", label: "Salary", href: `${base}?tab=salary` }] : []),
            ...(available.includes("activity") ? [{ value: "activity", label: "Activity", href: `${base}?tab=activity` }] : []),
          ]}
        />
      </div>

      {tab === "overview" && <Overview p={p} canManage={canManage} />}
      {tab === "projects" && <Projects p={p} />}
      {tab === "access" && p.account && <AccessTab p={p} account={p.account} canAssign={canAssign} actorIsSuperAdmin={actor.access.isSuperAdmin} projectScope={projectVisibility(actor)} />}
      {tab === "salary" && p.compensation && (
        <SalaryTab p={p} records={p.compensation} canRecord={actor.can("employees.compensation.manage")} />
      )}
      {tab === "activity" && <ActivityTab employeeId={p.id} userId={p.userId} actor={actor} />}
    </Page>
  );
}

type Person = NonNullable<Awaited<ReturnType<typeof getPerson>>>;

function Overview({ p, canManage }: { p: Person; canManage: boolean }) {
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-8">
        <Group title="Work">
          <KV label="Job title">{p.designation?.name ?? null}</KV>
          <KV label="Department">{p.department?.name ?? null}</KV>
          <KV label="Employment">{employmentTypeLabel[p.employmentType]}</KV>
          <KV label="Paid by">{payBasisLabel[p.payBasis]}</KV>
          <KV label="Reports to">
            {p.manager ? (
              <Link href={`/manage/people/${p.manager.id}`} className="text-accent">
                {p.manager.fullName}
              </Link>
            ) : null}
          </KV>
          <KV label="Joined">{p.joinedOn ? longDate(p.joinedOn) : null}</KV>
          {p.status === "EXITED" && <KV label="Last day">{p.exitedOn ? longDate(p.exitedOn) : null}</KV>}
          <KV label="Skills">
            {p.skills.length ? (
              <span className="flex flex-wrap justify-end gap-1.5">
                {p.skills.map((s) => (
                  <Badge key={s}>{s}</Badge>
                ))}
              </span>
            ) : null}
          </KV>
        </Group>
        <Group title="Contact">
          <KV label="Work email">
            <a href={`mailto:${p.workEmail}`} className="text-accent">
              {p.workEmail}
            </a>
          </KV>
          <KV label="Phone">{p.phone ? <a href={`tel:${p.phone}`} className="text-accent">{p.phone}</a> : null}</KV>
        </Group>
        {p.phone && (
          <div className="-mt-5 flex flex-wrap gap-2 px-4">
            <WhatsAppButton phone={p.phone} text={`Hello ${p.fullName.split(" ")[0]}, `} label="WhatsApp" />
          </div>
        )}
      </div>
      <div className="space-y-8">
        {p.invite && (
          <Group title="Account">
            {p.account ? (
              <Row icon={<UserRound />} iconTone={p.account.disabled ? "danger" : "success"} title={p.account.disabled ? "Sign-in is off" : "Has an account"} subtitle={`${p.account.roles.map((r) => r.name).join(", ") || "No company role"} · last active ${p.account.lastSeen ? relativeTime(p.account.lastSeen) : "never"}`} href={`/manage/people/${p.id}?tab=access`} />
            ) : (
              <Row
                icon={<Mail />}
                iconTone={p.invite.state === "pending" ? "accent" : "neutral"}
                title={p.invite.state === "pending" ? "Invitation sent" : p.invite.state === "expired" ? "Invitation expired" : "No account yet"}
                subtitle={
                  p.invite.state === "pending"
                    ? `Sent ${relativeTime(p.invite.history[0].createdAt)}, works until ${shortDate(p.invite.history[0].expiresAt)}`
                    : canManage
                      ? "Send an invitation so they can sign in."
                      : "HR sends the invitation."
                }
              />
            )}
          </Group>
        )}
        {p.reports.length > 0 && (
          <Group title="Their team" inset={56}>
            {p.reports.map((r) => (
              <Row key={r.id} icon={<Avatar name={r.fullName} size={28} />} title={r.fullName} subtitle={r.designation?.name ?? undefined} href={`/manage/people/${r.id}`} />
            ))}
          </Group>
        )}
        {p.sensitive && (
          <Group
            title={
              <span className="flex items-center gap-1.5">
                <Lock className="size-3.5" aria-hidden /> Personal details
              </span>
            }
            footer="Only people allowed to see personal details see this. Changes are logged without the values."
          >
            <KV label="Personal email">{p.sensitive.personalEmail}</KV>
            <KV label="Date of birth">{p.sensitive.dateOfBirth ? longDate(p.sensitive.dateOfBirth) : null}</KV>
            <KV label="National ID">{p.sensitive.nationalId}</KV>
            <KV label="Address">{p.sensitive.address}</KV>
            <KV label="Emergency contact">{p.sensitive.emergencyContact}</KV>
            <KV label="Bank or wallet">{p.sensitive.bankDetails ? <span className="whitespace-pre-line">{p.sensitive.bankDetails}</span> : null}</KV>
            <KV label="HR notes">{p.sensitive.notes ? <span className="whitespace-pre-line">{p.sensitive.notes}</span> : null}</KV>
          </Group>
        )}
      </div>
    </div>
  );
}

function Projects({ p }: { p: Person }) {
  if (p.projects.length === 0)
    return (
      <div className="rounded-group border border-separator bg-surface">
        <Empty icon={<FolderKanban />} title="Not on any project">
          Add people to a project from the project&apos;s Team tab.
        </Empty>
      </div>
    );
  return (
    <Table>
      <THead>
        <tr>
          <th>Project</th>
          <th>Role</th>
          <th className="hidden sm:table-cell">Since</th>
          <th>Status</th>
        </tr>
      </THead>
      <TBody>
        {p.projects.map((x) => (
          <TR key={`${x.id}-${String(x.addedAt)}`} className={x.current ? "relative" : "relative opacity-60"}>
            <td>
              <Link href={`/manage/projects/${x.id}`} className="after:absolute after:inset-0">
                <span className="block font-semibold">{x.name}</span>
                <span className="num block text-subhead text-fg-2">{x.code}</span>
              </Link>
            </td>
            <td>{x.current ? x.role : `${x.role} (removed)`}</td>
            <td className="hidden text-fg-2 sm:table-cell">{shortDate(x.addedAt)}</td>
            <td>
              <Badge tone={projectStatusTone[x.status]}>{projectStatusLabel[x.status]}</Badge>
            </td>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

async function AccessTab({ p, account, canAssign, actorIsSuperAdmin, projectScope }: { p: Person; account: NonNullable<Person["account"]>; canAssign: boolean; actorIsSuperAdmin: boolean; projectScope: Prisma.ProjectWhereInput }) {
  const [roles, breakdown, projects] = await Promise.all([
    globalRoles(),
    accessBreakdown(account.id),
    // Project exceptions can only name projects the person giving them can see.
    db.project.findMany({ where: { AND: [projectScope, { status: { notIn: ["CLOSED", "CANCELLED"] } }] }, orderBy: { code: "desc" }, select: { id: true, code: true, name: true } }),
  ]);
  const first = p.fullName.split(" ")[0];
  // Only the super admin decides who is super admin or CEO, and what a CEO can do.
  const ownerOnly = actorIsSuperAdmin ? [] : OWNER_ONLY_ROLE_KEYS;
  const ownerProtected = (account.isSuperAdmin || account.isCeo) && !actorIsSuperAdmin;
  return (
    <div className="space-y-8">
      <div className="grid gap-8 xl:grid-cols-2">
        <div className="space-y-8">
          <RolesPanel personName={first} roles={account.roles} available={roles.filter((r) => !ownerOnly.includes(r.key))} fixedKeys={ownerOnly} canAssign={canAssign} assign={assignRoleAction.bind(null, account.id)} remove={removeRoleAction.bind(null, account.id)} />
          <SignInPanel personName={first} account={account} canToggle={canAssign && !p.isSelf && !ownerProtected} toggle={setSignInAction.bind(null, p.id, account.disabled)} />
        </div>
        <ExceptionsPanel personName={first} overrides={account.overrides} projects={projects} canAssign={canAssign && (!account.isCeo || actorIsSuperAdmin)} holdsEverything={account.isSuperAdmin} add={setOverrideAction.bind(null, account.id)} remove={removeOverrideAction} />
      </div>
      <section>
        <h2 className="mb-1 text-title-3 font-semibold">What {first} can do</h2>
        <p className="mb-4 text-subhead text-fg-2">Company-wide, from their roles and exceptions. Project roles add more on their own projects.</p>
        <EffectiveAccess states={breakdown.states} />
      </section>
    </div>
  );
}

function SalaryTab({ p, records, canRecord }: { p: Person; records: NonNullable<Person["compensation"]>; canRecord: boolean }) {
  const today = new Date();
  const current = records.find((r) => r.effectiveFrom <= today);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-subhead text-fg-2">Current monthly salary</p>
          <p className="num text-large-title font-bold">{current ? formatMoney(current.monthlyMinor, current.currency) : "Not recorded"}</p>
          {current && <p className="text-subhead text-fg-2">Since {longDate(current.effectiveFrom)}</p>}
        </div>
        {canRecord && <CompensationButton action={recordCompensationAction.bind(null, p.id)} today={todayISO()} currency={current?.currency} />}
      </div>
      {records.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<History />} title="No salary history">
            {p.payBasis === "PROJECT" ? "Project basis people are paid from project budgets. Record a salary only if they also get one." : "Record the joining salary to start the history."}
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>From</th>
              <th className="text-right">Monthly</th>
              <th className="text-right hidden sm:table-cell">Change</th>
              <th>Reason</th>
            </tr>
          </THead>
          <TBody>
            {records.map((r, i) => {
              const prev = records.slice(i + 1).find((x) => x.currency === r.currency);
              const delta = prev ? r.monthlyMinor - prev.monthlyMinor : null;
              const future = r.effectiveFrom > today;
              return (
                <TR key={r.id}>
                  <td>
                    {shortDate(r.effectiveFrom)}
                    {future && (
                      <Badge tone="accent" className="ml-2">
                        Scheduled
                      </Badge>
                    )}
                  </td>
                  <td className="num text-right font-semibold">{formatMoney(r.monthlyMinor, r.currency)}</td>
                  <td className={`num hidden text-right sm:table-cell ${delta && delta > 0 ? "text-success" : delta && delta < 0 ? "text-danger" : "text-fg-2"}`}>
                    {delta === null ? "—" : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatMoney(Math.abs(delta), r.currency)}`}
                  </td>
                  <td className="text-fg-2">{r.reason}</td>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}

async function ActivityTab({ employeeId, userId, actor }: { employeeId: string; userId: string | null; actor: Awaited<ReturnType<typeof requirePagePermission>> }) {
  const [changes, did] = await Promise.all([auditForPerson(actor, employeeId, userId), userId ? auditByUser(actor, userId) : Promise.resolve([])]);
  return (
    <div className="grid gap-8 xl:grid-cols-2">
      <Group title="Changes to this person" footer={<Link href={`/manage/audit?entityId=${employeeId}`} className="text-accent">Open in the audit trail</Link>}>
        {changes.length === 0 ? (
          <p className="px-4 py-3 text-body text-fg-2">Nothing recorded yet.</p>
        ) : (
          changes.map((c) => (
            <div key={c.id} className="px-4 py-2.5">
              <p className="text-body">{c.summary ?? c.action}</p>
              <p className="text-footnote text-fg-2">
                {c.actorName} · <time title={dateTime(c.at)}>{relativeTime(c.at)}</time>
              </p>
            </div>
          ))
        )}
      </Group>
      {userId && (
        <Group title="What they did recently" footer={<Link href={`/manage/audit?person=${userId}`} className="text-accent">See everything they did</Link>}>
          {did.length === 0 ? (
            <p className="px-4 py-3 text-body text-fg-2">Nothing recorded yet.</p>
          ) : (
            did.map((c) => (
              <div key={c.id} className="px-4 py-2.5">
                <p className="text-body">{c.href ? <Link href={c.href} className="hover:text-accent">{c.summary ?? c.action}</Link> : (c.summary ?? c.action)}</p>
                <p className="text-footnote text-fg-2">
                  <time title={dateTime(c.at)}>{relativeTime(c.at)}</time>
                </p>
              </div>
            ))
          )}
        </Group>
      )}
    </div>
  );
}

