"use client";
import { useState } from "react";
import { Play } from "lucide-react";

/** Nothing is loaded from YouTube until someone presses play. */
export function YouTubePlayer({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="aspect-video max-h-[480px] w-full overflow-hidden rounded-control bg-black">
      {playing ? (
        <iframe
          className="size-full"
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} className="group flex size-full flex-col items-center justify-center gap-3 px-6 text-white" aria-label={`Play “${title}”`}>
          <span className="flex size-14 items-center justify-center rounded-full bg-white/15 transition-colors group-hover:bg-white/25">
            <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />
          </span>
          <span className="text-subhead text-white/80">Play here</span>
        </button>
      )}
    </div>
  );
}
