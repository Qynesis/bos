import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { DEFAULT_SEQUENCES } from "@/platform/numbering";
import { highestUsed } from "./service";
import { previewNumber } from "./schema";

export async function getCompany() {
  const c = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!c) return null;
  const logo = c.logoAssetId ? await db.brandAsset.findUnique({ where: { id: c.logoAssetId }, select: { id: true, name: true, width: true, height: true } }) : null;
  return { ...c, logo };
}

export async function listAssets() {
  const [rows, company] = await Promise.all([
    db.brandAsset.findMany({ where: { kind: { not: "SIGNATURE" } }, orderBy: [{ archived: "asc" }, { createdAt: "desc" }], select: { id: true, kind: true, name: true, width: true, height: true, archived: true, createdAt: true } }),
    db.companySettings.findUnique({ where: { id: 1 }, select: { logoAssetId: true } }),
  ]);
  return rows.map((a) => ({ ...a, isCompanyLogo: a.id === company?.logoAssetId }));
}
export type AssetRow = Awaited<ReturnType<typeof listAssets>>[number];

export async function listSequences() {
  const rows = await db.sequence.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return Promise.all(
    DEFAULT_SEQUENCES.map(async (d) => {
      const r = byKey.get(d.key);
      const format = r?.format ?? d.format;
      const used = r ? await highestUsed(db, d.key, format) : null;
      return {
        key: d.key,
        label: d.label,
        setUp: Boolean(r),
        format,
        padding: r?.padding ?? d.padding,
        nextValue: r?.nextValue ?? d.nextValue,
        next: previewNumber(format, r?.nextValue ?? d.nextValue, r?.padding ?? d.padding),
        lastUsed: used?.number ?? null,
        lastValue: used?.value ?? null,
        updatedAt: r?.updatedAt ?? null,
      };
    }),
  );
}
export type SequenceRow = Awaited<ReturnType<typeof listSequences>>[number];

export async function listSignatories() {
  const rows = await db.signatory.findMany({
    orderBy: [{ active: "desc" }, { displayName: "asc" }],
    include: {
      employee: { select: { fullName: true, code: true, status: true, userId: true, designation: { select: { name: true } } } },
      signatureAsset: { select: { id: true, width: true, height: true } },
    },
  });
  return rows.map((s) => ({
    id: s.id,
    displayName: s.displayName,
    title: s.title,
    active: s.active,
    employee: { name: s.employee.fullName, code: s.employee.code, exited: s.employee.status === "EXITED", designation: s.employee.designation?.name ?? null },
    image: s.signatureAsset,
    updatedAt: s.updatedAt,
  }));
}
export type SignatoryRow = Awaited<ReturnType<typeof listSignatories>>[number];

/** People who can be made signatories: current staff without one. */
export async function signatoryCandidates() {
  const rows = await db.employee.findMany({
    where: { status: { not: "EXITED" }, signatory: null },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, code: true, designation: { select: { name: true } } },
  });
  return rows.map((e) => ({ id: e.id, name: e.fullName, code: e.code, title: e.designation?.name ?? "" }));
}

export async function listTemplates() {
  const rows = await db.docTemplate.findMany({
    orderBy: [{ kind: "asc" }, { archived: "asc" }, { isDefault: "desc" }, { name: "asc" }],
    select: { id: true, kind: true, name: true, isDefault: true, archived: true, updatedAt: true, createdAt: true, _count: { select: { documents: true } } },
  });
  return rows.map(({ _count, ...t }) => ({ ...t, used: _count.documents }));
}
export type TemplateRow = Awaited<ReturnType<typeof listTemplates>>[number];

/** Every channel, for people who manage channels (their audience size, activity and rules). */
export async function channelDirectory(actor: Actor) {
  actor.require("messages.channels.manage");
  const [channels, activeUsers] = await Promise.all([
    db.channel.findMany({
      orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { kind: "asc" }, { name: "asc" }],
      include: {
        project: { select: { code: true, name: true, _count: { select: { members: { where: { removedAt: null } } } } } },
        _count: { select: { members: true, messages: { where: { deletedAt: null } } } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      },
    }),
    db.user.count({ where: { disabledAt: null } }),
  ]);
  return channels.map((c) => ({
    id: c.id,
    kind: c.kind,
    name: c.name,
    description: c.description,
    project: c.project ? { code: c.project.code, name: c.project.name } : null,
    people: c.kind === "GENERAL" ? activeUsers : c.kind === "PROJECT" ? (c.project?._count.members ?? 0) : c._count.members,
    formal: c.formal,
    adminsOnly: c.postPolicy === "ADMINS",
    archived: Boolean(c.archivedAt),
    messages: c._count.messages,
    lastAt: c.messages[0]?.createdAt ?? null,
  }));
}
export type ChannelRow = Awaited<ReturnType<typeof channelDirectory>>[number];
