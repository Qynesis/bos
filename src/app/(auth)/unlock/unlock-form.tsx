"use client";
import { useActionState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";
import { signOutFromLock, unlockAction, type UnlockState } from "./actions";

export function UnlockForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlockAction, null);
  return (
    <>
      <form action={action} className="mt-8 space-y-3">
        <input type="hidden" name="next" value={next} />
        <div className="relative overflow-hidden rounded-group border border-separator bg-surface">
          <Lock className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Password"
            required
            autoFocus
            aria-label="Password"
            aria-invalid={Boolean(state?.error)}
            className="h-12 rounded-none border-0 pl-10 focus:ring-0"
          />
        </div>
        {state?.error && (
          <p role="alert" className="px-1 text-subhead text-danger">
            {state.error}{" "}
            {state.remaining !== undefined &&
              (state.remaining === 1 ? "One more wrong try signs this browser out." : `${state.remaining} tries left before this browser is signed out.`)}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" pending={pending}>
          Unlock
        </Button>
      </form>
      <form action={signOutFromLock} className="mt-3 text-center">
        <button type="submit" className="text-subhead text-accent hover:underline">
          Sign out instead
        </button>
      </form>
    </>
  );
}
