import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { getClientSafeIdentity } from "@/modules/clients/queries";
import { BrandHeader } from "@/platform/ui/brand-header";
import { OnboardClient } from "./onboard-client";

export const metadata: Metadata = { title: "Start a project with Qynesis" };

export default async function ClientOnboardPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const actor = await requirePagePermission("clients.create");
  const { client } = await searchParams;
  const known = client ? await getClientSafeIdentity(actor, client) : null;
  return (
    <>
      <BrandHeader right={<ExitLink />} />
      <main className="px-5 pb-20 pt-10">
        <div className="mx-auto mb-10 max-w-2xl">
          <h1 className="text-large-title font-bold">Let&apos;s plan your project</h1>
          <p className="mt-2 text-headline font-normal text-fg-2">A few questions so we can prepare an accurate quotation for you.</p>
        </div>
        <OnboardClient known={known ? { kind: known.kind, name: known.name, email: known.email, phone: known.phone } : null} clientId={known?.id ?? null} />
      </main>
    </>
  );
}

function ExitLink() {
  // Small and unobtrusive: staff use it after the client is done. Leaving client mode needs their password.
  return (
    <a href="/unlock?next=%2Fmanage%2Fclients" className="flex min-h-11 items-center rounded-full px-4 text-subhead text-fg-3 hover:bg-press hover:text-fg-2">
      Done
    </a>
  );
}
