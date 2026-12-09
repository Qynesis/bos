import Link from "next/link";
import { SearchX } from "lucide-react";
import { Empty } from "@/platform/ui/empty";
import { Button } from "@/platform/ui/button";

export default function ManageNotFound() {
  return (
    <Empty
      className="min-h-[70dvh]"
      icon={<SearchX />}
      title="We couldn't find that"
      action={
        <Button asChild variant="secondary">
          <Link href="/manage">Go to Home</Link>
        </Button>
      }
    >
      It may have been removed, or the link is incomplete. Check the address, or find it from the menu.
    </Empty>
  );
}
