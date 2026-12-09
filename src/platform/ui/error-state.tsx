"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { TriangleAlert } from "lucide-react";
import { Empty } from "./empty";
import { Button } from "./button";

/**
 * Shown by error.tsx boundaries. Tries the page again by re-fetching it from the server (reset() alone would only
 * re-render the broken result). `reference` lets support find the matching server log line.
 */
export function ErrorState({
  error,
  reset,
  home,
  homeLabel = "Go to Home",
  className = "min-h-[70dvh]",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  home?: string;
  homeLabel?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Empty
      className={className}
      icon={<TriangleAlert />}
      title="This page couldn't load"
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            pending={pending}
            onClick={() =>
              start(() => {
                router.refresh();
                reset();
              })
            }
          >
            Try again
          </Button>
          {home && (
            <Button asChild variant="secondary">
              <Link href={home}>{homeLabel}</Link>
            </Button>
          )}
        </div>
      }
    >
      Something went wrong on our side, and nothing you entered was changed. Try again; if it keeps happening, tell the
      BOS admin
      {error.digest ? (
        <>
          {" "}
          and mention reference <span className="font-mono text-fg">{error.digest}</span>
        </>
      ) : null}
      .
    </Empty>
  );
}
