import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Images } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listAssets } from "@/modules/settings/queries";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { AssetCard, UploadAssetButton } from "@/modules/settings/components/assets";
import type { AssetKindKey } from "@/modules/settings/schema";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { renameAssetAction, setAssetArchivedAction, setLogoAction, uploadAssetAction } from "../actions";

export const metadata: Metadata = { title: "Brand images" };

export default async function ImagesPage() {
  const actor = await requireActor();
  const templates = actor.can("documents.template.manage");
  const settings = actor.can("settings.manage");
  if (!templates && !settings) redirect("/manage/forbidden");
  const rows = await listAssets();
  const kinds: AssetKindKey[] = templates ? ["IMAGE", "LOGO", "STAMP"] : ["LOGO"];
  const upload = <UploadAssetButton action={uploadAssetAction} kinds={kinds} />;
  return (
    <Page title="Brand images" width="full" back={{ href: "/manage/settings", label: "Settings" }} subtitle="Logos, stamps and images for documents. Images are never deleted, because issued documents may show them; archive the ones you no longer use." actions={upload}>
      <SettingsTabs actor={actor} value="images" />
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Images />} title="No images yet" action={upload}>
            Upload your logo, a company stamp or images to place on documents.
          </Empty>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
          {rows.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              canEdit={templates || (settings && a.kind === "LOGO")}
              canSetLogo={settings}
              renameAction={renameAssetAction.bind(null, a.id)}
              archiveAction={setAssetArchivedAction.bind(null, a.id)}
              setLogoAction={setLogoAction.bind(null, a.id)}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
