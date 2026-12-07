"use client";
import { ImageUp, PenLine } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input } from "@/platform/ui/input";
import { Checkbox } from "@/platform/ui/controls";
import { ActionForm, F, type FormAction } from "@/platform/ui/form";
import { ImageUploadSheet } from "@/platform/ui/image-upload";

export function NameForm({ name, action }: { name: string; action: FormAction<void> }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <F name="name" label="Display name" htmlFor="acc-name" hint="Shown in the sidebar, messages and history." className="min-w-0 flex-1">
        <Input id="acc-name" name="name" required minLength={2} maxLength={120} defaultValue={name} autoComplete="name" />
      </F>
      <Button type="submit" variant="secondary" className="sm:mb-6">
        Save name
      </Button>
    </ActionForm>
  );
}

export function EmailPreferencesForm({ types, action }: { types: { key: string; label: string; on: boolean }[]; action: FormAction<void> }) {
  return (
    <ActionForm action={action}>
      <ul className="divide-y divide-separator overflow-hidden rounded-group border border-separator bg-surface">
        {types.map((t) => (
          <li key={t.key}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-hover">
              <Checkbox name={t.key} value="on" defaultChecked={t.on} />
              <span className="text-body">{t.label}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-footnote text-fg-2">In-app notifications always arrive. This only changes what also comes by email.</p>
        <Button type="submit" variant="secondary">
          Save email settings
        </Button>
      </div>
    </ActionForm>
  );
}

const HELP = "Sign on plain white paper with a dark pen and take a sharp photo, or sign on a tablet. The white background is removed so the signature sits on the line.";

export function OwnSignature({
  signatory,
  fallbackName,
  fallbackTitle,
  action,
}: {
  signatory: { displayName: string; title: string; active: boolean; imageId: string | null } | null;
  fallbackName: string;
  fallbackTitle: string;
  action: FormAction<{ signatoryId: string }>;
}) {
  const imageId = signatory?.imageId ?? null;
  return (
    <div className="overflow-hidden rounded-group border border-separator bg-surface sm:flex">
      {/* Same proportions as the printed slot: image on the line, name and title under it. */}
      <div className="flex flex-col justify-end bg-white px-6 pt-5 pb-4 text-[#000] sm:w-80">
        <div className="flex h-20 items-end">{imageId ? <img src={`/api/assets/${imageId}`} alt="Your signature" className="max-h-full max-w-[85%] object-contain" /> : <span className="mb-2 text-subhead text-[#536471]">No signature yet</span>}</div>
        <div className="w-[85%] border-t border-black pt-1 text-[11px] leading-tight">
          <p className="font-bold">{signatory?.displayName ?? fallbackName}</p>
          <p>{signatory?.title ?? fallbackTitle}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-3 border-t border-separator px-4 py-4 sm:border-t-0 sm:border-l">
        <p className="text-subhead text-fg-2">
          {imageId
            ? signatory?.active === false
              ? "Signing is turned off for you, so this signature can't be placed. Ask an admin to turn it back on in Settings → Signatures."
              : "You can place this on quotations, invoices and receipts you prepare. Documents already issued keep the signature they were issued with."
            : "Add your signature once, then place it on any document you prepare with Add my signature."}
        </p>
        <div>
          <ImageUploadSheet
            mode="signature"
            title={imageId ? "Replace your signature" : "Add your signature"}
            description={HELP}
            submitLabel="Save signature"
            action={action}
            trigger={
              <Button size="sm" variant={imageId ? "secondary" : "primary"}>
                {imageId ? <ImageUp /> : <PenLine />} {imageId ? "Replace signature" : "Add signature"}
              </Button>
            }
          />
        </div>
      </div>
    </div>
  );
}
