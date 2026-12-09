"use client";
import { ErrorState } from "@/platform/ui/error-state";

/** Public and sign-in pages. Says nothing about internals: clients may see this. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState error={error} reset={reset} className="min-h-dvh" />;
}
