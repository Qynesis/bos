"use client";
import Link from "next/link";
import { PenLine, Settings2, Trash2, Upload } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { ImageUploadSheet } from "@/platform/ui/image-upload";
import { cn } from "@/platform/ui/cn";
import type { Block } from "../model";
import type { StudioOpts } from "./block-editors";

type Slot = Extract<Block, { type: "signatures" }>["slots"][number];

const SIZES = [
  { label: "Small", value: 28 },
  { label: "Medium", value: 40 },
  { label: "Large", value: 56 },
];

const HELP = "Draw it with a mouse, finger or pen, or upload a sharp photo of it signed on plain white paper (the white background is removed).";

/** Signature image controls for one slot: own signature, client's signature upload, and the printed size. */
export function SignatureSlotTools({ slot, opts, onChange }: { slot: Slot; opts: StudioOpts; onChange: (patch: Partial<Slot>) => void }) {
  const signing = opts.signing;
  const selected = slot.signatoryId ? opts.signatories.find((x) => x.id === slot.signatoryId) : undefined;
  const own = signing?.own ?? null;
  const hasImage = slot.party === "COMPANY" ? Boolean(slot.imageAssetId || selected?.hasImage || (slot.signatoryId && !selected)) : Boolean(slot.imageAssetId);

  return (
    <div className="space-y-2">
      {slot.party === "COMPANY" && signing && (
        <div className="flex flex-wrap items-center gap-2">
          {signing.canAddOwn && (!own || !own.hasImage) && (
            <ImageUploadSheet
              mode="signature"
              title="Add your signature"
              description={HELP}
              submitLabel="Save and place"
              action={signing.ownAction}
              onSuccess={(d) => onChange({ signatoryId: d.signatoryId, imageAssetId: null })}
              trigger={
                <Button type="button" size="sm" variant="tinted">
                  <PenLine /> Add my signature
                </Button>
              }
            />
          )}
          {signing.canAddOwn && own?.hasImage && own.active && slot.signatoryId !== own.id && (
            <Button type="button" size="sm" variant="tinted" onClick={() => onChange({ signatoryId: own.id, imageAssetId: null })}>
              <PenLine /> Use my signature
            </Button>
          )}
          {signing.canAddOwn && own?.hasImage && slot.signatoryId === own.id && (
            <ImageUploadSheet
              mode="signature"
              title="Replace your signature"
              description={`${HELP} Documents already issued keep the signature they were issued with.`}
              submitLabel="Save signature"
              action={signing.ownAction}
              onSuccess={() => onChange({ imageAssetId: null })}
              trigger={
                <Button type="button" size="sm" variant="ghost">
                  <Upload /> Replace my signature
                </Button>
              }
            />
          )}
          {signing.manageHref && (
            <Button asChild size="sm" variant="ghost">
              <Link href={signing.manageHref} target="_blank">
                <Settings2 /> Manage signatures
              </Link>
            </Button>
          )}
        </div>
      )}
      {slot.party === "COMPANY" && selected && !selected.hasImage && !slot.imageAssetId && (
        <p className="text-footnote text-warning">No signature image is stored for {selected.name} yet, so a blank line prints. {signing?.manageHref ? "Add it in Settings → Signatures." : "Ask an admin to add it."}</p>
      )}
      {slot.party === "COMPANY" && !opts.signatories.length && !signing?.canAddOwn && (
        <p className="text-footnote text-fg-3">No stored signatures you can place yet. Admins add them in Settings → Signatures.</p>
      )}

      {slot.party === "CLIENT" && signing && (
        <div className="flex flex-wrap items-center gap-2">
          <ImageUploadSheet
            mode="signature"
            title="Client's signature"
            description="Hand the device to the client to sign with a finger or pen, or upload a scan or photo of their signature. It's used on this document only."
            submitLabel="Place signature"
            action={signing.clientAction}
            onSuccess={(d) => onChange({ imageAssetId: d.assetId })}
            trigger={
              <Button type="button" size="sm" variant={slot.imageAssetId ? "ghost" : "tinted"}>
                <PenLine /> {slot.imageAssetId ? "Replace client's signature" : "Add client's signature"}
              </Button>
            }
          />
          {slot.imageAssetId && (
            <Button type="button" size="sm" variant="danger-plain" onClick={() => onChange({ imageAssetId: null })}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
      )}

      {hasImage && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-footnote font-medium text-fg-2">Signature size</span>
          <div className="flex gap-1" role="group" aria-label="Signature size">
            {SIZES.map((sz) => (
              <button
                key={sz.value}
                type="button"
                aria-pressed={slot.imageHeight === sz.value}
                onClick={() => onChange({ imageHeight: sz.value })}
                className={cn("h-7 rounded-full px-2.5 text-footnote font-semibold", slot.imageHeight === sz.value ? "bg-accent text-on-accent" : "bg-press text-fg-2 hover:text-fg")}
              >
                {sz.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={20}
            max={80}
            step={2}
            value={slot.imageHeight}
            onChange={(e) => onChange({ imageHeight: Number(e.target.value) })}
            className="w-32 accent-[var(--accent)]"
            aria-label="Signature height in points"
          />
          <span className="num text-footnote text-fg-3">{slot.imageHeight} pt tall</span>
        </div>
      )}
    </div>
  );
}
