import type { Actor } from "@/platform/auth/actor";
import { SegmentedLinks } from "@/platform/ui/segmented";

export function AccessTabs({ actor, value }: { actor: Actor; value: "roles" | "people" }) {
  const tabs = [
    ...(actor.can("access.roles.manage") || actor.can("access.assign") ? [{ value: "roles", label: "Roles", href: "/manage/access" }] : []),
    ...(actor.can("access.assign") ? [{ value: "people", label: "Per person", href: "/manage/access/people" }] : []),
  ];
  if (tabs.length < 2) return null;
  return (
    <div className="mb-5">
      <SegmentedLinks value={value} options={tabs} />
    </div>
  );
}
