import type { Actor } from "@/platform/auth/actor";
import { SegmentedLinks } from "@/platform/ui/segmented";

export type PeopleTab = "directory" | "invites" | "compensation" | "org";

export function PeopleTabs({ actor, value }: { actor: Actor; value: PeopleTab }) {
  const tabs: { value: PeopleTab; label: string; href: string }[] = [
    { value: "directory", label: "Directory", href: "/manage/people" },
    ...(actor.can("employees.manage") ? [{ value: "invites" as const, label: "Invitations", href: "/manage/people/invites" }] : []),
    ...(actor.can("employees.compensation.view") ? [{ value: "compensation" as const, label: "Salaries", href: "/manage/people/compensation" }] : []),
    { value: "org", label: "Departments and titles", href: "/manage/people/org" },
  ];
  if (tabs.length < 2) return null;
  return (
    <div className="-mx-4 mb-5 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
      <SegmentedLinks value={value} options={tabs} />
    </div>
  );
}
