import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { Page } from "@/platform/ui/page";
import { Group } from "@/platform/ui/group";
import { FinanceTabs } from "@/modules/finance/components/tabs";
import { CategoryRow, NewCategoryButton } from "@/modules/finance/components/categories";
import { createCategoryAction, renameCategoryAction, setCategoryArchivedAction } from "../actions";

export const metadata: Metadata = { title: "Ledger categories" };

const SYSTEM = new Set(["client_payment", "advance", "project_payout", "adjustment"]);

export default async function CategoriesPage() {
  const actor = await requirePagePermission("finance.categories.manage");
  const cats = await db.ledgerCategory.findMany({ orderBy: [{ archived: "asc" }, { sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { entries: true } } } });
  const rows = cats.map((c) => ({ id: c.id, key: c.key, name: c.name, direction: c.direction, archived: c.archived, entries: c._count.entries, system: SYSTEM.has(c.key) }));
  const section = (title: string, list: typeof rows, footer?: string) =>
    list.length > 0 && (
      <Group title={title} footer={footer}>
        {list.map((c) => (
          <CategoryRow key={c.id} c={c} rename={renameCategoryAction.bind(null, c.id)} archive={setCategoryArchivedAction.bind(null, c.id, !c.archived)} />
        ))}
      </Group>
    );
  return (
    <Page title="Finance" width="full" subtitle="Income and expense categories used in the ledger and reports." actions={<NewCategoryButton action={createCategoryAction} />}>
      <FinanceTabs actor={actor} value="categories" />
      <div className="grid gap-6 xl:grid-cols-2">
        {section("Income", rows.filter((r) => !r.archived && r.direction === "IN"))}
        {section("Expenses", rows.filter((r) => !r.archived && r.direction !== "IN"))}
        {section("Archived", rows.filter((r) => r.archived), "Archived categories can't be picked for new entries. Past entries keep them.")}
      </div>
    </Page>
  );
}
