/**
 * Permission catalogue — the single list of things BOS can allow (docs/04-access-control.md).
 * Keys are stable identifiers stored in role_permissions / permission_overrides: never rename one without a migration.
 * Adding a feature = add keys here, grant them to default roles below, check them in the module's service.
 */

export type PermissionDef = {
  key: string;
  label: string;
  description?: string;
  /** Can this permission be granted per project (project roles / project-scoped overrides)? */
  projectScoped?: boolean;
  /** Sensitive: shown with a lock in the access matrix. */
  sensitive?: boolean;
};

export type PermissionGroup = { key: string; label: string; permissions: readonly PermissionDef[] };

export const PERMISSION_GROUPS = [
  {
    key: "projects",
    label: "Projects",
    permissions: [
      { key: "projects.directory.view", label: "See the project directory", description: "Client, deadlines, members, open issues, drive folder" },
      { key: "projects.view_all", label: "Open every project", description: "Without being a member" },
      { key: "projects.create", label: "Create projects" },
      { key: "projects.update", label: "Edit project details", projectScoped: true },
      { key: "projects.members.manage", label: "Assign people to projects", projectScoped: true },
      { key: "projects.financials.view", label: "See project money", description: "Contract value, budget, costs, margin", projectScoped: true, sensitive: true },
    ],
  },
  {
    key: "clients",
    label: "Clients & intake",
    permissions: [
      { key: "clients.view", label: "See clients" },
      { key: "clients.create", label: "Add clients and take requirements" },
      { key: "clients.update", label: "Edit clients" },
      { key: "clients.internal.view", label: "See internal client notes", description: "Priority, risk, internal estimate, decisions", sensitive: true },
      { key: "intake.link.create", label: "Send requirement links to clients" },
      { key: "intake.review", label: "Review requirements and convert to projects" },
    ],
  },
  {
    key: "work",
    label: "Work",
    permissions: [
      { key: "tickets.view_all", label: "See tickets on every project", description: "Support desk, managers" },
      { key: "tickets.create", label: "Open tickets", projectScoped: true },
      { key: "tickets.approve", label: "Approve tickets and take responsibility", projectScoped: true },
      { key: "tickets.assign", label: "Assign tickets", projectScoped: true },
      { key: "tickets.update_any", label: "Update any ticket", projectScoped: true },
      { key: "tickets.routing.manage", label: "Set who handles new tickets", description: "Support desk owners and auto-assignment", projectScoped: true },
      { key: "reports.daily.submit", label: "Submit daily reports" },
      { key: "reports.daily.view_team", label: "See everyone's daily reports" },
      { key: "messages.use", label: "Use team messages" },
      { key: "messages.channels.manage", label: "Create and manage channels", description: "Company groups, announcements, formal channels" },
      {
        key: "announcements.post",
        label: "Post announcements",
        description: "To everyone or a department (company-wide), or to a project's team (on that project). Can see who hasn't read them.",
        projectScoped: true,
      },
    ],
  },
  {
    key: "documents",
    label: "Quotations & invoices",
    permissions: [
      { key: "documents.view", label: "See quotations and invoices", projectScoped: true },
      { key: "documents.quote.create", label: "Create and edit quotations", projectScoped: true },
      { key: "documents.invoice.create", label: "Create and edit invoices and receipts", projectScoped: true },
      { key: "documents.issue", label: "Issue documents (assigns the number)", projectScoped: true },
      { key: "documents.void", label: "Void issued documents", sensitive: true },
      { key: "documents.template.manage", label: "Edit document templates and brand assets" },
      { key: "documents.signature.use_own", label: "Sign with own signature" },
      { key: "documents.signature.use_others", label: "Place other people's signatures", sensitive: true },
    ],
  },
  {
    key: "finance",
    label: "Finance",
    permissions: [
      { key: "finance.view", label: "See the ledger and finance reports", sensitive: true },
      { key: "finance.entry.create", label: "Record income and expenses", sensitive: true },
      { key: "finance.entry.correct", label: "Correct entries (reversal or adjustment)", sensitive: true },
      { key: "finance.budget.manage", label: "Allocate project budgets and staff amounts", sensitive: true },
      { key: "finance.categories.manage", label: "Manage ledger categories" },
    ],
  },
  {
    key: "people",
    label: "People",
    permissions: [
      { key: "employees.view", label: "See the staff directory" },
      { key: "employees.manage", label: "Add and edit employees, send invites" },
      { key: "employees.sensitive.view", label: "See personal details", description: "NID, address, bank, emergency contact", sensitive: true },
      { key: "employees.compensation.view", label: "See salaries", sensitive: true },
      { key: "employees.compensation.manage", label: "Record salary changes", sensitive: true },
    ],
  },
  {
    key: "admin",
    label: "Administration",
    permissions: [
      { key: "access.assign", label: "Assign roles and per-person access", sensitive: true },
      { key: "access.roles.manage", label: "Edit what each role can do", sensitive: true },
      { key: "settings.manage", label: "Company settings and features" },
      { key: "audit.view", label: "See the audit trail", sensitive: true },
    ],
  },
] as const satisfies readonly PermissionGroup[];

type Groups = typeof PERMISSION_GROUPS;
export type Permission = Groups[number]["permissions"][number]["key"];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));
export const PERMISSION_INDEX: ReadonlyMap<string, PermissionDef> = new Map(
  PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => [p.key, p as PermissionDef] as const)),
);

export function isPermission(key: string): key is Permission {
  return PERMISSION_INDEX.has(key);
}

export type DefaultRole = {
  key: string;
  name: string;
  description: string;
  scope: "GLOBAL" | "PROJECT";
  locked?: boolean;
  permissions: readonly Permission[] | "ALL";
};

const STAFF_BASE: Permission[] = [
  "projects.directory.view",
  "clients.view",
  "employees.view",
  "reports.daily.submit",
  "messages.use",
  "documents.signature.use_own",
];

/**
 * Seeded roles; changes are audited.
 * - Super admin owns BOS: holds every permission, can't be limited, and alone decides who is CEO and what the CEO may do.
 * - CEO starts with every permission (new catalogue keys included), but only the super admin can turn any of them off.
 * - Everyone with "Edit what each role can do" can change the other roles.
 */
export const DEFAULT_ROLES: readonly DefaultRole[] = [
  {
    key: "superadmin",
    name: "Super admin",
    description: "Owns BOS. Holds every permission and decides what the CEO can do.",
    scope: "GLOBAL",
    locked: true,
    permissions: "ALL",
  },
  { key: "ceo", name: "CEO", description: "Runs the company.", scope: "GLOBAL", permissions: "ALL" },
  {
    key: "hr",
    name: "HR",
    description: "People, invites and access.",
    scope: "GLOBAL",
    permissions: [
      ...STAFF_BASE,
      "employees.manage",
      "employees.sensitive.view",
      "employees.compensation.view",
      "employees.compensation.manage",
      "access.assign",
      "access.roles.manage",
      "reports.daily.view_team",
      "messages.channels.manage",
      "announcements.post",
      "audit.view",
    ],
  },
  {
    key: "manager",
    name: "Manager",
    description: "Runs projects, approves and delegates work.",
    scope: "GLOBAL",
    permissions: [
      ...STAFF_BASE,
      "projects.view_all",
      "projects.create",
      "projects.update",
      "projects.members.manage",
      "projects.financials.view",
      "tickets.view_all",
      "tickets.routing.manage",
      "clients.create",
      "clients.update",
      "clients.internal.view",
      "intake.link.create",
      "intake.review",
      "tickets.create",
      "tickets.approve",
      "tickets.assign",
      "tickets.update_any",
      "reports.daily.view_team",
      "documents.view",
      "documents.quote.create",
      "documents.invoice.create",
      "documents.issue",
      "announcements.post",
    ],
  },
  {
    key: "finance",
    name: "Finance",
    description: "Ledger, budgets, invoices and payments.",
    scope: "GLOBAL",
    permissions: [
      ...STAFF_BASE,
      "projects.view_all",
      "projects.financials.view",
      "clients.internal.view",
      "documents.view",
      "documents.invoice.create",
      "documents.issue",
      "documents.void",
      "finance.view",
      "finance.entry.create",
      "finance.entry.correct",
      "finance.budget.manage",
      "finance.categories.manage",
      "employees.compensation.view",
    ],
  },
  {
    key: "sales",
    name: "Sales",
    description: "Meets clients, takes requirements, prepares quotations.",
    scope: "GLOBAL",
    permissions: [
      ...STAFF_BASE,
      "clients.create",
      "clients.update",
      "clients.internal.view",
      "intake.link.create",
      "intake.review",
      "projects.create",
      "documents.view",
      "documents.quote.create",
      "documents.issue",
    ],
  },
  {
    key: "support",
    name: "Support desk",
    description: "Answers and routes tickets on every project.",
    scope: "GLOBAL",
    permissions: [...STAFF_BASE, "tickets.view_all", "tickets.create", "tickets.approve", "tickets.assign", "tickets.update_any"],
  },
  { key: "staff", name: "Staff", description: "Everyone with an account.", scope: "GLOBAL", permissions: STAFF_BASE },
  // Project roles: their permissions apply only to the project the person is assigned to.
  {
    key: "project_manager",
    name: "Project manager",
    description: "Leads one project.",
    scope: "PROJECT",
    permissions: [
      "projects.update",
      "projects.members.manage",
      "projects.financials.view",
      "tickets.create",
      "tickets.approve",
      "tickets.assign",
      "tickets.update_any",
      "tickets.routing.manage",
      "documents.view",
      "documents.quote.create",
      "announcements.post",
    ],
  },
  {
    key: "project_support",
    name: "Support",
    description: "Handles tickets on one project.",
    scope: "PROJECT",
    permissions: ["tickets.create", "tickets.approve", "tickets.assign", "tickets.update_any"],
  },
  {
    key: "team_lead",
    name: "Team lead",
    description: "Leads the team on one project.",
    scope: "PROJECT",
    permissions: ["tickets.create", "tickets.approve", "tickets.assign", "tickets.update_any", "tickets.routing.manage"],
  },
  { key: "team_member", name: "Member", description: "Does the work in a team area or on a product.", scope: "PROJECT", permissions: ["tickets.create"] },
  { key: "developer", name: "Developer", description: "Builds the project.", scope: "PROJECT", permissions: ["tickets.create"] },
  { key: "designer", name: "Designer", description: "Designs the project.", scope: "PROJECT", permissions: ["tickets.create"] },
  { key: "qa", name: "QA", description: "Tests the project.", scope: "PROJECT", permissions: ["tickets.create", "tickets.update_any"] },
  {
    key: "client_liaison",
    name: "Client liaison",
    description: "Talks to the client for this project.",
    scope: "PROJECT",
    permissions: ["tickets.create", "documents.view"],
  },
];

export const SUPERADMIN_ROLE_KEY = "superadmin";
export const CEO_ROLE_KEY = "ceo";
export const HR_ROLE_KEY = "hr";
