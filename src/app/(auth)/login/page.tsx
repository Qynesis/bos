import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor } from "@/platform/auth/actor";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const reasons: Record<string, string> = {
  "client-mode": "This browser was signed out after too many wrong passwords in client mode.",
  disabled: "Your account is turned off. Ask HR if you think this is a mistake.",
  expired: "Your session ended. Sign in again to continue.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string; email?: string; joined?: string }> }) {
  if (await getActor()) redirect("/manage");
  const { next, reason, email, joined } = await searchParams;
  return (
    <>
      <h1 className="text-center text-large-title font-bold">Sign in</h1>
      <p className="mt-2 text-center text-body text-fg-2">Use your Qynesis work email.</p>
      {reason && reasons[reason] && (
        <p role="status" className="mt-6 rounded-group bg-warning-soft px-4 py-3 text-subhead text-fg">
          {reasons[reason]}
        </p>
      )}
      {joined && (
        <p role="status" className="mt-6 rounded-group bg-success-soft px-4 py-3 text-subhead text-fg">
          Your account is ready. Sign in with your new password.
        </p>
      )}
      <LoginForm email={email} next={next?.startsWith("/") && !next.startsWith("//") ? next : "/manage"} />
    </>
  );
}
