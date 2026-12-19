import { z } from "zod";
import { optDate, optStr, optUrl, reqStr } from "@/platform/lib/zod";

/** What a member can add to a research project. */
export const ENTRY_KINDS = ["DOCUMENT", "PICTURE", "VIDEO", "YOUTUBE", "REEL", "DRIVE", "LINK", "REMARK", "MATH"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const isEntryKind = (v: unknown): v is EntryKind => (ENTRY_KINDS as readonly unknown[]).includes(v);

export const entryKindLabel: Record<EntryKind, string> = {
  DOCUMENT: "Document",
  PICTURE: "Pictures",
  VIDEO: "Video",
  YOUTUBE: "YouTube",
  REEL: "Reel",
  DRIVE: "Drive folder",
  LINK: "Link",
  REMARK: "Remark",
  MATH: "Maths",
};
/** Section headings in the report and the filter bar. */
export const entryKindPlural: Record<EntryKind, string> = {
  DOCUMENT: "Documents",
  PICTURE: "Pictures",
  VIDEO: "Videos",
  YOUTUBE: "YouTube videos",
  REEL: "Reels",
  DRIVE: "Drive folders",
  LINK: "Links",
  REMARK: "Remarks",
  MATH: "Mathematical analysis",
};

/** The kinds that are, first of all, an address. */
export const LINK_KINDS: readonly EntryKind[] = ["YOUTUBE", "REEL", "DRIVE", "LINK"];

/** How much work a post was. The points are what contribution percentages are counted from. */
export const ENTRY_SIZES = [
  { points: 2, label: "Small", hint: "A link, a quick remark, a few pictures" },
  { points: 5, label: "Medium", hint: "A few hours: a written comparison, a worked calculation" },
  { points: 10, label: "Large", hint: "A day or more: a full document or a finished analysis" },
] as const;
export const entrySizeLabel = (points: number) => ENTRY_SIZES.find((s) => s.points === points)?.label ?? "Small";
export const defaultPoints: Record<EntryKind, number> = { DOCUMENT: 5, PICTURE: 2, VIDEO: 5, YOUTUBE: 2, REEL: 2, DRIVE: 2, LINK: 2, REMARK: 2, MATH: 5 };

export const DECISIONS = ["GO", "LATER", "STOP"] as const;
export type Decision = (typeof DECISIONS)[number];
export const decisionLabel: Record<Decision, string> = { GO: "Go ahead", LATER: "Keep for later", STOP: "Don't build it" };
export const decisionHint: Record<Decision, string> = {
  GO: "The research is done and you can start building.",
  LATER: "The findings are worth keeping, but not now.",
  STOP: "The research says it isn't worth it.",
};
export const decisionTone: Record<Decision, "success" | "warning" | "danger"> = { GO: "success", LATER: "warning", STOP: "danger" };

// ───────── files ─────────

export type FileGroup = "image" | "video" | "document";

/**
 * What can be uploaded, by file extension. The type a file is served with comes from this list and never from the
 * browser, and nothing here can run code in a page (no HTML or SVG).
 */
const FILE_TYPES: Record<string, { mime: string; group: FileGroup }> = {
  png: { mime: "image/png", group: "image" },
  jpg: { mime: "image/jpeg", group: "image" },
  jpeg: { mime: "image/jpeg", group: "image" },
  mp4: { mime: "video/mp4", group: "video" },
  m4v: { mime: "video/mp4", group: "video" },
  mov: { mime: "video/quicktime", group: "video" },
  webm: { mime: "video/webm", group: "video" },
  pdf: { mime: "application/pdf", group: "document" },
  doc: { mime: "application/msword", group: "document" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", group: "document" },
  xls: { mime: "application/vnd.ms-excel", group: "document" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", group: "document" },
  ppt: { mime: "application/vnd.ms-powerpoint", group: "document" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", group: "document" },
  csv: { mime: "text/csv", group: "document" },
  txt: { mime: "text/plain", group: "document" },
  md: { mime: "text/plain", group: "document" },
  zip: { mime: "application/zip", group: "document" },
};
const MB = 1024 * 1024;
export const MAX_UPLOAD: Record<FileGroup, number> = { image: 10 * MB, document: 25 * MB, video: 200 * MB };
export const MAX_FILES = 12;

export const extensionOf = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");
export const fileType = (name: string) => (Object.hasOwn(FILE_TYPES, extensionOf(name)) ? FILE_TYPES[extensionOf(name)] : null);
export const groupOfMime = (mime: string): FileGroup => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "document");
export const acceptFor = (group?: FileGroup) =>
  Object.entries(FILE_TYPES)
    .filter(([, t]) => !group || t.group === group)
    .map(([ext]) => `.${ext}`)
    .join(",");

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;
}

// ───────── links ─────────

/** The video id of a YouTube address (watch, short link, Shorts, live or embed), or null. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url || !URL.canParse(url)) return null;
  const u = new URL(url);
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") id = u.searchParams.get("v") ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1] ?? null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function hostOf(url: string): string {
  return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url;
}

// ───────── input ─────────

const ids = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => [...new Set(([] as string[]).concat(v ?? []).filter(Boolean))])
  .refine((v) => v.every((x) => /^[0-9a-f-]{36}$/i.test(x)), "Upload the file again.")
  .refine((v) => v.length <= MAX_FILES, `At most ${MAX_FILES} files in one post.`);

export const entryInput = z
  .object({
    kind: z.enum(ENTRY_KINDS),
    title: reqStr("Title", 200),
    body: optStr(20000),
    formulas: optStr(8000),
    url: optUrl,
    points: z.coerce
      .number()
      .refine((v) => ENTRY_SIZES.some((s) => s.points === v), "Choose small, medium or large.")
      .default(2),
    fileIds: ids,
  })
  .superRefine((v, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (LINK_KINDS.includes(v.kind) && !v.url) need("url", "Paste the link.");
    if (v.kind === "YOUTUBE" && v.url && !youtubeId(v.url)) need("url", "This isn't a link to a YouTube video. Use “Link” for a channel or another site.");
    if ((v.kind === "DOCUMENT" || v.kind === "PICTURE" || v.kind === "VIDEO") && !v.fileIds.length) need("fileIds", "Add at least one file.");
    if (v.kind === "REMARK" && !v.body) need("body", "Write the remark.");
    if (v.kind === "MATH" && !v.formulas && !v.body && !v.fileIds.length) need("formulas", "Write the calculation, or add a photo or sheet of it.");
  })
  // Only a calculation has formulas, and a file post isn't also a link.
  .transform((v) => ({ ...v, formulas: v.kind === "MATH" ? v.formulas : undefined, url: LINK_KINDS.includes(v.kind) ? v.url : undefined }));

export const commentInput = z.object({
  body: reqStr("Comment", 4000),
  parentId: z
    .string()
    .optional()
    .transform((v) => v || undefined),
});

export const outcomeInput = z.object({
  decision: z.enum(DECISIONS, "Choose what you decided."),
  conclusion: reqStr("Conclusion", 12000),
  nextSteps: optStr(12000),
});

export const newResearchInput = z.object({
  name: reqStr("Name", 160),
  summary: optStr(8000),
  code: optStr(12),
  startOn: optDate,
  internalDeliveryOn: optDate,
  driveUrl: optUrl,
  leadEmployeeId: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  memberIds: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => [...new Set(([] as string[]).concat(v ?? []).filter(Boolean))]),
});
