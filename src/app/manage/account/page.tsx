import type { Metadata } from "next";
import { requireActor } from "@/platform/auth/actor";
import { getAccount } from "@/modules/account/service";
import { SecurityPanel } from "@/modules/account/components/security";
import { EmailPreferencesForm, NameForm, OwnSignature } from "@/modules/account/components/account-forms";
import { Page } from "@/platform/ui/page";
import { longDate } from "@/platform/lib/dates";
import { setEmailPreferencesAction, updateOwnNameAction } from "./actions";
import { setOwnSignatureAction } from "../settings/actions";

export const metadata: Metadata = { title: "Account" };

function Section({ id, title, text, children }: { id?: string; title: string; text?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8">
      <div className="px-1">
        <h2 className="text-headline font-semibold">{title}</h2>
        {text && <p className="mt-1 text-subhead text-fg-2">{text}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default async function AccountPage() {
  const actor = await requireActor();
  const acc = await getAccount(actor);
  const canSign = Boolean(acc.employee) && actor.can("documents.signature.use_own");
  return (
    <Page title="Account" width="full" subtitle="Your name, password, two-step sign-in and which notifications reach you by email.">
      <div className="space-y-10">
        <Section title="Profile" text={`Signed in as ${acc.email}. BOS member since ${longDate(acc.memberSince)}.`}>
          <div className="rounded-group border border-separator bg-surface px-4 pt-4">
            <NameForm key={acc.name} name={acc.name} action={updateOwnNameAction} />
            <dl className="grid gap-x-6 gap-y-2 border-t border-separator py-4 text-subhead sm:grid-cols-3">
              <div>
                <dt className="text-fg-2">Email</dt>
                <dd className="truncate font-medium">{acc.email}</dd>
              </div>
              <div>
                <dt className="text-fg-2">Staff ID</dt>
                <dd className="font-medium">{acc.employee?.code ?? "Not on staff"}</dd>
              </div>
              <div>
                <dt className="text-fg-2">Designation</dt>
                <dd className="font-medium">{acc.employee?.designation ?? "—"}</dd>
              </div>
            </dl>
            <p className="border-t border-separator py-3 text-footnote text-fg-2">To change your email, legal name or designation, ask HR or an admin.</p>
          </div>
        </Section>

        <Section title="Sign-in and security" text="Turn on two-step sign-in: BOS holds client, finance and staff records.">
          <SecurityPanel twoFactorEnabled={acc.twoFactorEnabled} sessions={acc.sessions} />
        </Section>

        {canSign && acc.employee && (
          <Section id="signature" title="My signature" text="Printed on the signature line of quotations, invoices and receipts when you place it.">
            <OwnSignature
              signatory={acc.employee.signatory}
              fallbackName={acc.employee.name}
              fallbackTitle={acc.employee.designation ?? ""}
              action={setOwnSignatureAction}
            />
          </Section>
        )}

        <Section id="email" title="Email notifications" text="Choose which notifications also come to your inbox.">
          <EmailPreferencesForm types={acc.emailTypes} action={setEmailPreferencesAction} />
        </Section>
      </div>
    </Page>
  );
}
