import type { Actor } from "@/platform/auth/actor";
import { SegmentedLinks } from "@/platform/ui/segmented";

export type SettingsTab = "company" | "numbering" | "templates" | "signatures" | "images" | "channels" | "system";

const TABS: { value: SettingsTab; label: string; href: string; allowed: (a: Actor) => boolean }[] = [
  { value: "company", label: "Company", href: "/manage/settings", allowed: (a) => a.can("settings.manage") },
  { value: "numbering", label: "Numbering", href: "/manage/settings/numbering", allowed: (a) => a.can("settings.manage") },
  { value: "templates", label: "Templates", href: "/manage/settings/templates", allowed: (a) => a.can("documents.template.manage") },
  { value: "signatures", label: "Signatures", href: "/manage/settings/signatures", allowed: (a) => a.can("documents.template.manage") },
  { value: "images", label: "Brand images", href: "/manage/settings/images", allowed: (a) => a.can("documents.template.manage") || a.can("settings.manage") },
  { value: "channels", label: "Channels", href: "/manage/settings/channels", allowed: (a) => a.can("messages.channels.manage") },
  { value: "system", label: "System", href: "/manage/settings/system", allowed: (a) => a.can("settings.manage") },
];

/** The settings areas this person may open, in the same order as the sidebar. */
export function settingsTabs(actor: Actor) {
  return TABS.filter((t) => t.allowed(actor));
}

export function SettingsTabs({ actor, value }: { actor: Actor; value: SettingsTab }) {
  const tabs = settingsTabs(actor);
  if (tabs.length < 2) return null;
  return <SegmentedLinks className="mb-5" value={value} options={tabs.map(({ value, label, href }) => ({ value, label, href }))} />;
}
