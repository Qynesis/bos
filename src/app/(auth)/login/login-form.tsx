"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/platform/auth/client";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";

export function LoginForm({ next, email }: { next: string; email?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    setPending(false);
    if (error) {
      setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : (error.message ?? "That email and password don't match."));
      return;
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      router.push(`/login/2fa?next=${encodeURIComponent(next)}`);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-3">
      <div className="overflow-hidden rounded-group border border-separator bg-surface">
        <Input
          name="email"
          type="email"
          autoComplete="username"
          placeholder="Email"
          defaultValue={email}
          required
          aria-label="Email"
          className="h-12 rounded-none border-0 focus:ring-0"
        />
        <div className="mx-4 h-px bg-separator" />
        <Input
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          required
          aria-label="Password"
          className="h-12 rounded-none border-0 focus:ring-0"
        />
      </div>
      {error && (
        <p role="alert" className="px-1 text-subhead text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" pending={pending}>
        Sign in
      </Button>
      <p className="pt-2 text-center">
        <Link href="/forgot" className="text-subhead text-accent hover:underline">
          Forgot password?
        </Link>
      </p>
    </form>
  );
}
