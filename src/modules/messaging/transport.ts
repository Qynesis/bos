"use client";
import type { MessageDTO } from "./queries";

/**
 * How the conversation learns about new, edited and deleted messages. Today: polling the messages API while the tab
 * is visible. A Socket.IO transport can replace it later without touching the UI (same interface).
 */
export type ChannelUpdate = { messages: MessageDTO[]; cursor: string; access: { read: boolean; post: boolean; admin: boolean; reason?: string } };

export interface Transport {
  subscribe(channelId: string, since: string, onUpdate: (u: ChannelUpdate) => void, onError?: (status: number) => void): () => void;
  /** Ask for an update right away (after sending). */
  poke(channelId: string): void;
}

const VISIBLE_MS = 4_000;
const HIDDEN_MS = 30_000;

export function pollingTransport(): Transport {
  const pokes = new Map<string, () => void>();
  return {
    subscribe(channelId, since, onUpdate, onError) {
      let cursor = since;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stopped = false;
      let inflight = false;
      let failures = 0;

      const schedule = () => {
        if (stopped) return;
        clearTimeout(timer);
        const base = document.visibilityState === "visible" ? VISIBLE_MS : HIDDEN_MS;
        timer = setTimeout(tick, Math.min(base * 2 ** failures, 60_000));
      };
      const tick = async () => {
        if (stopped || inflight) return;
        inflight = true;
        try {
          const r = await fetch(`/api/messages/${channelId}?after=${encodeURIComponent(cursor)}`, { cache: "no-store" });
          if (!r.ok) {
            failures = Math.min(failures + 1, 4);
            onError?.(r.status);
            if (r.status === 401 || r.status === 404 || r.status === 423) stopped = true;
            return;
          }
          failures = 0;
          const u = (await r.json()) as ChannelUpdate;
          cursor = u.cursor;
          onUpdate(u);
        } catch {
          failures = Math.min(failures + 1, 4);
        } finally {
          inflight = false;
          schedule();
        }
      };
      const onVisible = () => {
        if (document.visibilityState === "visible") tick();
      };
      document.addEventListener("visibilitychange", onVisible);
      pokes.set(channelId, () => {
        clearTimeout(timer);
        tick();
      });
      schedule();
      return () => {
        stopped = true;
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisible);
        pokes.delete(channelId);
      };
    },
    poke(channelId) {
      pokes.get(channelId)?.();
    },
  };
}
