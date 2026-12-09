import { SearchX } from "lucide-react";
import { Empty } from "@/platform/ui/empty";
import { Wordmark } from "@/platform/ui/wordmark";

/** Anything outside the workspace (public links, typos). Clients may land here, so it links nowhere internal. */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6">
      <Wordmark className="mb-6 h-5" />
      <Empty icon={<SearchX />} title="This page doesn't exist" className="py-6">
        The link may be incomplete, expired or turned off. If someone sent it to you, ask them for a new one.
      </Empty>
    </main>
  );
}
