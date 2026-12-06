"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/platform/auth/client";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";

function Reset() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) return setError("The two passwords don't match.");
    setPending(true);
    const res = await authClient.resetPassword({ newPassword: String(f.get("password")), token: token ?? "" });
    setPending(false);
    if (res.error) return setError("This reset link has expired or was already used. Ask for a new one.");
    router.replace("/login");
  }
  if (!token) return <p className="text-center text-body text-fg-2">This link is incomplete. Open the link from the email again.</p>;
  return (
    <>
      <h1 className="text-center text-large-title font-bold">Choose a new password</h1>
      <form onSubmit={onSubmit} className="mt-8 space-y-3">
        <Input name="password" type="password" minLength={10} autoComplete="new-password" placeholder="New password (10+ characters)" required className="h-12" aria-label="New password" />
        <Input name="confirm" type="password" minLength={10} autoComplete="new-password" placeholder="Repeat new password" required className="h-12" aria-label="Repeat new password" />
        {error && <p role="alert" className="px-1 text-subhead text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" pending={pending}>Save password</Button>
      </form>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Reset />
    </Suspense>
  );
}
