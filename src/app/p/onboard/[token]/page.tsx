import type { Metadata } from "next";
import { getIntakeLink } from "@/modules/clients/service";
import { BrandHeader } from "@/platform/ui/brand-header";
import { Empty } from "@/platform/ui/empty";
import { LinkForm } from "./link-form";
import { Link2Off } from "lucide-react";

export const metadata: Metadata = { title: "Share your project requirements · Qynesis", robots: { index: false } };

export default async function PublicOnboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await getIntakeLink(token);
  return (
    <div className="min-h-dvh">
      <BrandHeader />
      <main className="px-5 pb-20 pt-10">
        {!link ? (
          <Empty icon={<Link2Off />} title="This link isn't active">
            It may have expired or already been used. Ask your contact at Qynesis for a new link.
          </Empty>
        ) : (
          <>
            <div className="mx-auto mb-10 max-w-2xl">
              <h1 className="text-large-title font-bold">Let&apos;s plan your project</h1>
              <p className="mt-2 text-headline font-normal text-fg-2">Answer a few questions so we can send you an accurate quotation.</p>
            </div>
            <LinkForm token={token} known={link.client ? { kind: link.client.kind, name: link.client.name, email: link.client.email, phone: link.client.phone } : null} />
          </>
        )}
      </main>
    </div>
  );
}
