import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { listSequences } from "@/modules/settings/queries";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { SequenceSheet } from "@/modules/settings/components/numbering";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { dateTime } from "@/platform/lib/dates";
import { updateSequenceAction } from "../actions";

export const metadata: Metadata = { title: "Numbering" };

export default async function NumberingPage() {
  const actor = await requireActor();
  if (!actor.can("settings.manage")) redirect("/manage/forbidden");
  const rows = await listSequences();
  return (
    <Page title="Numbering" width="full" back={{ href: "/manage/settings", label: "Settings" }} subtitle="How quotations, invoices, receipts, projects, clients and staff are numbered. Each counter only moves forward, so a number is never given twice.">
      <SettingsTabs actor={actor} value="numbering" />
      <Table>
        <THead>
          <tr>
            <th>Used for</th>
            <th>Format</th>
            <th>Next number</th>
            <th className="hidden md:table-cell">Last used</th>
            <th className="hidden lg:table-cell">Changed</th>
            <th className="text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.key}>
              <td className="font-semibold">{r.label}</td>
              <td>
                <code className="rounded bg-press px-1.5 py-0.5 text-subhead">{r.format}</code>
                <span className="ml-2 text-footnote text-fg-3">{r.padding} digits</span>
              </td>
              <td className="num font-mono">{r.setUp ? r.next : <Badge tone="warning">Not set up: run the seed</Badge>}</td>
              <td className="num hidden font-mono text-fg-2 md:table-cell">{r.lastUsed ?? <span className="font-sans text-fg-3">None yet</span>}</td>
              <td className="hidden text-subhead text-fg-2 lg:table-cell">{r.updatedAt ? dateTime(r.updatedAt) : "—"}</td>
              <td className="text-right">{r.setUp && <SequenceSheet seq={r} action={updateSequenceAction.bind(null, r.key)} />}</td>
            </TR>
          ))}
        </TBody>
      </Table>
      <p className="mt-3 px-1 text-footnote text-fg-2">
        Quotations continue from the last paper quotation. Changing a format only affects numbers handed out afterwards; issued documents keep theirs.
      </p>
    </Page>
  );
}
