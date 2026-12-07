import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PenLine } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listSignatories, signatoryCandidates } from "@/modules/settings/queries";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { AddSignatoryButton, SignatoryCard } from "@/modules/settings/components/signatures";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { createSignatoryAction, removeSignatureImageAction, setSignatoryActiveAction, setSignatureImageAction, updateSignatoryAction } from "../actions";

export const metadata: Metadata = { title: "Signatures" };

export default async function SignaturesPage() {
  const actor = await requireActor();
  if (!actor.can("documents.template.manage")) redirect("/manage/forbidden");
  const [rows, people] = await Promise.all([listSignatories(), signatoryCandidates()]);
  return (
    <Page
      title="Signatures"
      width="full"
      back={{ href: "/manage/settings", label: "Settings" }}
      subtitle="People who sign documents for the company, with their stored signature. In the studio, pick a person in a signature block and their signature is placed on the line."
      actions={<AddSignatoryButton people={people} action={createSignatoryAction} />}
    >
      <SettingsTabs actor={actor} value="signatures" />
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<PenLine />} title="No signatories yet" action={<AddSignatoryButton people={people} action={createSignatoryAction} />}>
            Add the people who sign quotations, invoices and receipts, then upload each signature.
          </Empty>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((s) => (
            <SignatoryCard
              key={s.id}
              s={s}
              updateAction={updateSignatoryAction.bind(null, s.id)}
              imageAction={setSignatureImageAction.bind(null, s.id)}
              removeImageAction={removeSignatureImageAction.bind(null, s.id)}
              activeAction={setSignatoryActiveAction.bind(null, s.id)}
            />
          ))}
        </ul>
      )}
      <p className="mt-4 px-1 text-footnote text-fg-2">
        Placing your own signature needs “Sign with own signature”; placing someone else’s needs “Place other people’s signatures”. Every placement is recorded in the audit trail. Signature images are private and never shown outside documents.
      </p>
    </Page>
  );
}
