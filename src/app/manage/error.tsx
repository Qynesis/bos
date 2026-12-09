"use client";
import { ErrorState } from "@/platform/ui/error-state";

export default function ManageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState error={error} reset={reset} home="/manage" />;
}
