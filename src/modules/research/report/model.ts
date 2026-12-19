import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { NotFoundError } from "@/platform/errors";
import { getObjectBytes } from "@/platform/storage";
import { appUrl } from "@/platform/lib/tokens";
import { inspectImage } from "@/modules/settings/image";
import type { PdfImage } from "@/modules/documents/render/pdf";
import { projectMilestones } from "@/modules/milestones/queries";
import { milestoneStatusLabel } from "@/modules/milestones/schema";
import { latestReplies } from "@/modules/work/tickets-queries";
import { ticketKindLabel, ticketStatusLabel } from "@/modules/work/ticket-schema";
import { canSeeResearch, isOpenResearch } from "../access";
import { contributionsFor, entryInclude, threads, type ResearchThread } from "../queries";
import { decisionLabel, ENTRY_KINDS, entryKindPlural, fileSize, groupOfMime, MAX_UPLOAD, type Decision, type EntryKind } from "../schema";
import type { Contribution } from "../contribution";

/** Pictures beyond this much data are listed by name instead of printed, so a huge project can't exhaust the server. */
const MAX_IMAGE_BYTES = 60 * 1024 * 1024;

export type ReportEntry = {
  byId: string;
  no: string;
  id: string;
  title: string;
  by: string;
  at: Date;
  body: string | null;
  formulas: string | null;
  url: string | null;
  images: { name: string; image: PdfImage }[];
  files: { name: string; size: string; url: string }[];
  discussion: ResearchThread[];
};
export type ResearchReport = {
  company: string;
  name: string;
  code: string;
  summary: string | null;
  /** The research is finished: the report carries its decision and isn't marked as a working copy. */
  final: boolean;
  outcome: { decision: Decision; label: string; conclusion: string; nextSteps: string | null; at: Date; by: string } | null;
  startOn: Date;
  targetOn: Date | null;
  generatedAt: Date;
  people: Contribution[];
  totalPoints: number;
  stats: { label: string; value: string }[];
  sections: { no: number; kind: EntryKind; title: string; entries: ReportEntry[] }[];
  milestones: { title: string; owner: string; due: string | null; status: string }[];
  tasks: { ref: string; title: string; kind: string; people: string; due: Date | null; status: string; remark: string | null }[];
};

/** Everything the report prints, oldest finding first within each kind. */
export async function buildReport(actor: Actor, projectId: string, opts: { discussion?: boolean } = {}): Promise<ResearchReport> {
  const p = canSeeResearch(actor, projectId) ? await db.project.findUnique({ where: { id: projectId }, include: { researchOutcome: true } }) : null;
  if (!p) throw new NotFoundError("Research");
  const [company, entries, shares, milestones, tickets] = await Promise.all([
    db.companySettings.findUnique({ where: { id: 1 }, select: { name: true } }),
    db.researchEntry.findMany({ where: { projectId, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: entryInclude }),
    contributionsFor([projectId]),
    projectMilestones(projectId),
    db.ticket.findMany({
      where: { projectId, status: { not: "REJECTED" } },
      orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { number: "asc" }],
      select: { id: true, number: true, title: true, kind: true, status: true, dueOn: true, assignees: { select: { employee: { select: { fullName: true } } } } },
    }),
  ]);
  if (!entries.length && p.kind !== "RESEARCH") throw new NotFoundError("Research");
  const remarks = await latestReplies(tickets.map((t) => t.id));
  const contribution = shares.get(projectId)!;
  const final = !isOpenResearch(p) && Boolean(p.researchOutcome);
  const o = final ? p.researchOutcome : null;
  const finisher = o ? await db.user.findUnique({ where: { id: o.finishedById }, select: { name: true } }) : null;

  let budget = MAX_IMAGE_BYTES;
  const loadImage = async (key: string, size: number): Promise<PdfImage | null> => {
    if (size > budget) return null;
    budget -= size;
    try {
      const bytes = Buffer.from(await getObjectBytes(key));
      const info = inspectImage(bytes, MAX_UPLOAD.image);
      return { data: bytes, format: info.mime === "image/png" ? "png" : "jpg", width: info.width, height: info.height };
    } catch (e) {
      console.warn("[research] picture left out of the report", key, e instanceof Error ? e.message : e);
      return null;
    }
  };
  const keys = new Map((await db.storedFile.findMany({ where: { researchEntry: { projectId, deletedAt: null } }, select: { id: true, key: true } })).map((f) => [f.id, f.key]));

  const sections: ResearchReport["sections"] = [];
  for (const kind of ENTRY_KINDS) {
    const of = entries.filter((e) => e.kind === kind);
    if (!of.length) continue;
    const no = sections.length + 1;
    const out: ReportEntry[] = [];
    for (const [i, e] of of.entries()) {
      const images: ReportEntry["images"] = [];
      const files: ReportEntry["files"] = [];
      // One after another: pictures are large and the renderer needs them all in memory anyway.
      for (const f of e.files) {
        const image = groupOfMime(f.mime) === "image" ? await loadImage(keys.get(f.id)!, f.size) : null;
        if (image) images.push({ name: f.name, image });
        else files.push({ name: f.name, size: fileSize(f.size), url: appUrl(`/api/research/files/${f.id}`) });
      }
      out.push({ no: `${no}.${i + 1}`, id: e.id, title: e.title, byId: e.authorId, by: e.author.name, at: e.createdAt, body: e.body, formulas: e.formulas, url: e.url, images, files, discussion: opts.discussion === false ? [] : threads(e.comments) });
    }
    sections.push({ no, kind, title: entryKindPlural[kind], entries: out });
  }

  const n = (value: number, one: string, many = `${one}s`) => ({ value: String(value), label: value === 1 ? one : many });
  const comments = entries.reduce((a, e) => a + e.comments.filter((c) => !c.deletedAt).length, 0);
  const done = tickets.filter((t) => t.status === "DONE").length;
  return {
    company: company?.name ?? "Qynesis",
    name: p.name,
    code: p.code,
    summary: p.summary,
    final,
    outcome: o ? { decision: o.decision, label: decisionLabel[o.decision], conclusion: o.conclusion, nextSteps: o.nextSteps, at: o.finishedAt, by: finisher?.name ?? "" } : null,
    startOn: p.startOn ?? p.createdAt,
    targetOn: p.internalDeliveryOn,
    generatedAt: new Date(),
    people: contribution.people.filter((x) => x.active || x.points > 0),
    totalPoints: contribution.total,
    stats: [n(entries.length, "finding"), n(entries.reduce((a, e) => a + e.files.length, 0), "file"), n(comments, "comment"), ...(tickets.length ? [{ value: `${done}/${tickets.length}`, label: "tasks done" }] : [])],
    sections,
    milestones: milestones.filter((m) => m.status !== "CANCELLED").map((m) => ({ title: m.title, owner: m.owner?.name ?? "", due: m.dueOn, status: milestoneStatusLabel[m.status] })),
    tasks: tickets.map((t) => {
      const r = remarks.get(t.id);
      return {
        ref: `${p.code}-${t.number}`,
        title: t.title,
        kind: ticketKindLabel[t.kind],
        people: t.assignees.map((a) => a.employee.fullName).join(", "),
        due: t.dueOn,
        status: ticketStatusLabel[t.status],
        remark: r ? `${r.by}: ${r.body}` : null,
      };
    }),
  };
}

export function reportFileName(r: ResearchReport, ext: "pdf" | "docx"): string {
  const safe = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `${safe(r.company)}_Research_${safe(r.name) || r.code}${r.final ? "" : "_working-copy"}.${ext}`;
}

/** Light-background steps of the contribution colours (src/app/globals.css --series-1…8); index 0 is "everyone else". */
export const REPORT_COLOURS = ["#8b98a5", "#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const DECISION_COLOURS: Record<Decision, { fg: string; bg: string }> = { GO: { fg: "#00694a", bg: "#d9f5ea" }, LATER: { fg: "#7a4b00", bg: "#fff1d1" }, STOP: { fg: "#a3121c", bg: "#fde3e5" } };
