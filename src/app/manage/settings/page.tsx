import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { getCompany, listAssets } from "@/modules/settings/queries";
import { SettingsTabs, settingsTabs } from "@/modules/settings/components/tabs";
import { CompanyForm, LogoCard } from "@/modules/settings/components/company";
import { Page } from "@/platform/ui/page";
import { setLogoAction, updateCompanyAction, uploadAssetAction } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function CompanySettingsPage() {
  const actor = await requireActor();
  if (!actor.can("settings.manage")) {
    const first = settingsTabs(actor)[0];
    redirect(first ? first.href : "/manage/forbidden");
  }
  const [company, assets] = await Promise.all([getCompany(), listAssets()]);
  if (!company) throw new Error("Company settings are missing. Run the seed.");
  const others = assets.filter((a) => a.kind === "LOGO" && !a.archived && !a.isCompanyLogo).map((a) => ({ id: a.id, name: a.name }));
  return (
    <Page title="Settings" width="full" subtitle="Company details, numbering, document templates, signatures, brand images and channels.">
      <SettingsTabs actor={actor} value="company" />
      <div className="space-y-6">
        <LogoCard logo={company.logo} others={others} uploadAction={uploadAssetAction} setLogoAction={setLogoAction} />
        <CompanyForm
          key={company.updatedAt.toISOString()}
          logoId={company.logo?.id ?? null}
          action={updateCompanyAction}
          values={{
            name: company.name,
            legalName: company.legalName,
            tagline: company.tagline,
            email: company.email,
            phone: company.phone,
            website: company.website,
            address: company.address,
            defaultCurrency: company.defaultCurrency,
            timezone: company.timezone,
          }}
        />
      </div>
    </Page>
  );
}
