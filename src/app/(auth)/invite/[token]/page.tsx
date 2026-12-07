import type { Metadata } from "next";
import Link from "next/link";
import { getInvitation } from "@/modules/employees/service";
import { AcceptInviteForm } from "./accept-form";

export const metadata: Metadata = { title: "Set up your account", robots: { index: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await getInvitation(token);
  if (!inv)
    return (
      <div className="text-center">
        <h1 className="text-large-title font-bold">This link doesn&apos;t work any more</h1>
        <p className="mt-3 text-body text-fg-2">It has expired, was cancelled or was already used. Ask HR to send you a new invitation.</p>
        <Link href="/login" className="mt-6 inline-block text-body text-accent">
          Go to sign in
        </Link>
      </div>
    );
  return (
    <>
      <h1 className="text-center text-large-title font-bold">Welcome to Qynesis</h1>
      <p className="mt-2 text-center text-body text-fg-2">Set a password to finish your account. You&apos;ll sign in with {inv.email}.</p>
      <AcceptInviteForm token={token} name={inv.name} email={inv.email} />
    </>
  );
}
