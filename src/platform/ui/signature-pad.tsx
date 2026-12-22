"use client";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Eraser, Undo2 } from "lucide-react";
import { cn } from "./cn";

/** A point of a stroke in CSS pixels, with the pen width there. */
type Pt = { x: number; y: number; t: number; w: number };

export type SignaturePadHandle = {
  isEmpty: () => boolean;
  /** The drawing: dark ink on a transparent background, at least twice the on-screen resolution. */
  canvas: () => HTMLCanvasElement | null;
};

const INK = "#111418";
const MIN_W = 1.1;
const MAX_W = 3.2;

const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Draws the segment ending at pts[i] (smoothed through midpoints); `tail` finishes the stroke at its last point. */
function segment(ctx: CanvasRenderingContext2D, pts: Pt[], i: number) {
  const p1 = pts[i - 1];
  const p2 = pts[i];
  const start = i === 1 ? p1 : mid(pts[i - 2], p1);
  const end = mid(p1, p2);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.quadraticCurveTo(p1.x, p1.y, end.x, end.y);
  ctx.lineWidth = (p1.w + p2.w) / 2;
  ctx.stroke();
}

function tail(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  const n = pts.length;
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, pts[0].w / 2 + 0.3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const a = mid(pts[n - 2], pts[n - 1]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
  ctx.lineWidth = pts[n - 1].w;
  ctx.stroke();
}

/**
 * Draw a signature with a mouse, finger or pen. Pen pressure sets the stroke width; with a mouse or finger, faster
 * strokes come out thinner, like ink. Undo removes the last stroke.
 */
export function SignaturePad({ ref, onChange, className }: { ref?: React.Ref<SignaturePadHandle>; onChange?: (hasInk: boolean) => void; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Pt[][]>([]);
  const current = useRef<{ pts: Pt[]; rect: DOMRect; id: number } | null>(null);
  const [count, setCount] = useState(0);

  function ctx2d() {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return null;
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return ctx;
  }

  function redraw() {
    const c = canvasRef.current;
    const ctx = ctx2d();
    if (!c || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    for (const pts of strokes.current) {
      for (let i = 1; i < pts.length; i++) segment(ctx, pts, i);
      tail(ctx, pts);
    }
  }

  function changed() {
    setCount(strokes.current.length);
    onChange?.(strokes.current.length > 0);
  }

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    // Sized to the box at no less than 2× so the saved signature stays sharp in print.
    const fit = () => {
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.max(2, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      c.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
    // redraw reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({ isEmpty: () => strokes.current.length === 0, canvas: () => (strokes.current.length ? canvasRef.current : null) }), []);

  function point(e: PointerEvent, rect: DOMRect, prev?: Pt): Pt {
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let w: number;
    if (e.pointerType === "pen" && e.pressure > 0) w = MIN_W + (MAX_W - MIN_W) * Math.min(1, e.pressure * 1.25);
    else if (!prev) w = (MIN_W + MAX_W) / 2;
    else {
      const v = Math.hypot(x - prev.x, y - prev.y) / Math.max(1, e.timeStamp - prev.t);
      w = prev.w * 0.65 + Math.max(MIN_W, MAX_W - v * 1.2) * 0.35;
    }
    return { x, y, t: e.timeStamp, w };
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const c = e.currentTarget;
    c.setPointerCapture(e.pointerId);
    const rect = c.getBoundingClientRect();
    current.current = { pts: [point(e.nativeEvent, rect)], rect, id: e.pointerId };
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = current.current;
    if (!s || s.id !== e.pointerId) return;
    const ctx = ctx2d();
    if (!ctx) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const p = point(ev, s.rect, s.pts[s.pts.length - 1]);
      const last = s.pts[s.pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) < 0.8) continue;
      s.pts.push(p);
      segment(ctx, s.pts, s.pts.length - 1);
    }
  }

  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = current.current;
    if (!s || s.id !== e.pointerId) return;
    current.current = null;
    const ctx = ctx2d();
    if (ctx) tail(ctx, s.pts);
    strokes.current = [...strokes.current, s.pts];
    changed();
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative h-44 overflow-hidden rounded-group border border-line bg-white">
        {/* The signing line: the saved image is trimmed to the ink, so the line itself is never part of it. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-dashed border-[#b8c0c8]" />
        <span aria-hidden className="pointer-events-none absolute bottom-[2.65rem] left-6 text-[15px] text-[#8b98a5]">
          ×
        </span>
        {count === 0 && (
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-subhead text-[#8b98a5]">
            Sign here with your mouse, finger or pen
          </span>
        )}
        <canvas
          ref={canvasRef}
          aria-label="Signature drawing area"
          className="absolute inset-0 size-full cursor-crosshair touch-none select-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={count === 0}
          onClick={() => {
            strokes.current = strokes.current.slice(0, -1);
            redraw();
            changed();
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-subhead font-semibold text-accent hover:bg-accent-soft disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Undo2 className="size-4" /> Undo
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => {
            strokes.current = [];
            redraw();
            changed();
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-subhead font-semibold text-accent hover:bg-accent-soft disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Eraser className="size-4" /> Clear
        </button>
      </div>
    </div>
  );
}
