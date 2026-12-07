import type { Actor } from "@/platform/auth/actor";
import { SegmentedLinks } from "@/platform/ui/segmented";

export type FinanceTab = "overview" | "ledger" | "budgets" | "payouts" | "categories";

export function FinanceTabs({ actor, value }: { actor: Actor; value: FinanceTab }) {
  const tabs: { value: FinanceTab; label: string; href: string }[] = [
    { value: "overview", label: "Overview", href: "/manage/finance" },
    { value: "ledger", label: "Ledger", href: "/manage/finance/ledger" },
    { value: "budgets", label: "Project budgets", href: "/manage/finance/budgets" },
    { value: "payouts", label: "Staff payouts", href: "/manage/finance/payouts" },
    ...(actor.can("finance.categories.manage") ? [{ value: "categories" as const, label: "Categories", href: "/manage/finance/categories" }] : []),
  ];
  return (
    <div className="-mx-4 mb-5 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
      <SegmentedLinks value={value} options={tabs} />
    </div>
  );
}
