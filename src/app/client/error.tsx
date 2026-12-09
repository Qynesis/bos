"use client";
import { ErrorState } from "@/platform/ui/error-state";

/** Client mode: shown to customers, so no internal links. Staff unlock from the client mode screen as usual. */
export default function ClientError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState error={error} reset={reset} home="/client" homeLabel="Back to start" className="min-h-dvh" />;
}
