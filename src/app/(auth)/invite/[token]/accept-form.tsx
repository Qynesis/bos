"use client";
import { useRouter } from "next/navigation";
import { ActionForm, F } from "@/platform/ui/form";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";
import { acceptInviteAction } from "./actions";

export function AcceptInviteForm({ token, name, email }: { token: string; name: string; email: string }) {
  const router = useRouter();
  return (
    <ActionForm action={acceptInviteAction.bind(null, token)} refresh={false} onSuccess={() => router.replace(`/login?email=${encodeURIComponent(email)}&joined=1`)} className="mt-8 space-y-4">
      <input type="hidden" name="username" value={email} autoComplete="username" />
      <F name="name" label="Your name" hint="As colleagues and clients will see it.">
        <Input id="name" name="name" required maxLength={120} defaultValue={name} autoComplete="name" className="h-12" />
      </F>
      <F name="password" label="Password" hint="At least 10 characters.">
        <Input id="password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="h-12" />
      </F>
      <F name="confirm" label="Repeat password">
        <Input id="confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="h-12" />
      </F>
      <SubmitButton />
    </ActionForm>
  );
}

function SubmitButton() {
  return (
    <Button type="submit" size="lg" className="w-full">
      Create my account
    </Button>
  );
}
