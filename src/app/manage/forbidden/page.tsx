import { ShieldOff } from "lucide-react";
import Link from "next/link";
import { Empty } from "@/platform/ui/empty";
import { Button } from "@/platform/ui/button";

export default function Forbidden() {
  return (
    <Empty
      className="min-h-[70dvh]"
      icon={<ShieldOff />}
      title="You don't have access to this page"
      action={
        <Button asChild variant="secondary">
          <Link href="/manage">Go to Home</Link>
        </Button>
      }
    >
      Your roles don&apos;t include it. If you need it for your work, ask the CEO or HR to grant access.
    </Empty>
  );
}
