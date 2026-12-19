import { Download, ExternalLink, FileText } from "lucide-react";
import { relativeTime } from "@/platform/lib/dates";
import { Avatar } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { cn } from "@/platform/ui/cn";
import type { ActionResult } from "@/platform/action";
import type { FormAction } from "@/platform/ui/form";
import type { ResearchEntryView } from "../queries";
import { entryKindLabel, entrySizeLabel, extensionOf, fileSize, groupOfMime, hostOf, youtubeId } from "../schema";
import { Discussion } from "./discussion";
import { EntryMenu } from "./entry-form";
import { KindIcon } from "./kind-icon";
import { Formulas, RichText } from "./rich-text";
import { YouTubePlayer } from "./youtube";

const fileUrl = (id: string, download = false) => `/api/research/files/${id}${download ? "?download=1" : ""}`;

/** One post: who, what, the content in the way it is best seen, and the discussion under it. */
export function EntryCard({
  e,
  me,
  canWrite,
  canModerate,
  actions,
}: {
  e: ResearchEntryView;
  me: string;
  canWrite: boolean;
  canModerate: boolean;
  actions: {
    update: FormAction<void>;
    remove: FormAction<void>;
    size: (points: number) => Promise<ActionResult<void>>;
    comment: FormAction<void>;
    removeComment: (id: string, form: FormData) => ReturnType<FormAction<void>>;
  };
}) {
  const pictures = e.files.filter((f) => groupOfMime(f.mime) === "image");
  const videos = e.files.filter((f) => groupOfMime(f.mime) === "video");
  const documents = e.files.filter((f) => groupOfMime(f.mime) === "document");
  const yt = youtubeId(e.url);
  return (
    <article id={`post-${e.id}`} className="overflow-hidden rounded-group border border-separator bg-surface">
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <Avatar name={e.author.name} size={36} />
          <div className="min-w-0 flex-1">
            <p className="text-subhead">
              <span className="font-semibold text-fg">{e.author.name}</span>
              <span className="text-fg-3">
                {" "}
                · <time dateTime={e.createdAt.toISOString()}>{relativeTime(e.createdAt)}</time>
                {e.editedAt && " · edited"}
              </span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone="accent">
                <KindIcon kind={e.kind} className="size-3.5" /> {entryKindLabel[e.kind]}
              </Badge>
              <Badge>{entrySizeLabel(e.points)} work</Badge>
            </div>
          </div>
          <EntryMenu
            projectId={e.projectId}
            values={{ kind: e.kind, title: e.title, body: e.body, formulas: e.formulas, url: e.url, points: e.points, files: e.files }}
            can={e.can}
            updateAction={actions.update}
            removeAction={actions.remove}
            sizeAction={actions.size}
          />
        </div>
        <h3 className="break-words text-headline font-semibold text-fg">{e.title}</h3>
        {yt && <YouTubePlayer id={yt} title={e.title} />}
        {e.url && (
          <a href={e.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-control border border-separator px-3 py-2.5 hover:bg-hover">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-accent">
              <KindIcon kind={e.kind} className="size-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-medium text-fg">{hostOf(e.url)}</span>
              <span className="block truncate text-footnote text-fg-2">{e.url}</span>
            </span>
            <ExternalLink className="size-4 shrink-0 text-fg-3" aria-hidden />
          </a>
        )}
        {e.formulas && <Formulas text={e.formulas} />}
        {e.body && <RichText text={e.body} />}
        {pictures.length > 0 && (
          <div className={cn("grid gap-2", pictures.length > 1 && "grid-cols-2", pictures.length > 4 && "sm:grid-cols-3")}>
            {pictures.map((f) => (
              <a key={f.id} href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-control border border-separator bg-grouped" title={f.name}>
                <img src={fileUrl(f.id)} alt={f.name} loading="lazy" className={cn("w-full", pictures.length > 1 ? "aspect-[4/3] object-cover" : "max-h-[480px] object-contain")} />
              </a>
            ))}
          </div>
        )}
        {videos.map((f) => (
          <figure key={f.id}>
            <video controls preload="metadata" playsInline className="max-h-[480px] w-full rounded-control bg-black" src={fileUrl(f.id)} aria-label={f.name} />
            <figcaption className="mt-1 flex items-center justify-between gap-3 text-footnote text-fg-2">
              <span className="truncate">
                {f.name} · <span className="num">{fileSize(f.size)}</span>
              </span>
              <a href={fileUrl(f.id, true)} className="shrink-0 font-medium text-accent">
                Download
              </a>
            </figcaption>
          </figure>
        ))}
        {documents.length > 0 && (
          <ul className="space-y-1.5">
            {documents.map((f) => {
              // Word, Excel and zip can't be shown by a browser, so opening them is downloading them.
              const opens = f.mime === "application/pdf" || f.mime === "text/plain";
              return (
                <li key={f.id} className="flex items-center gap-1 rounded-control border border-separator pr-1.5 hover:bg-hover">
                  <a href={fileUrl(f.id, !opens)} {...(opens ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-press text-fg-2">
                      <FileText className="size-4.5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-body font-medium text-fg">{f.name}</span>
                      <span className="block text-footnote text-fg-2">
                        {extensionOf(f.name).toUpperCase()} · <span className="num">{fileSize(f.size)}</span>
                      </span>
                    </span>
                  </a>
                  <a href={fileUrl(f.id, true)} className="flex size-9 shrink-0 items-center justify-center rounded-full text-fg-2 hover:bg-press hover:text-accent" aria-label={`Download ${f.name}`}>
                    <Download className="size-4" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Discussion threads={e.threads} authorId={e.authorId} me={me} canWrite={canWrite} canModerate={canModerate} addAction={actions.comment} removeAction={actions.removeComment} />
    </article>
  );
}
