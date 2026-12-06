import type { Actor } from "@/platform/auth/actor";

export type NavItem = { href: string; label: string; icon: string; badgeKey?: "messages" | "notifications" | "approvals" };
export type NavSection = { label?: string; items: NavItem[] };

/** Sidebar items the actor may open. Pages still check permissions server-side. */
export function navFor(actor: Actor): NavSection[] {
  const work: NavItem[] = [{ href: "/manage", label: "Home", icon: "home" }];
  if (actor.can("clients.view")) work.push({ href: "/manage/clients", label: "Clients", icon: "clients" });
  if (actor.can("projects.directory.view") || actor.access.memberProjectIds.size > 0)
    work.push({ href: "/manage/projects", label: "Projects", icon: "projects" });
  work.push({ href: "/manage/tickets", label: "Tickets", icon: "tickets", badgeKey: "approvals" });
  if (actor.can("reports.daily.submit") || actor.can("reports.daily.view_team"))
    work.push({ href: "/manage/reports", label: "Daily reports", icon: "reports" });
  if (actor.can("messages.use")) work.push({ href: "/manage/messages", label: "Messages", icon: "messages", badgeKey: "messages" });

  const business: NavItem[] = [];
  if (actor.canAnywhere("documents.view") || actor.canAnywhere("documents.quote.create") || actor.canAnywhere("documents.invoice.create"))
    business.push({ href: "/manage/documents", label: "Quotes & invoices", icon: "documents" });
  if (actor.can("finance.view")) business.push({ href: "/manage/finance", label: "Finance", icon: "finance" });

  const company: NavItem[] = [];
  if (actor.can("employees.view")) company.push({ href: "/manage/people", label: "People", icon: "people" });
  if (actor.can("access.assign") || actor.can("access.roles.manage")) company.push({ href: "/manage/access", label: "Access", icon: "access" });
  if (actor.can("audit.view")) company.push({ href: "/manage/audit", label: "Audit trail", icon: "audit" });
  if (actor.can("settings.manage") || actor.can("documents.template.manage"))
    company.push({ href: "/manage/settings", label: "Settings", icon: "settings" });

  return [{ items: work }, { label: "Business", items: business }, { label: "Company", items: company }].filter((s) => s.items.length);
}
