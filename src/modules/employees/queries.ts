import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { CEO_ROLE_KEY, SUPERADMIN_ROLE_KEY } from "@/platform/authz/catalogue";
import { toISODate } from "@/platform/lib/dates";
import { canOpenProject } from "@/modules/projects/queries";

export type PeopleFilter = { q?: string; status?: string; department?: string };

type InviteState = "none" | "pending" | "expired" | "joined";

function inviteState(e: { userId: string | null; invitations: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date }[] }): InviteState {
  if (e.userId) return "joined";
  const live = e.invitations.find((i) => !i.acceptedAt && !i.revokedAt);
  if (!live) return "none";
  return live.expiresAt < new Date() ? "expired" : "pending";
}

/** Staff directory. Contact details are visible to everyone with employees.view; personal details never are here. */
export async function listPeople(actor: Actor, f: PeopleFilter) {
  actor.require("employees.view");
  const status = f.status === "all" ? undefined : f.status === "ON_LEAVE" || f.status === "EXITED" ? f.status : f.status === "ACTIVE" ? "ACTIVE" : { not: "EXITED" as const };
  const q = f.q?.trim();
  const where: Prisma.EmployeeWhereInput = {
    ...(status ? { status } : {}),
    ...(f.department ? { departmentId: f.department } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
            { workEmail: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { skills: { has: q.toLowerCase() } },
          ],
        }
      : {}),
  };
  const seeAccounts = actor.can("employees.manage") || actor.can("access.assign");
  const rows = await db.employee.findMany({
    where,
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
    select: {
      id: true,
      code: true,
      fullName: true,
      workEmail: true,
      phone: true,
      status: true,
      employmentType: true,
      payBasis: true,
      joinedOn: true,
      skills: true,
      userId: true,
      designation: { select: { name: true } },
      department: { select: { name: true } },
      invitations: { orderBy: { createdAt: "desc" }, take: 1, select: { acceptedAt: true, revokedAt: true, expiresAt: true } },
      user: { select: { disabledAt: true, roleAssignments: { select: { role: { select: { name: true, key: true } } } } } },
      _count: { select: { projectMembers: { where: { removedAt: null } } } },
    },
  });
  return rows.map((e) => ({
    id: e.id,
    code: e.code,
    fullName: e.fullName,
    workEmail: e.workEmail,
    phone: e.phone,
    status: e.status,
    employmentType: e.employmentType,
    payBasis: e.payBasis,
    joinedOn: e.joinedOn,
    skills: e.skills,
    designation: e.designation?.name ?? null,
    department: e.department?.name ?? null,
    projects: e._count.projectMembers,
    account: seeAccounts ? { invite: inviteState(e), disabled: Boolean(e.user?.disabledAt), roles: e.user?.roleAssignments.map((r) => r.role.name) ?? [] } : null,
  }));
}

export async function peopleCounts() {
  const rows = await db.employee.groupBy({ by: ["status"], _count: true });
  return Object.fromEntries(rows.map((r) => [r.status, r._count])) as Partial<Record<"ACTIVE" | "ON_LEAVE" | "EXITED", number>>;
}

export async function orgOptions() {
  const [departments, designations, managers] = await Promise.all([
    db.department.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.designation.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.employee.findMany({ where: { status: { not: "EXITED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);
  return { departments, designations, managers };
}

/**
 * One person, masked by permission: personal details need employees.sensitive.view, salary history needs
 * employees.compensation.view, the account (roles, exceptions, sign-in) needs access.assign or employees.manage.
 */
export async function getPerson(actor: Actor, id: string) {
  actor.require("employees.view");
  const e = await db.employee.findUnique({
    where: { id },
    include: {
      designation: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      manager: { select: { id: true, fullName: true } },
      reports: { where: { status: { not: "EXITED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, designation: { select: { name: true } } } },
      projectMembers: {
        orderBy: { createdAt: "desc" },
        select: { removedAt: true, createdAt: true, role: { select: { name: true } }, project: { select: { id: true, code: true, name: true, status: true } } },
      },
      invitations: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true } },
    },
  });
  if (!e) return null;
  const isSelf = actor.employeeId === e.id;
  const seeSensitive = actor.can("employees.sensitive.view");
  const seePay = actor.can("employees.compensation.view");
  const seeAccount = actor.can("access.assign") || actor.can("employees.manage");

  const [compensation, account] = await Promise.all([
    seePay ? db.compensationRecord.findMany({ where: { employeeId: id }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }] }) : null,
    seeAccount && e.userId
      ? db.user.findUnique({
          where: { id: e.userId },
          select: {
            id: true,
            email: true,
            disabledAt: true,
            twoFactorEnabled: true,
            createdAt: true,
            sessions: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
            roleAssignments: { orderBy: { createdAt: "asc" }, select: { createdAt: true, role: { select: { id: true, key: true, name: true, description: true } } } },
            overrides: { orderBy: { createdAt: "desc" }, select: { id: true, permissionKey: true, effect: true, reason: true, createdAt: true, project: { select: { id: true, code: true, name: true } } } },
          },
        })
      : null,
  ]);

  return {
    id: e.id,
    code: e.code,
    fullName: e.fullName,
    workEmail: e.workEmail,
    phone: e.phone,
    status: e.status,
    employmentType: e.employmentType,
    payBasis: e.payBasis,
    joinedOn: e.joinedOn,
    exitedOn: e.exitedOn,
    skills: e.skills,
    designation: e.designation,
    department: e.department,
    manager: e.manager,
    reports: e.reports,
    userId: e.userId,
    isSelf,
    // Only projects the viewer can open themselves: a colleague's profile doesn't reveal the others.
    projects: e.projectMembers.filter((m) => isSelf || canOpenProject(actor, m.project.id)).map((m) => ({ ...m.project, role: m.role.name, current: !m.removedAt, addedAt: m.createdAt })),
    sensitive: seeSensitive
      ? {
          personalEmail: e.personalEmail,
          dateOfBirth: e.dateOfBirth,
          nationalId: e.nationalId,
          address: e.address,
          emergencyContact: e.emergencyContact,
          bankDetails: e.bankDetails,
          notes: e.notes,
        }
      : null,
    compensation: compensation?.map((c) => ({ id: c.id, effectiveFrom: c.effectiveFrom, monthlyMinor: Number(c.monthlyMinor), currency: c.currency, reason: c.reason, createdAt: c.createdAt })) ?? null,
    invite: seeAccount ? { state: inviteState(e), history: e.invitations } : null,
    account: account
      ? {
          id: account.id,
          email: account.email,
          disabled: Boolean(account.disabledAt),
          twoFactor: account.twoFactorEnabled,
          since: account.createdAt,
          lastSeen: account.sessions[0]?.updatedAt ?? null,
          isSuperAdmin: account.roleAssignments.some((r) => r.role.key === SUPERADMIN_ROLE_KEY),
          isCeo: account.roleAssignments.some((r) => r.role.key === CEO_ROLE_KEY),
          roles: account.roleAssignments.map((r) => ({ ...r.role, since: r.createdAt })),
          overrides: account.overrides,
        }
      : null,
  };
}

/** Values for the edit form: sensitive values only when the editor may see them. */
export function personFormValues(p: NonNullable<Awaited<ReturnType<typeof getPerson>>>) {
  return {
    fullName: p.fullName,
    workEmail: p.workEmail,
    phone: p.phone,
    designationId: p.designation?.id ?? null,
    departmentId: p.department?.id ?? null,
    employmentType: p.employmentType,
    payBasis: p.payBasis,
    status: p.status,
    joinedOn: toISODate(p.joinedOn),
    exitedOn: toISODate(p.exitedOn),
    managerId: p.manager?.id ?? null,
    skills: p.skills.join(", "),
    sensitive: p.sensitive
      ? {
          personalEmail: p.sensitive.personalEmail,
          dateOfBirth: toISODate(p.sensitive.dateOfBirth),
          nationalId: p.sensitive.nationalId,
          address: p.sensitive.address,
          emergencyContact: p.sensitive.emergencyContact,
          bankDetails: p.sensitive.bankDetails,
          notes: p.sensitive.notes,
        }
      : null,
  };
}
export type PersonFormValues = ReturnType<typeof personFormValues>;

export async function listInvitations(actor: Actor) {
  actor.require("employees.manage");
  const rows = await db.invitation.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, email: true, createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true, invitedById: true, employee: { select: { id: true, fullName: true, code: true, phone: true, userId: true, status: true } } },
  });
  const inviters = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.invitedById))] } }, select: { id: true, name: true } });
  const name = new Map(inviters.map((u) => [u.id, u.name]));
  const now = new Date();
  return rows.map((r) => ({
    ...r,
    invitedBy: name.get(r.invitedById) ?? "Unknown",
    state: r.acceptedAt ? ("accepted" as const) : r.revokedAt ? ("revoked" as const) : r.expiresAt < now ? ("expired" as const) : ("pending" as const),
  }));
}

/** People who still need an account: no user and no live invitation. */
export async function peopleWithoutAccount(actor: Actor) {
  actor.require("employees.manage");
  return db.employee.findMany({
    where: { userId: null, status: { not: "EXITED" }, invitations: { none: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, code: true, workEmail: true },
  });
}

/** Current monthly salary per person (latest record that has taken effect), plus the next scheduled change. */
export async function compensationOverview(actor: Actor) {
  actor.require("employees.compensation.view");
  const today = new Date();
  const [people, records] = await Promise.all([
    db.employee.findMany({
      where: { status: { not: "EXITED" } },
      orderBy: { fullName: "asc" },
      select: { id: true, code: true, fullName: true, payBasis: true, employmentType: true, designation: { select: { name: true } }, department: { select: { name: true } } },
    }),
    db.compensationRecord.findMany({ orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], select: { employeeId: true, effectiveFrom: true, monthlyMinor: true, currency: true, reason: true } }),
  ]);
  const byPerson = new Map<string, typeof records>();
  for (const r of records) {
    const list = byPerson.get(r.employeeId) ?? [];
    list.push(r);
    byPerson.set(r.employeeId, list);
  }
  const rows = people.map((p) => {
    const list = byPerson.get(p.id) ?? [];
    const current = list.find((r) => r.effectiveFrom <= today) ?? null;
    const upcoming = list.filter((r) => r.effectiveFrom > today).at(-1) ?? null;
    const previous = current ? (list.slice(list.indexOf(current) + 1).find((r) => r.currency === current.currency) ?? null) : null;
    return {
      ...p,
      designation: p.designation?.name ?? null,
      department: p.department?.name ?? null,
      current: current ? { monthlyMinor: Number(current.monthlyMinor), currency: current.currency, since: current.effectiveFrom } : null,
      previousMinor: previous ? Number(previous.monthlyMinor) : null,
      upcoming: upcoming ? { monthlyMinor: Number(upcoming.monthlyMinor), currency: upcoming.currency, from: upcoming.effectiveFrom } : null,
    };
  });
  const totals = new Map<string, { monthlyMinor: number; people: number }>();
  for (const r of rows) {
    if (!r.current) continue;
    const t = totals.get(r.current.currency) ?? { monthlyMinor: 0, people: 0 };
    t.monthlyMinor += r.current.monthlyMinor;
    t.people += 1;
    totals.set(r.current.currency, t);
  }
  return { rows, totals: [...totals.entries()].map(([currency, t]) => ({ currency, ...t })) };
}

export async function orgLists(actor: Actor) {
  actor.require("employees.view");
  const active = { where: { status: { not: "EXITED" as const } } };
  const [departments, designations] = await Promise.all([
    db.department.findMany({ orderBy: [{ archived: "asc" }, { name: "asc" }], select: { id: true, name: true, archived: true, _count: { select: { employees: active } } } }),
    db.designation.findMany({ orderBy: [{ archived: "asc" }, { name: "asc" }], select: { id: true, name: true, archived: true, _count: { select: { employees: active } } } }),
  ]);
  const map = (r: (typeof departments)[number]) => ({ id: r.id, name: r.name, archived: r.archived, people: r._count.employees });
  return { departments: departments.map(map), designations: designations.map(map) };
}
