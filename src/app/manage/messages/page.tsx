import { MessageCircle } from "lucide-react";

export default function MessagesHome() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <MessageCircle className="mb-4 size-10 stroke-[1.5] text-fg-3" aria-hidden />
      <p className="text-headline font-semibold">Pick a channel</p>
      <p className="mt-1.5 max-w-sm text-body text-fg-2">
        The company channel reaches everyone. Project channels are the formal record of each project’s work. Groups are for any team HR sets up.
      </p>
    </div>
  );
}
