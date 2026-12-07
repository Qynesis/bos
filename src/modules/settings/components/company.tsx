"use client";
import { useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { ActionButton, ActionForm, ConfirmAction, F, type FormAction } from "@/platform/ui/form";
import { CurrencySelect } from "@/platform/ui/currency-select";
import { ImageUploadSheet } from "@/platform/ui/image-upload";
import { Panel } from "@/platform/ui/group";

export type CompanyValues = {
  name: string;
  legalName: string | null;
  tagline: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  defaultCurrency: string;
  timezone: string;
};

export function CompanyForm({ values, logoId, action }: { values: CompanyValues; logoId: string | null; action: FormAction<void> }) {
  const [v, setV] = useState(values);
  const set = (k: keyof CompanyValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const contact = [v.email, v.phone, v.website].filter(Boolean).join("  |  ");
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <ActionForm action={action} refresh>
        <Panel title="Company details" description="Printed on every new quotation, invoice and receipt, and used in emails.">
          <div className="grid gap-4 md:grid-cols-2">
            <F name="name" label="Company name" htmlFor="c-name">
              <Input id="c-name" name="name" required maxLength={120} value={v.name} onChange={set("name")} />
            </F>
            <F name="legalName" label="Registered name" optional htmlFor="c-legal" hint="If it differs, e.g. Qynesis Ltd.">
              <Input id="c-legal" name="legalName" maxLength={200} value={v.legalName ?? ""} onChange={set("legalName")} />
            </F>
            <F name="tagline" label="Tagline" optional htmlFor="c-tagline" className="md:col-span-2">
              <Input id="c-tagline" name="tagline" maxLength={200} value={v.tagline ?? ""} onChange={set("tagline")} />
            </F>
            <F name="email" label="Email" optional htmlFor="c-email">
              <Input id="c-email" name="email" type="email" maxLength={200} value={v.email ?? ""} onChange={set("email")} />
            </F>
            <F name="phone" label="Phone" optional htmlFor="c-phone">
              <Input id="c-phone" name="phone" type="tel" maxLength={40} value={v.phone ?? ""} onChange={set("phone")} />
            </F>
            <F name="website" label="Website" optional htmlFor="c-web">
              <Input id="c-web" name="website" maxLength={200} value={v.website ?? ""} onChange={set("website")} placeholder="qynesis.com" />
            </F>
            <F name="defaultCurrency" label="Default currency" htmlFor="c-cur" hint="New documents start in this currency unless the project has its own.">
              <CurrencySelect id="c-cur" name="defaultCurrency" defaultValue={v.defaultCurrency} />
            </F>
            <F name="address" label="Address" optional htmlFor="c-addr" className="md:col-span-2">
              <Textarea id="c-addr" name="address" rows={2} maxLength={500} value={v.address ?? ""} onChange={set("address")} />
            </F>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-4">
            <p className="text-footnote text-fg-2">
              Time zone: {v.timezone}. Every date in BOS uses Dhaka time. Documents already issued keep the details they were issued with.
            </p>
            <Button type="submit">Save changes</Button>
          </div>
        </Panel>
      </ActionForm>
      <Panel title="How it prints" description="Header of a new quotation with these details.">
        <div className="overflow-hidden rounded-[10px] border border-separator bg-white p-5 text-[#000]">
          <div className="flex items-start justify-between gap-4">
            {logoId ? <img src={`/api/assets/${logoId}`} alt="" className="h-16 w-auto max-w-[45%] object-contain" /> : <div className="h-16" />}
            <div className="min-w-0 text-right">
              <p className="text-[20px] leading-tight font-bold">QUOTATION</p>
              <p className="mt-1 text-[11px] font-bold">{v.name || "Company name"}</p>
              {contact && <p className="mt-0.5 text-[9.5px] break-words text-[#555]">{contact}</p>}
            </div>
          </div>
          <div className="mt-4 border-t border-black pt-1.5 text-[10px] text-[#555]">Prepared for: …</div>
        </div>
      </Panel>
    </div>
  );
}

export function LogoCard({
  logo,
  others,
  uploadAction,
  setLogoAction,
}: {
  logo: { id: string; name: string; width: number | null; height: number | null } | null;
  others: { id: string; name: string }[];
  uploadAction: FormAction<{ id: string }>;
  setLogoAction: (assetId: string | null) => Promise<ActionResult<void>>;
}) {
  const [pick, setPick] = useState("");
  return (
    <Panel title="Logo" description="Shown at the top left of documents. A PNG with a transparent background looks best.">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex h-32 w-full shrink-0 items-center justify-center rounded-[10px] border border-separator bg-white p-3 sm:w-56">
          {logo ? <img src={`/api/assets/${logo.id}`} alt={logo.name} className="max-h-full max-w-full object-contain" /> : <span className="text-subhead text-[#8b98a5]">No logo</span>}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {logo && (
            <p className="text-subhead text-fg-2">
              {logo.name}
              {logo.width && logo.height ? ` · ${logo.width} × ${logo.height} px` : ""}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <ImageUploadSheet
              mode="logo"
              title="Upload a logo"
              description="It replaces the logo on new documents. Issued documents keep theirs."
              submitLabel="Upload and use"
              action={uploadAction}
              trigger={
                <Button size="sm">
                  <ImageUp /> Upload new logo
                </Button>
              }
            >
              <input type="hidden" name="kind" value="LOGO" />
              <input type="hidden" name="useAsLogo" value="on" />
              <F name="name" label="Name" htmlFor="logo-name" optional hint="To tell logos apart later.">
                <Input id="logo-name" name="name" maxLength={120} placeholder="Qynesis logo 2027" />
              </F>
            </ImageUploadSheet>
            {logo && (
              <ConfirmAction
                title="Remove the logo?"
                description="New documents will have no logo until you add one. The image stays in Brand images."
                confirmLabel="Remove"
                danger
                action={async () => setLogoAction(null)}
                trigger={
                  <Button size="sm" variant="danger-plain">
                    <Trash2 /> Remove
                  </Button>
                }
              />
            )}
          </div>
          {others.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Use another uploaded logo" className="h-8 w-56 text-subhead" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Use another uploaded logo…</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
              {pick && (
                <ActionButton size="sm" variant="secondary" action={() => setLogoAction(pick)} onSuccess={() => setPick("")}>
                  Use this logo
                </ActionButton>
              )}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
