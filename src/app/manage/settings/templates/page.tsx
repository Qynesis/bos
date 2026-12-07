import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listTemplates } from "@/modules/settings/queries";
import { kindPlural } from "@/modules/documents/queries";
import { DOCUMENT_KINDS } from "@/modules/documents/queries";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { TemplateActions } from "@/modules/settings/components/templates";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Group } from "@/platform/ui/group";
import { Empty } from "@/platform/ui/empty";
import { dateTime } from "@/platform/lib/dates";
import { duplicateTemplateAction, editTemplateAction, makeDefaultTemplateAction, renameTemplateAction, setTemplateArchivedAction } from "../actions";

export const metadata: Metadata = { title: "Document templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const actor = await requireActor();
  if (!actor.can("documents.template.manage")) redirect("/manage/forbidden");
  const [rows, sp] = await Promise.all([listTemplates(), searchParams]);
  return (
    <Page
      title="Document templates"
      width="full"
      back={{ href: "/manage/settings", label: "Settings" }}
      subtitle="The layouts new quotations, invoices and receipts start from. Edit a layout in the studio, or open any document and choose Save as template."
    >
      <SettingsTabs actor={actor} value="templates" />
      <div className="grid gap-6 xl:grid-cols-3">
        {DOCUMENT_KINDS.map((kind) => {
          const list = rows.filter((t) => t.kind === kind);
          return (
            <Group key={kind} title={kindPlural[kind]} description={`${list.filter((t) => !t.archived).length} in use`}>
              {list.length === 0 ? (
                <Empty icon={<FileText />} title="No templates">
                  Run the seed, or save a document as a template.
                </Empty>
              ) : (
                list.map((t) => (
                  <div key={t.id} className={`flex items-center gap-3 px-4 py-3 ${t.archived ? "opacity-60" : ""} ${sp.saved === t.id ? "bg-accent-soft" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-body font-semibold">
                        <span className="truncate">{t.name}</span>
                        {t.isDefault && <Badge tone="accent">Default</Badge>}
                        {t.archived && <Badge>Archived</Badge>}
                        {sp.saved === t.id && <Badge tone="success">Updated</Badge>}
                      </p>
                      <p className="mt-0.5 text-footnote text-fg-2">
                        {t.used === 0 ? "Not used yet" : `Used by ${t.used} document${t.used === 1 ? "" : "s"}`} · changed {dateTime(t.updatedAt)}
                      </p>
                    </div>
                    <TemplateActions
                      t={t}
                      canEdit
                      renameAction={renameTemplateAction.bind(null, t.id)}
                      defaultAction={makeDefaultTemplateAction.bind(null, t.id)}
                      duplicateAction={duplicateTemplateAction.bind(null, t.id)}
                      archiveAction={setTemplateArchivedAction.bind(null, t.id)}
                      editAction={editTemplateAction.bind(null, t.id)}
                    />
                  </div>
                ))
              )}
            </Group>
          );
        })}
      </div>
    </Page>
  );
}
