import type { Metadata } from "next";
import { requireActor } from "@/platform/auth/actor";
import { safeNext } from "@/platform/kiosk";
import { UnlockForm } from "./unlock-form";

export const metadata: Metadata = { title: "Leave client mode" };

export default async function UnlockPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const actor = await requireActor();
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-center text-title font-bold">Leave client mode</h1>
      <p className="mt-2 text-center text-body text-fg-2">
        Enter the password for <span className="font-medium text-fg">{actor.email}</span> to go back to the workspace.
      </p>
      <UnlockForm next={safeNext(next)} />
    </>
  );
}
