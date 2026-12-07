"use client";
import { useState } from "react";
import { Archive, ArchiveRestore, ImageUp, MoreHorizontal, Pencil, Star } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { Badge } from "@/platform/ui/badge";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/platform/ui/controls";
import { ImageUploadSheet } from "@/platform/ui/image-upload";
import { useRunAction } from "./use-run";
import { assetKindLabel, type AssetKindKey } from "../schema";

export function UploadAssetButton({ action, kinds }: { action: FormAction<{ id: string }>; kinds: AssetKindKey[] }) {
  const [kind, setKind] = useState<AssetKindKey>(kinds.includes("IMAGE") ? "IMAGE" : kinds[0]);
  return (
    <ImageUploadSheet
      mode={kind === "LOGO" ? "logo" : "image"}
      title="Upload an image"
      description="Logos, stamps and images you can place on documents."
      action={action}
      trigger={
        <Button size="sm">
          <ImageUp /> Upload image
        </Button>
      }
    >
      <F name="kind" label="What it is" htmlFor="asset-kind">
        <Select id="asset-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as AssetKindKey)}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {assetKindLabel[k]}
            </option>
          ))}
        </Select>
      </F>
      <F name="name" label="Name" htmlFor="asset-name" optional hint="Shown in the studio's image picker. Defaults to the file name.">
        <Input id="asset-name" name="name" maxLength={120} />
      </F>
    </ImageUploadSheet>
  );
}

export function AssetCard({
  asset,
  canEdit,
  canSetLogo,
  renameAction,
  archiveAction,
  setLogoAction,
}: {
  asset: { id: string; kind: AssetKindKey; name: string; width: number | null; height: number | null; archived: boolean; isCompanyLogo: boolean };
  canEdit: boolean;
  canSetLogo: boolean;
  renameAction: FormAction<void>;
  archiveAction: (archived: boolean) => Promise<ActionResult<void>>;
  setLogoAction: () => Promise<ActionResult<void>>;
}) {
  const [rename, setRename] = useState(false);
  const run = useRunAction();
  return (
    <li className={asset.archived ? "opacity-60" : undefined}>
      <div className="overflow-hidden rounded-group border border-separator bg-surface">
        <a href={`/api/assets/${asset.id}`} target="_blank" rel="noopener" className="flex h-36 items-center justify-center bg-white p-3" aria-label={`Open ${asset.name} full size`}>
          <img src={`/api/assets/${asset.id}`} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
        </a>
        <div className="flex items-start gap-2 border-t border-separator px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-semibold" title={asset.name}>
              {asset.name}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-footnote text-fg-2">
              {assetKindLabel[asset.kind]}
              {asset.width && asset.height ? ` · ${asset.width} × ${asset.height}` : ""}
              {asset.isCompanyLogo && <Badge tone="accent">Company logo</Badge>}
              {asset.archived && <Badge>Archived</Badge>}
            </p>
          </div>
          {canEdit && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${asset.name}`}>
                  <MoreHorizontal />
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setRename(true)}>
                  <Pencil /> Rename
                </MenuItem>
                {asset.kind === "LOGO" && canSetLogo && !asset.isCompanyLogo && !asset.archived && (
                  <MenuItem onSelect={() => run(setLogoAction)}>
                    <Star /> Use as company logo
                  </MenuItem>
                )}
                {!asset.isCompanyLogo && (
                  <MenuItem onSelect={() => run(() => archiveAction(!asset.archived))}>
                    {asset.archived ? <ArchiveRestore /> : <Archive />} {asset.archived ? "Restore" : "Archive"}
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>
      <FormSheet title="Rename image" open={rename} onOpenChange={setRename} submitLabel="Save" action={renameAction}>
        <F name="name" label="Name" htmlFor={`rn-${asset.id}`}>
          <Input id={`rn-${asset.id}`} name="name" required maxLength={120} defaultValue={asset.name} />
        </F>
      </FormSheet>
    </li>
  );
}
