"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/platform/auth/client";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";

function TwoFactor() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next")?.startsWith("/") ? params.get("next")! : "/manage";
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).replace(/\s/g, "");
    setPending(true);
    const res = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice: true })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice: true });
    setPending(false);
    if (res.error) return setError("That code didn't work. Check your authenticator app and try again.");
    router.replace(next);
    router.refresh();
  }

  return (
    <>
      <h1 className="text-center text-large-title font-bold">Two-step check</h1>
      <p className="mt-2 text-center text-body text-fg-2">
        {useBackup ? "Enter one of your backup codes." : "Enter the 6-digit code from your authenticator app."}
      </p>
      <form onSubmit={onSubmit} className="mt-8 space-y-3">
        <Input name="code" inputMode={useBackup ? "text" : "numeric"} autoComplete="one-time-code" autoFocus required className="h-12 text-center text-title tracking-[0.3em]" aria-label="Code" />
        {error && <p role="alert" className="px-1 text-subhead text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" pending={pending}>Verify</Button>
        <button type="button" onClick={() => setUseBackup(!useBackup)} className="block w-full pt-2 text-center text-subhead text-accent hover:underline">
          {useBackup ? "Use authenticator code" : "Use a backup code"}
        </button>
      </form>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <TwoFactor />
    </Suspense>
  );
}
