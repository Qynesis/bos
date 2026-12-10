import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";

/**
 * Screen sweep: every main screen on a phone and on a desktop, in both themes. Fails when a screen answers with an
 * error status, throws in the browser, hydrates differently from the server, or scrolls sideways on its own.
 * Screenshots land in test-results/screens/<viewport>-<theme>/ (and in the HTML report on failure) for a visual pass.
 * Runs after the golden path on the same database, so detail screens use the client, project, ticket and quotation
 * it created; any that are missing are skipped.
 */
const email = process.env.SEED_SUPERADMIN_EMAIL ?? "admin@qynesis.com";
const password = process.env.SEED_SUPERADMIN_PASSWORD ?? "";

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
] as const;
const THEMES = ["light", "dark"] as const;

type Ids = Partial<Record<"project" | "client" | "ticket" | "document" | "channel" | "person" | "role" | "entry" | "milestone" | "announcement", string>>;
let ids: Ids = {};
let intakeToken = "";
let shareToken = "";
let storageState: Awaited<ReturnType<BrowserContext["storageState"]>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.skip(!password, "SEED_SUPERADMIN_PASSWORD is not set");
  test.setTimeout(180_000);
  const c = new pg.Client({ connectionString: process.env.DATABASE_TEST_URL });
  await c.connect();
  try {
    const first = async (sql: string) => (await c.query<{ id: string }>(sql)).rows[0]?.id;
    ids = {
      project: await first("SELECT id FROM projects ORDER BY created_at LIMIT 1"),
      client: await first("SELECT id FROM clients ORDER BY created_at LIMIT 1"),
      ticket: await first("SELECT id FROM tickets ORDER BY created_at LIMIT 1"),
      document: await first("SELECT id FROM documents ORDER BY created_at LIMIT 1"),
      channel: await first("SELECT id FROM channels WHERE archived_at IS NULL ORDER BY created_at LIMIT 1"),
      person: await first("SELECT id FROM employees ORDER BY created_at LIMIT 1"),
      role: await first("SELECT id FROM roles ORDER BY key LIMIT 1"),
      entry: await first("SELECT id FROM ledger_entries ORDER BY entry_no LIMIT 1"),
      milestone: await first("SELECT id FROM project_milestones ORDER BY created_at LIMIT 1"),
      announcement: await first("SELECT id FROM announcements ORDER BY created_at LIMIT 1"),
    };
    // Public links are stored as hashes, so make ones whose tokens we know.
    const ceo = await first(`SELECT id FROM users WHERE email = '${email.replace(/'/g, "''")}'`);
    intakeToken = randomBytes(24).toString("base64url");
    await c.query("INSERT INTO intake_links (id, token_hash, expires_at, created_by_id) VALUES (gen_random_uuid(), $1, now() + interval '7 days', $2)", [
      createHash("sha256").update(intakeToken).digest("hex"),
      ceo,
    ]);
    const issue = await first("SELECT id FROM document_issues ORDER BY issued_at DESC LIMIT 1");
    if (issue) {
      shareToken = randomBytes(32).toString("base64url");
      await c.query("INSERT INTO share_links (id, issue_id, token_hash, expires_at, created_by_id) VALUES (gen_random_uuid(), $1, $2, now() + interval '7 days', $3)", [
        issue,
        createHash("sha256").update(shareToken).digest("hex"),
        ceo,
      ]);
    }
  } finally {
    await c.end();
  }

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/manage/);
  storageState = await ctx.storageState();
  await ctx.close();
});

/** Internal screens, then client mode last (entering it locks the browser). */
function staffRoutes(): [string, string | undefined][] {
  return [
    ["home", "/manage"],
    ["projects", "/manage/projects"],
    ["project", ids.project && `/manage/projects/${ids.project}`],
    ["project-tickets", ids.project && `/manage/projects/${ids.project}?tab=tickets`],
    ["project-milestones", ids.project && `/manage/projects/${ids.project}?tab=milestones`],
    ["milestone", ids.project && ids.milestone && `/manage/projects/${ids.project}/milestones/${ids.milestone}`],
    ["new-project", "/manage/projects/new"],
    ["tickets", "/manage/tickets"],
    ["ticket", ids.ticket && `/manage/tickets/${ids.ticket}`],
    ["routing", "/manage/tickets/routing"],
    ["clients", "/manage/clients"],
    ["client", ids.client && `/manage/clients/${ids.client}`],
    ["documents", "/manage/documents"],
    ["document", ids.document && `/manage/documents/${ids.document}`],
    ["messages", "/manage/messages"],
    ["channel", ids.channel && `/manage/messages/${ids.channel}`],
    ["announcements", "/manage/announcements"],
    ["announcement", ids.announcement && `/manage/announcements/${ids.announcement}`],
    ["notifications", "/manage/notifications"],
    ["reports", "/manage/reports"],
    ["team-reports", "/manage/reports/team"],
    ["finance", "/manage/finance"],
    ["ledger", "/manage/finance/ledger"],
    ["ledger-entry", ids.entry && `/manage/finance/ledger/${ids.entry}`],
    ["budgets", "/manage/finance/budgets"],
    ["payouts", "/manage/finance/payouts"],
    ["categories", "/manage/finance/categories"],
    ["people", "/manage/people"],
    ["person", ids.person && `/manage/people/${ids.person}`],
    ["org", "/manage/people/org"],
    ["invites", "/manage/people/invites"],
    ["compensation", "/manage/people/compensation"],
    ["access", "/manage/access"],
    ["access-people", "/manage/access/people"],
    ["role", ids.role && `/manage/access/roles/${ids.role}`],
    ["audit", "/manage/audit"],
    ["account", "/manage/account"],
    ["settings", "/manage/settings"],
    ["templates", "/manage/settings/templates"],
    ["numbering", "/manage/settings/numbering"],
    ["signatures", "/manage/settings/signatures"],
    ["images", "/manage/settings/images"],
    ["channels-settings", "/manage/settings/channels"],
    ["system", "/manage/settings/system"],
    ["not-found", "/manage/projects/not-a-real-id"],
    ["client-mode", "/client"],
    ["client-intake", "/client/onboard"],
  ];
}

function publicRoutes(): [string, string | undefined][] {
  return [
    ["login", "/login"],
    ["forgot", "/forgot"],
    ["intake-link", `/p/onboard/${intakeToken}`],
    ["intake-link-expired", "/p/onboard/expired-or-unknown"],
    ["shared-document", shareToken && `/p/d/${shareToken}`],
  ];
}

/** Elements sticking out past the right edge when the page itself scrolls sideways. */
async function sidewaysOverflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= w + 1) return [];
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > w + 1 && !clipped(el)) {
        const cls = typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 4).join(".") : "";
        out.push(`${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""} (right edge ${Math.round(r.right)} > ${w})`);
        if (out.length >= 3) break;
      }
    }
    return out.length ? out : [`page is ${document.documentElement.scrollWidth}px wide on a ${w}px screen`];
  });
}

async function sweep(browser: Browser, vp: (typeof VIEWPORTS)[number], theme: (typeof THEMES)[number], signedIn: boolean) {
  const dir = `test-results/screens/${vp.name}-${theme}`;
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({
    ...(signedIn ? { storageState } : {}),
    viewport: vp.viewport,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    deviceScaleFactor: 1,
    colorScheme: theme,
  });
  await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const page = await ctx.newPage();
  const problems: string[] = [];
  let current = "";
  page.on("pageerror", (e) => problems.push(`${current}: browser error: ${e.message.split("\n")[0]}`));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) problems.push(`${current}: ${m.text().split("\n")[0]}`);
  });

  for (const [name, url] of signedIn ? staffRoutes() : publicRoutes()) {
    if (!url) continue;
    current = name;
    const res = await page.goto(url, { waitUntil: "load" });
    const status = res?.status() ?? 0;
    if (name.startsWith("not-found")) {
      // The workspace streams its loading screen before the page decides, so the status is already 200 by then
      // (Next.js adds noindex). What matters is the not-found screen.
      const shown = await page.getByText("We couldn't find that").waitFor({ timeout: 15_000 }).then(() => true, () => false);
      if (!shown) problems.push(`${name}: the not-found screen is missing`);
    } else if (status >= 400) problems.push(`${name}: ${url} answered ${status}`);
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
    await page.waitForTimeout(400); // let entrance animations and polled counts settle
    for (const o of await sidewaysOverflow(page)) problems.push(`${name}: scrolls sideways: ${o}`);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true, caret: "initial" });
  }
  if (signedIn) {
    // The client-mode screens above locked this sign-in on the server, and the next run reuses the sign-in:
    // leave client mode the way staff do (this also covers the lock screen on every viewport and theme).
    current = "unlock";
    await page.goto("/manage");
    await page.waitForURL(/\/unlock/);
    await page.screenshot({ path: `${dir}/unlock.png`, fullPage: true, caret: "initial" });
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /unlock/i }).click();
    await page.waitForURL(/\/manage(\/|$|\?)/);
  }
  await ctx.close();
  return problems;
}

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`screens on ${vp.name}, ${theme}`, async ({ browser }) => {
      test.setTimeout(15 * 60_000);
      const problems = [...(await sweep(browser, vp, theme, true)), ...(await sweep(browser, vp, theme, false))];
      expect(problems, problems.join("\n")).toEqual([]);
    });
  }
}
