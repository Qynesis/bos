"use client";
import { useEffect, useRef, useState } from "react";
import { FileText, Film, ImageIcon, Upload, X } from "lucide-react";
import { useFormErrors } from "@/platform/ui/form";
import { cn } from "@/platform/ui/cn";
import { acceptFor, extensionOf, fileSize, fileType, groupOfMime, MAX_FILES, MAX_UPLOAD, type FileGroup } from "../schema";

export type StoredFileRef = { id: string; name: string; mime: string; size: number };
type Item = { key: string; name: string; size: number; group: FileGroup; progress: number; done?: StoredFileRef; error?: string };

const PICTURE_SIDE = 2400;

/**
 * Makes a picture ready for the page and the report: at most 2400 pixels wide or high, the right way up, and PNG or
 * JPEG (the two formats the PDF and Word files can hold). Drawing it again also drops the location phones store in photos.
 */
async function preparePicture(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This picture can't be opened here. Save it as JPG or PNG first.");
  }
  const scale = Math.min(1, PICTURE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  const blob = (type: string, quality?: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  const base = file.name.replace(/\.[^.]+$/, "") || "picture";
  if (file.type === "image/png") {
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = await blob("image/png");
    // Screenshots and diagrams stay sharp as PNG; a photo saved as PNG is far too large for it.
    if (png && png.size <= 3 * 1024 * 1024) return new File([png], `${base}.png`, { type: "image/png" });
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const jpg = await blob("image/jpeg", 0.88);
  if (!jpg) throw new Error("This picture can't be opened here. Save it as JPG or PNG first.");
  return new File([jpg], `${base}.jpg`, { type: "image/jpeg" });
}

const PICTURE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "heic", "heif", "avif", "bmp"];
const groupFor = (f: File): FileGroup | null => (PICTURE_EXTENSIONS.includes(extensionOf(f.name)) ? "image" : (fileType(f.name)?.group ?? null));

const icons = { image: ImageIcon, video: Film, document: FileText };

/** Uploads files as soon as they are chosen, with progress, and submits their ids as `fileIds`. */
export function FilesField({
  projectId,
  only,
  initial = [],
  required,
  onBusy,
  onFirstName,
}: {
  projectId: string;
  /** Only pictures or only videos. */
  only?: "image" | "video";
  initial?: StoredFileRef[];
  required?: boolean;
  onBusy: (busy: boolean) => void;
  onFirstName?: (name: string) => void;
}) {
  const [items, setItems] = useState<Item[]>(() => initial.map((f) => ({ key: f.id, name: f.name, size: f.size, group: groupOfMime(f.mime), progress: 1, done: f })));
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const running = useRef(new Map<string, XMLHttpRequest | null>());
  const input = useRef<HTMLInputElement>(null);
  const error = useFormErrors().fileIds;

  // Closing the form stops whatever is still uploading.
  useEffect(() => {
    const open = running.current;
    return () => {
      for (const x of open.values()) x?.abort();
      open.clear();
    };
  }, []);

  const patch = (key: string, change: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const finish = (key: string) => {
    running.current.delete(key);
    onBusy(running.current.size > 0);
  };

  async function upload(key: string, group: FileGroup, original: File) {
    try {
      const file = group === "image" ? await preparePicture(original) : original;
      if (!running.current.has(key)) return; // removed while it was being prepared
      if (file.size > MAX_UPLOAD[group]) throw new Error(`Larger than ${MAX_UPLOAD[group] / 1024 / 1024} MB. Put it in a Drive folder and share the link instead.`);
      patch(key, { size: file.size, name: file.name });
      const stored = await new Promise<StoredFileRef>((resolve, reject) => {
        const x = new XMLHttpRequest();
        running.current.set(key, x);
        x.open("POST", `/api/research/${projectId}/upload?name=${encodeURIComponent(file.name)}`);
        x.setRequestHeader("x-bos-upload", "1");
        x.setRequestHeader("Content-Type", "application/octet-stream");
        x.responseType = "json";
        x.upload.onprogress = (e) => e.lengthComputable && patch(key, { progress: e.loaded / e.total });
        x.onload = () => {
          if (x.status === 200 && x.response) resolve(x.response as StoredFileRef);
          // The web server in front of the app has its own size limit.
          else if (x.status === 413) reject(new Error("The server refused a file this large. Put it in a Drive folder and share the link, or ask the BOS admin to raise the limit."));
          else reject(new Error((x.response as { error?: string } | null)?.error ?? "The upload didn't finish. Try again."));
        };
        x.onerror = () => reject(new Error("The connection dropped. Try again."));
        x.onabort = () => reject(new Error("Stopped"));
        x.send(file);
      });
      patch(key, { done: stored, name: stored.name, size: stored.size, progress: 1 });
    } catch (e) {
      patch(key, { error: e instanceof Error ? e.message : "The upload didn't finish. Try again." });
    } finally {
      finish(key);
    }
  }

  function add(list: FileList | File[]) {
    const files = [...list];
    const room = MAX_FILES - items.length;
    setNotice(files.length > room ? `At most ${MAX_FILES} files in one post. The rest were left out.` : null);
    const next: Item[] = [];
    for (const f of files.slice(0, Math.max(0, room))) {
      const group = groupFor(f);
      const key = crypto.randomUUID();
      if (!group || (only && group !== only)) {
        next.push({ key, name: f.name, size: f.size, group: group ?? "document", progress: 0, error: only === "image" ? "Not a picture" : only === "video" ? "Not a video (MP4, MOV or WebM)" : "This type of file can't be added" });
        continue;
      }
      next.push({ key, name: f.name, size: f.size, group, progress: 0 });
      running.current.set(key, null);
      void upload(key, group, f);
    }
    onBusy(running.current.size > 0);
    const first = next.find((i) => !i.error);
    if (first && !items.length) onFirstName?.(first.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    setItems((cur) => [...cur, ...next]);
  }

  function remove(key: string) {
    const x = running.current.get(key);
    finish(key);
    x?.abort();
    setItems((cur) => cur.filter((i) => i.key !== key));
  }

  const what = only === "image" ? "pictures" : only === "video" ? "a video" : "files";
  const limits = only === "image" ? "JPG, PNG, WebP or photos from a phone" : only === "video" ? "MP4, MOV or WebM, up to 200 MB" : "PDF, Word, Excel, PowerPoint, pictures, video, zip. Up to 25 MB, video 200 MB";
  return (
    <div>
      <p className="mb-1.5 text-subhead font-medium text-fg-2">
        {only === "image" ? "Pictures" : only === "video" ? "Video" : "Files"}
        {!required && <span className="font-normal text-fg-3"> (optional)</span>}
      </p>
      {items.map((i) => i.done && <input key={i.key} type="hidden" name="fileIds" value={i.done.id} />)}
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        className={cn("flex w-full flex-col items-center gap-1 rounded-group border-[1.5px] border-dashed px-4 py-5 text-center transition-colors", over ? "border-accent bg-accent-soft" : "border-line hover:bg-hover")}
      >
        <Upload className="size-5 text-accent" aria-hidden />
        <span className="text-body text-fg">
          <span className="text-accent">Choose {what}</span> or drop them here
        </span>
        <span className="text-footnote text-fg-2">{limits}</span>
      </button>
      <input
        ref={input}
        type="file"
        multiple={only !== "video"}
        accept={only === "image" ? "image/*" : acceptFor(only)}
        className="sr-only"
        tabIndex={-1}
        aria-label={`Choose ${what}`}
        onChange={(e) => {
          if (e.target.files?.length) add(e.target.files);
          e.target.value = "";
        }}
      />
      {items.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-label="Files in this post">
          {items.map((i) => {
            const Icon = icons[i.group];
            return (
              <li key={i.key} className="flex items-center gap-3 rounded-control border border-separator px-3 py-2">
                {i.done && i.group === "image" ? (
                  <img src={`/api/research/files/${i.done.id}`} alt="" className="size-9 shrink-0 rounded-[6px] object-cover" />
                ) : (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[6px] bg-press text-fg-2">
                    <Icon className="size-4" aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-fg">{i.name}</span>
                  {i.error ? (
                    <span className="block text-footnote text-danger">{i.error}</span>
                  ) : i.done ? (
                    <span className="num block text-footnote text-fg-2">{fileSize(i.size)}</span>
                  ) : (
                    <span className="mt-1 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-press" role="progressbar" aria-valuenow={Math.round(i.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${i.name}`}>
                        <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${i.progress * 100}%` }} />
                      </span>
                      <span className="num text-footnote text-fg-2">{i.progress >= 1 ? "Saving…" : `${Math.round(i.progress * 100)}%`}</span>
                    </span>
                  )}
                </span>
                <button type="button" onClick={() => remove(i.key)} className="rounded-full p-1.5 text-fg-2 hover:bg-press" aria-label={`Remove ${i.name}`}>
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {(error || notice) && (
        <p role="alert" className="mt-1.5 text-subhead text-danger">
          {error ?? notice}
        </p>
      )}
    </div>
  );
}
