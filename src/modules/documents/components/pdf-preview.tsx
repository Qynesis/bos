import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/platform/ui/cn";

type PdfJs = typeof import("pdfjs-dist");
type Loaded = { pdfjs: PdfJs; worker: InstanceType<PdfJs["PDFWorker"]> };
let loading: Promise<Loaded> | null = null;
/** pdf.js and one worker for the whole tab: starting a worker per render costs seconds on slow machines. */
function loadPdfJs(): Promise<Loaded> {
  loading ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return { pdfjs, worker: new pdfjs.PDFWorker() };
  });
  return loading;
}

/** Draws every page of a PDF into canvases sized for the container. Old pages stay until the new ones are ready. */
async function drawPdf(bytes: ArrayBuffer, host: HTMLElement, signal: AbortSignal) {
  const { pdfjs, worker } = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), worker });
  const pdf = await task.promise;
  try {
    const width = host.clientWidth || 600;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pages: HTMLCanvasElement[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      if (signal.aborted) return;
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "block h-auto w-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `Page ${i} of ${pdf.numPages}`);
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas);
    }
    if (signal.aborted) return;
    host.replaceChildren(...pages);
  } finally {
    void task.destroy();
  }
}

/**
 * Live paper preview. POSTs `body` to `url` (debounced) and renders the PDF that comes back, so what you see is
 * exactly the file that will be issued.
 */
export function PdfPreview({ url, body, className }: { url: string; body?: string; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: true, error: null });

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setState((s) => ({ ...s, busy: true }));
      try {
        const res = await fetch(url, body === undefined ? { signal: ctrl.signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal });
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(j?.error ?? `Preview failed (${res.status}).`);
        }
        const bytes = await res.arrayBuffer();
        if (host.current) await drawPdf(bytes, host.current, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ busy: false, error: null });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setState({ busy: false, error: e instanceof Error ? e.message : "Preview failed." });
      }
    }, body === undefined ? 0 : 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [url, body]);

  return (
    <div className={cn("relative", className)}>
      <div ref={host} className="mx-auto flex w-full max-w-[820px] flex-col gap-6" aria-live="polite" />
      {state.busy && (
        <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-raised/90 px-2.5 py-1 text-footnote text-fg-2 shadow-float backdrop-blur">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Updating preview
        </div>
      )}
      {state.error && (
        <div role="alert" className="absolute inset-x-3 top-3 flex items-start gap-2 rounded-[10px] bg-danger-soft px-3 py-2 text-subhead text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.error}
        </div>
      )}
    </div>
  );
}
