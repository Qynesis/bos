"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, type ButtonProps } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";

type Kind = "QUOTATION" | "INVOICE" | "RECEIPT";
const LABEL: Record<Kind, string> = { QUOTATION: "quotation", INVOICE: "invoice", RECEIPT: "money receipt" };

export function NewDocumentButton({
  kind,
  action,
  clients,
  projects,
  templates,
  clientId,
  projectId,
  label,
  size = "sm",
  variant,
  newClientOnly = false,
}: {
  kind: Kind;
  action: FormAction<{ id: string }>;
  clients: { id: string; name: string; code: string }[];
  projects: { id: string; name: string; code: string; clientId: string | null }[];
  templates: { id: string; kind: Kind; name: string; isDefault: boolean }[];
  clientId?: string;
  projectId?: string;
  label?: string;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  /** Only a client typed in here: no existing clients or projects (people without full invoice access). */
  newClientOnly?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"existing" | "new">(!newClientOnly && (clients.length || clientId) ? "existing" : "new");
  const [client, setClient] = useState(clientId ?? "");
  const [project, setProject] = useState(projectId ?? "");
  const kindTemplates = templates.filter((t) => t.kind === kind);
  const clientProjects = projects.filter((p) => !client || p.clientId === client);
  const fixed = Boolean(projectId);

  return (
    <FormSheet
      title={`New ${LABEL[kind]}`}
      description={
        kind === "QUOTATION"
          ? "Pick the client; the studio opens with the standard quotation ready to fill in."
          : newClientOnly
            ? "For a new client. Existing clients and projects are invoiced by a CEO."
            : undefined
      }
      submitLabel="Open in studio"
      action={action}
      onSuccess={(d) => router.push(`/manage/documents/${d.id}`)}
      trigger={
        <Button size={size} variant={variant}>
          <Plus /> {label ?? `New ${LABEL[kind]}`}
        </Button>
      }
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="clientMode" value={fixed ? "existing" : mode} />
      {fixed ? (
        <>
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="clientId" value={clientId ?? ""} />
          <p className="text-body text-fg-2">For {projects.find((p) => p.id === projectId)?.name ?? "this project"}.</p>
        </>
      ) : (
        <>
          {!newClientOnly && (
            <Segmented
              aria-label="Client"
              value={mode}
              onChange={setMode}
              options={[
                { value: "existing", label: "Existing client" },
                { value: "new", label: "New client" },
              ]}
            />
          )}
          {mode === "existing" ? (
            <F name="clientId" label="Client" htmlFor="nd-client">
              <Select
                id="nd-client"
                name="clientId"
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                  setProject("");
                }}
                required
              >
                <option value="">Choose a client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </F>
          ) : (
            <>
              <F name="newClientName" label="Client name" htmlFor="nd-name">
                <Input id="nd-name" name="newClientName" required maxLength={160} placeholder="Person or company name" autoFocus />
              </F>
              <div className="grid gap-4 sm:grid-cols-2">
                <F name="newClientPhone" label="Phone / WhatsApp" optional htmlFor="nd-phone">
                  <Input id="nd-phone" name="newClientPhone" type="tel" inputMode="tel" maxLength={40} placeholder="+8801…" />
                </F>
                <F name="newClientEmail" label="Email" optional htmlFor="nd-email">
                  <Input id="nd-email" name="newClientEmail" type="email" maxLength={200} />
                </F>
              </div>
              <F name="newClientKind" label="Client is" htmlFor="nd-ckind">
                <Select id="nd-ckind" name="newClientKind" defaultValue="INDIVIDUAL">
                  <option value="INDIVIDUAL">A person</option>
                  <option value="ORGANIZATION">A company or organisation</option>
                </Select>
              </F>
            </>
          )}
          {mode === "existing" && clientProjects.length > 0 ? (
            <F name="projectId" label="Project" optional hint="Links the document to the project's record and finance." htmlFor="nd-project">
              <Select id="nd-project" name="projectId" value={project} onChange={(e) => setProject(e.target.value)}>
                <option value="">No project yet</option>
                {clientProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </Select>
            </F>
          ) : null}
          {!project && (
            <F name="projectName" label="Project title on the document" optional htmlFor="nd-pname">
              <Input id="nd-pname" name="projectName" maxLength={200} placeholder="E-commerce website" />
            </F>
          )}
        </>
      )}
      {kindTemplates.length > 1 && (
        <F name="templateId" label="Template" htmlFor="nd-tpl">
          <Select id="nd-tpl" name="templateId" defaultValue={kindTemplates.find((t) => t.isDefault)?.id}>
            {kindTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </F>
      )}
    </FormSheet>
  );
}
