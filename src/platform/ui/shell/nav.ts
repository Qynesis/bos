import type { Actor } from "@/platform/auth/actor";

export type BadgeKey = "messages" | "notifications" | "approvals" | "announcements";

/** A view inside a module: usually the module's list with filters in the query string. */
export type NavLeaf = {
  label: string;
  href: string;
  badgeKey?: BadgeKey;
  /** Planned but not built yet: shown muted, not a link. Flip off when the page lands. */
  soon?: boolean;
  /** Full page load (client mode must drop the in-memory router cache). */
  fullLoad?: boolean;
};

/** A module in the sidebar, optionally with nested views. */
export type NavModule = {
  key: string;
  label: string;
  icon: string;
  href: string;
  badgeKey?: BadgeKey;
  soon?: boolean;
  /** Path prefixes that belong to this module when no view matches exactly (detail pages). */
  paths?: string[];
  /** When two modules share a route, the query value that tells them apart ("" = the param is absent). */
  scope?: { key: string; values: string[] };
  children?: NavLeaf[];
};

export type NavSection = { key: string; label?: string; items: NavModule[] };

/** Section shown under the scrolling list (Settings). */
export const PINNED = "pinned";

/**
 * The sidebar, grouped by business area and module. Only what the person may open is listed; pages still check
 * permissions on the server. Modules marked `soon` are on the roadmap (docs/02) and show where they will live.
 */
export function navFor(actor: Actor): NavSection[] {
  const can = (p: Parameters<Actor["can"]>[0]) => actor.can(p);
  const anywhere = (p: Parameters<Actor["canAnywhere"]>[0]) => actor.canAnywhere(p);
  const leaves = (...xs: (NavLeaf | false | undefined)[]) => xs.filter(Boolean) as NavLeaf[];
  const modules = (...xs: (NavModule | false | undefined)[]) => xs.filter(Boolean) as NavModule[];

  const workspace = modules(
    { key: "home", label: "Home", icon: "home", href: "/manage" },
    can("messages.use") && { key: "messages", label: "Messages", icon: "messages", href: "/manage/messages", badgeKey: "messages" },
    { key: "announcements", label: "Announcements", icon: "announcements", href: "/manage/announcements", badgeKey: "announcements", paths: ["/manage/announcements"] },
  );

  const docsAny = anywhere("documents.view") || anywhere("documents.quote.create") || anywhere("documents.invoice.create");
  // Everyone else makes invoices for new clients and sees only their own (documents.invoice.create_own).
  const ownInvoices = !docsAny && can("documents.invoice.create_own");
  const sales = modules(
    can("clients.view") && {
      key: "clients",
      label: "Clients",
      icon: "clients",
      href: "/manage/clients",
      children: leaves(
        { label: "All clients", href: "/manage/clients" },
        { label: "Leads", href: "/manage/clients?status=LEAD" },
        { label: "Active clients", href: "/manage/clients?status=ACTIVE" },
        { label: "Inactive", href: "/manage/clients?status=INACTIVE" },
        can("clients.create") && { label: "Client mode", href: "/client", fullLoad: true },
      ),
    },
    docsAny && {
      key: "quotations",
      label: "Quotations",
      icon: "quotations",
      href: "/manage/documents",
      paths: ["/manage/documents"],
      scope: { key: "tab", values: ["", "quotations"] },
      children: leaves(
        { label: "Current", href: "/manage/documents" },
        { label: "Drafts", href: "/manage/documents?status=draft" },
        { label: "Issued", href: "/manage/documents?status=issued" },
        { label: "Accepted", href: "/manage/documents?status=accepted" },
        { label: "Void", href: "/manage/documents?status=void" },
      ),
    },
  );

  const seesProjects = can("projects.directory.view") || actor.access.memberProjectIds.size > 0;
  const delivery = modules(
    seesProjects && {
      key: "projects",
      label: "Projects",
      icon: "projects",
      href: "/manage/projects",
      children: leaves(
        { label: "Running", href: "/manage/projects" },
        actor.access.memberProjectIds.size > 0 && { label: "My projects", href: "/manage/projects?view=mine" },
        { label: "In-house products", href: "/manage/projects?kind=INTERNAL" },
        { label: "Team areas", href: "/manage/projects?kind=TEAM" },
        { label: "Delivered", href: "/manage/projects?view=DELIVERED" },
        { label: "Closed", href: "/manage/projects?view=CLOSED" },
        { label: "All projects", href: "/manage/projects?view=all" },
        can("projects.create") && { label: "New project", href: "/manage/projects/new" },
      ),
    },
    (seesProjects || can("projects.create")) && {
      key: "research",
      label: "R&D",
      icon: "research",
      href: "/manage/research",
      children: leaves(
        { label: "Running", href: "/manage/research" },
        actor.access.memberProjectIds.size > 0 && { label: "Mine", href: "/manage/research?view=mine" },
        { label: "Finished", href: "/manage/research?view=finished" },
        { label: "All research", href: "/manage/research?view=all" },
        can("projects.create") && { label: "New research", href: "/manage/research/new" },
      ),
    },
    {
      key: "tickets",
      label: "Tickets",
      icon: "tickets",
      href: "/manage/tickets",
      badgeKey: "approvals",
      children: leaves(
        { label: "For me", href: "/manage/tickets" },
        anywhere("tickets.approve") && { label: "Needs approval", href: "/manage/tickets?view=approvals", badgeKey: "approvals" },
        { label: "Delegated by me", href: "/manage/tickets?view=delegated" },
        { label: "All open", href: "/manage/tickets?view=all" },
        { label: "Board", href: "/manage/tickets?layout=board&view=all" },
        { label: "Opened by me", href: "/manage/tickets?view=opened" },
        { label: "Closed", href: "/manage/tickets?view=closed" },
        anywhere("tickets.routing.manage") && { label: "Routing rules", href: "/manage/tickets/routing" },
      ),
    },
    (can("reports.daily.submit") || can("reports.daily.view_team")) && {
      key: "reports",
      label: "Daily reports",
      icon: "reports",
      href: can("reports.daily.submit") ? "/manage/reports" : "/manage/reports/team",
      children: leaves(
        can("reports.daily.submit") && { label: "My report", href: "/manage/reports" },
        can("reports.daily.view_team") && { label: "Team reports", href: "/manage/reports/team" },
      ),
    },
  );

  const finance = modules(
    ownInvoices && {
      key: "billing",
      label: "My invoices",
      icon: "invoices",
      href: "/manage/documents?tab=invoices",
      paths: ["/manage/documents"],
    },
    docsAny && {
      key: "billing",
      label: "Invoices & receipts",
      icon: "invoices",
      href: "/manage/documents?tab=invoices",
      scope: { key: "tab", values: ["invoices", "receipts"] },
      children: leaves({ label: "Invoices", href: "/manage/documents?tab=invoices" }, { label: "Money receipts", href: "/manage/documents?tab=receipts" }),
    },
    can("finance.view") && {
      key: "finance",
      label: "Finance",
      icon: "finance",
      href: "/manage/finance",
      children: leaves(
        { label: "Overview", href: "/manage/finance" },
        { label: "Ledger", href: "/manage/finance/ledger" },
        { label: "Project budgets", href: "/manage/finance/budgets" },
        { label: "Staff payouts and dues", href: "/manage/finance/payouts" },
        can("finance.categories.manage") && { label: "Categories", href: "/manage/finance/categories" },
      ),
    },
  );

  const settingsLeaves = leaves(
    can("settings.manage") && { label: "Company profile", href: "/manage/settings" },
    can("settings.manage") && { label: "Numbering", href: "/manage/settings/numbering" },
    can("documents.template.manage") && { label: "Document templates", href: "/manage/settings/templates" },
    can("documents.template.manage") && { label: "Signatures", href: "/manage/settings/signatures" },
    (can("documents.template.manage") || can("settings.manage")) && { label: "Brand images", href: "/manage/settings/images" },
    can("messages.channels.manage") && { label: "Channels", href: "/manage/settings/channels" },
    can("settings.manage") && { label: "System", href: "/manage/settings/system" },
  );

  const company = modules(
    can("employees.view") && {
      key: "people",
      label: "People",
      icon: "people",
      href: "/manage/people",
      children: leaves(
        { label: "Directory", href: "/manage/people" },
        can("employees.manage") && { label: "Invitations", href: "/manage/people/invites" },
        can("employees.compensation.view") && { label: "Salaries", href: "/manage/people/compensation" },
        { label: "Departments and titles", href: "/manage/people/org" },
      ),
    },
    (can("access.assign") || can("access.roles.manage")) && {
      key: "access",
      label: "Access",
      icon: "access",
      href: "/manage/access",
      children: leaves({ label: "Roles", href: "/manage/access" }, can("access.assign") && { label: "Per person", href: "/manage/access/people" }),
    },
    can("audit.view") && { key: "audit", label: "Audit trail", icon: "audit", href: "/manage/audit" },
    settingsLeaves.length > 0 && {
      key: "settings",
      label: "Settings",
      icon: "settings",
      href: settingsLeaves[0].href,
      paths: ["/manage/settings"],
      children: settingsLeaves,
    },
  );

  return [
    { key: "workspace", items: workspace },
    { key: "sales", label: "Sales & clients", items: sales },
    { key: "delivery", label: "Delivery", items: delivery },
    { key: "finance", label: "Finance", items: finance },
    { key: "company", label: "People & company", items: company },
  ].filter((s) => s.items.length);
}

// ── Active item ────────────────────────────────────────────────────────────

function split(href: string) {
  const [path, query = ""] = href.split("?");
  return { path, params: new URLSearchParams(query) };
}

/**
 * Which module and view the current URL belongs to. A view matches when its path matches and it agrees with the
 * URL on every query key the module's views use (so "For me" isn't lit on ?view=closed). Longest path wins.
 * Detail pages light their module only; when two modules share the route and the URL can't tell them apart, neither.
 */
export function activeNav(sections: NavSection[], pathname: string, search: URLSearchParams): { module: string | null; leaf: string | null } {
  const all = sections.flatMap((s) => s.items).filter((m) => !m.soon);
  const under = (path: string) => pathname === path || (path !== "/manage" && pathname.startsWith(`${path}/`));
  let best: { module: string; leaf: string; score: number } | null = null;
  for (const m of all) {
    if (m.scope && !m.scope.values.includes(search.get(m.scope.key) ?? "")) continue;
    const views = (m.children ?? []).filter((l) => !l.soon && !l.fullLoad).map((l) => ({ href: l.href, ...split(l.href) }));
    const keys = new Set(views.flatMap((v) => [...v.params.keys()]));
    for (const v of views) {
      if (pathname !== v.path) continue;
      if (![...keys].every((k) => (v.params.get(k) ?? "") === (search.get(k) ?? ""))) continue;
      const score = v.path.length * 10 + v.params.size;
      if (!best || score > best.score) best = { module: m.key, leaf: v.href, score };
    }
  }
  if (best) return { module: best.module, leaf: best.leaf };
  const hits: { key: string; len: number }[] = [];
  for (const m of all)
    for (const p of [split(m.href).path, ...(m.paths ?? []), ...(m.children ?? []).filter((l) => !l.soon && !l.fullLoad).map((l) => split(l.href).path)])
      if (under(p)) hits.push({ key: m.key, len: p.length });
  const longest = Math.max(-1, ...hits.map((h) => h.len));
  const owners = [...new Set(hits.filter((h) => h.len === longest).map((h) => h.key))];
  return { module: owners.length === 1 ? owners[0] : null, leaf: null };
}
