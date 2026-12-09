"use client";
import "./globals.css";

/** Last resort when the root layout itself fails. Plain markup: providers and fonts may be what broke. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-bg px-6 text-center text-fg">
        <div className="max-w-sm">
          <p className="text-headline font-semibold">Qynesis BOS couldn&rsquo;t load</p>
          <p className="mt-2 text-body text-fg-2">
            Something went wrong on our side. Try again in a moment.
            {error.digest ? <> Reference: <span className="font-mono">{error.digest}</span>.</> : null}
          </p>
          <button type="button" onClick={() => reset()} className="mt-5 rounded-full bg-accent px-5 py-2 text-body font-semibold text-white">
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
