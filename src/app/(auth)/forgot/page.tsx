"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/platform/auth/client";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";

export default function ForgotPage() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    await authClient.requestPasswordReset({ email: String(new FormData(e.currentTarget).get("email")).trim(), redirectTo: "/reset" });
    setPending(false);
    setSent(true);
  }
  return (
    <>
      <h1 className="text-center text-large-title font-bold">Reset password</h1>
      {sent ? (
        <p className="mt-4 text-center text-body text-fg-2">If that address has an account, a reset link is on its way. It works for one hour.</p>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-3">
          <Input name="email" type="email" placeholder="Work email" required className="h-12" aria-label="Work email" />
          <Button type="submit" size="lg" className="w-full" pending={pending}>Send reset link</Button>
        </form>
      )}
      <p className="pt-4 text-center"><Link href="/login" className="text-subhead text-accent hover:underline">Back to sign in</Link></p>
    </>
  );
}
