"use client";
import { useId, useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { FormSheet } from "./form";
import { cn } from "./cn";
import { Segmented } from "./segmented";
import { SignaturePad, type SignaturePadHandle } from "./signature-pad";

export type ImageMode = "signature" | "logo" | "image";

const MAX_SIDE: Record<ImageMode, number> = { signature: 1200, logo: 1600, image: 2000 };
const MAX_BYTES = 3.4 * 1024 * 1024;
const checker = "bg-[length:16px_16px] bg-[linear-gradient(45deg,var(--press)_25%,transparent_25%),linear-gradient(-45deg,var(--press)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,var(--press)_75%),linear-gradient(-45deg,transparent_75%,var(--press)_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0]";

type Source = { bitmap: ImageBitmap; name: string };

/**
 * Prepares an image in the browser before upload: scales it down, optionally makes a white or paper background
 * transparent (signatures photographed or scanned on paper) and trims empty edges. Always sends PNG, or JPEG for
 * large photos without transparency, which are the formats the PDF renderer embeds.
 */
function processImage(src: ImageBitmap, mode: ImageMode, opts: { removeBg: boolean; threshold: number; trim: boolean }): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE[mode] / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  if (!opts.removeBg && !opts.trim) return c;
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const t = opts.threshold;
  const soft = 40;
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (opts.removeBg) {
        // Light pixels become transparent, with a soft edge so strokes stay smooth.
        if (l >= t) px[i + 3] = 0;
        else if (l > t - soft) px[i + 3] = Math.round(px[i + 3] * ((t - l) / soft));
      }
      const visible = opts.removeBg ? px[i + 3] > 24 : px[i + 3] > 24 && l < 245;
      if (visible) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  ctx.putImageData(data, 0, 0);
  if (!opts.trim || maxX < 0) return c;
  const pad = Math.round(Math.max(w, h) * 0.01) + 2;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const cw = Math.min(w, maxX + pad + 1) - x0;
  const ch = Math.min(h, maxY + pad + 1) - y0;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  out.getContext("2d")!.drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  return out;
}

function toBlob(c: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((res) => c.toBlob(res, type, quality));
}

async function encode(c: HTMLCanvasElement, transparent: boolean): Promise<{ blob: Blob; ext: string } | null> {
  const png = await toBlob(c, "image/png");
  if (png && png.size <= MAX_BYTES) return { blob: png, ext: "png" };
  if (transparent) return null;
  const jpg = await toBlob(c, "image/jpeg", 0.88);
  return jpg && jpg.size <= MAX_BYTES ? { blob: jpg, ext: "jpg" } : null;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-body">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

/**
 * Upload sheet for logos, document images and signatures. Extra form fields (name, kind…) go in `children`; the
 * processed file is sent as "file". Signatures can also be drawn with a mouse, finger or pen (the default).
 */
export function ImageUploadSheet<T>({
  mode,
  title,
  description,
  trigger,
  open,
  onOpenChange,
  submitLabel = "Upload",
  action,
  onSuccess,
  children,
}: {
  mode: ImageMode;
  title: string;
  description?: React.ReactNode;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  submitLabel?: string;
  action: (fd: FormData) => Promise<ActionResult<T>>;
  onSuccess?: (data: T) => void;
  children?: React.ReactNode;
}) {
  const inputId = useId();
  const [src, setSrc] = useState<Source | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeBg, setRemoveBg] = useState(mode === "signature");
  const [threshold, setThreshold] = useState(200);
  const [trim, setTrim] = useState(mode !== "image");
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [own, setOwn] = useState(false);
  const isOpen = open ?? own;
  const [source, setSource] = useState<"draw" | "upload">(mode === "signature" ? "draw" : "upload");
  const pad = useRef<SignaturePadHandle>(null);
  const drawing = mode === "signature" && source === "draw";

  function render(s: Source | null, o = { removeBg, threshold, trim }) {
    if (!s) {
      canvas.current = null;
      setPreview(null);
      return;
    }
    const c = processImage(s.bitmap, mode, o);
    canvas.current = c;
    setPreview({ url: c.toDataURL("image/png"), w: c.width, h: c.height });
  }

  async function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choose an image file (PNG, JPEG or WebP).");
    if (file.size > 25 * 1024 * 1024) return setError("This file is over 25 MB. Choose a smaller image.");
    try {
      const bitmap = await createImageBitmap(file);
      const s = { bitmap, name: file.name.replace(/\.[^.]+$/, "") };
      setSrc(s);
      render(s);
    } catch {
      setError("This image can't be opened. Export it as PNG or JPEG and try again.");
    }
  }

  function setOpt(patch: Partial<{ removeBg: boolean; threshold: number; trim: boolean }>) {
    const o = { removeBg, threshold, trim, ...patch };
    if (patch.removeBg !== undefined) setRemoveBg(patch.removeBg);
    if (patch.threshold !== undefined) setThreshold(patch.threshold);
    if (patch.trim !== undefined) setTrim(patch.trim);
    render(src, o);
  }

  function reset(o: boolean) {
    if (!o) {
      setSrc(null);
      setPreview(null);
      setError(null);
      canvas.current = null;
      setSource(mode === "signature" ? "draw" : "upload");
    }
    (onOpenChange ?? setOwn)(o);
  }

  return (
    <FormSheet
      title={title}
      description={description}
      trigger={trigger}
      open={isOpen}
      onOpenChange={reset}
      submitLabel={submitLabel}
      onSuccess={onSuccess}
      action={async (fd) => {
        let c = canvas.current;
        let name = src?.name;
        if (drawing) {
          const drawn = pad.current?.canvas();
          if (!drawn) return { ok: false, error: "Sign in the box first." };
          // Trimmed to the ink, so the signature sits on the document's line at the size chosen there.
          c = processImage(await createImageBitmap(drawn), mode, { removeBg: false, threshold, trim: true });
          name = "Signature";
        }
        if (!c) return { ok: false, error: "Choose an image first." };
        const enc = await encode(c, removeBg || mode === "signature");
        if (!enc) return { ok: false, error: "The image is still over 3.5 MB after resizing. Use a smaller or simpler image." };
        fd.set("file", new File([enc.blob], `${name || "image"}.${enc.ext}`, { type: enc.blob.type }));
        if (!fd.get("name") && name) fd.set("name", name);
        return action(fd);
      }}
    >
      {mode === "signature" && (
        <Segmented
          aria-label="How to add the signature"
          value={source}
          onChange={(v) => {
            setSource(v);
            setError(null);
          }}
          options={[
            { value: "draw", label: "Draw" },
            { value: "upload", label: "Upload a photo" },
          ]}
        />
      )}
      {drawing && <SignaturePad ref={pad} onChange={() => setError(null)} />}
      {!drawing && (
      <>
      <label
        htmlFor={inputId}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-group border border-dashed border-line p-4 text-center hover:border-accent",
          preview && checker,
        )}
      >
        {preview ? (
          <img src={preview.url} alt="Preview" className="max-h-48 max-w-full object-contain" />
        ) : (
          <>
            <ImageUp className="size-7 text-fg-3" aria-hidden />
            <span className="text-body font-semibold">Choose an image</span>
            <span className="text-subhead text-fg-2">or drop it here · PNG, JPEG or WebP</span>
          </>
        )}
      </label>
      <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
      {preview && (
        <p className="-mt-2 text-footnote text-fg-3">
          {preview.w} × {preview.h} px · the checkerboard shows transparent areas ·{" "}
          <label htmlFor={inputId} className="cursor-pointer font-semibold text-accent">
            Choose another
          </label>
        </p>
      )}
      {error && (
        <p role="alert" className="text-subhead text-danger">
          {error}
        </p>
      )}
      {src && (
        <div className="space-y-3 rounded-group border border-separator p-3">
          <Toggle checked={removeBg} onChange={(v) => setOpt({ removeBg: v })} label="Remove white background" />
          {removeBg && (
            <label className="block">
              <span className="mb-1 flex justify-between text-footnote font-medium text-fg-2">
                <span>Background strength</span>
                <span className="text-fg-3">Raise it if paper shadows remain</span>
              </span>
              <input type="range" min={140} max={245} step={5} value={385 - threshold} onChange={(e) => setOpt({ threshold: 385 - Number(e.target.value) })} className="w-full accent-[var(--accent)]" aria-label="Background strength" />
            </label>
          )}
          <Toggle checked={trim} onChange={(v) => setOpt({ trim: v })} label="Trim empty edges" />
        </div>
      )}
      </>
      )}
      {children}
    </FormSheet>
  );
}
