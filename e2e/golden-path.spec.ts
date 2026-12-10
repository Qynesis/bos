import { expect, test, type Page } from "@playwright/test";

/**
 * The golden path a new company walks on day one, as the super admin: sign in, add a client, start a project, open and
 * approve a ticket, write and issue a quotation, then hand the device to the client and make sure the workspace
 * is locked behind the staff password.
 */
const email = process.env.SEED_SUPERADMIN_EMAIL ?? "admin@qynesis.com";
const password = process.env.SEED_SUPERADMIN_PASSWORD ?? "";
const stamp = Date.now().toString(36);
const clientName = `Golden Path Traders ${stamp}`;
const projectName = `Golden path shop ${stamp}`;

test.describe.configure({ mode: "serial" });

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/manage/);
}

test("golden path", async ({ page, context }) => {
  test.skip(!password, "SEED_SUPERADMIN_PASSWORD is not set");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await test.step("sign in lands on home", async () => {
    await signIn(page);
    await expect(page.getByRole("main")).toBeVisible();
  });

  let clientUrl = "";
  await test.step("add a client", async () => {
    await page.goto("/manage/clients");
    await page.getByRole("button", { name: "Add client" }).first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Full name").fill(clientName);
    await sheet.getByLabel("Phone").fill("01700000000");
    await sheet.getByRole("button", { name: "Add client" }).click();
    await page.waitForURL(/\/manage\/clients\/[0-9a-f-]{36}/);
    clientUrl = page.url();
    await expect(page.getByRole("heading", { name: clientName })).toBeVisible();
  });

  let projectUrl = "";
  await test.step("start a project for the client", async () => {
    await page.goto("/manage/projects/new");
    await page.getByLabel("Project name").fill(projectName);
    await page.getByLabel("Client", { exact: true }).selectOption(clientUrl.split("/").pop()!);
    await page.getByRole("button", { name: "Create project" }).click();
    await page.waitForURL(/\/manage\/projects\/[0-9a-f-]{36}/);
    projectUrl = page.url().split("?")[0];
    await expect(page.getByRole("heading", { name: projectName })).toBeVisible();
  });

  await test.step("open a ticket on the project", async () => {
    await page.goto(`${projectUrl}?tab=tickets`);
    await page.getByRole("button", { name: "New ticket" }).first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Title").fill("Set up the product catalogue");
    await sheet.getByRole("button", { name: "Open ticket" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Set up the product catalogue").first()).toBeVisible();
  });

  await test.step("write and issue a quotation", async () => {
    await page.goto(clientUrl);
    await page.getByRole("button", { name: "New quotation" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Open in studio" }).click();
    await page.waitForURL(/\/manage\/documents\/[0-9a-f-]{36}/);
    const toast = page.locator("[data-sonner-toast]");
    // A quotation with nothing priced is refused, with a reason.
    await page.getByRole("button", { name: "Issue quotation" }).click();
    await expect(toast.filter({ hasText: "The total is zero" })).toBeVisible({ timeout: 60_000 });

    await page.getByLabel("Item 1 description").fill("Online shop with product catalogue");
    await page.getByLabel(/^(Amount|Rate)$/).first().fill("50000");
    await page.getByRole("button", { name: "Issue quotation" }).click();
    // Numbering continues from the last paper quotation (QYN-YYYY-1015).
    await expect(toast.filter({ hasText: /Quotation QYN-\d{4}-1016 issued/ })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/QYN-\d{4}-1016/).first()).toBeVisible();
  });

  await test.step("client mode locks the workspace", async () => {
    await page.goto("/client");
    await expect(page).toHaveURL(/\/client/);
    await page.goto("/manage");
    await page.waitForURL(/\/unlock/);
    // Deleting the lock cookies (browser developer tools) unlocks nothing: the lock is kept on the server.
    await context.clearCookies({ name: "bos_kiosk" });
    await context.clearCookies({ name: "bos_kiosk_ui" });
    await page.goto("/manage");
    await page.waitForURL(/\/unlock/);
    expect((await context.cookies()).some((c) => c.name === "bos_kiosk")).toBe(true);
    const api = await page.request.get("/api/messages");
    expect(api.status()).toBe(423);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /unlock/i }).click();
    await page.waitForURL(/\/manage/);
  });

  await test.step("home and the project render in both themes", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((t) => localStorage.setItem("theme", t), theme);
      for (const [name, url] of [["home", "/manage"], ["project", projectUrl]] as const) {
        await page.goto(url);
        await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
        await expect(page.getByRole("main")).toBeVisible();
        await test.info().attach(`${name}-${theme}.png`, { body: await page.screenshot({ fullPage: true, caret: "initial" }), contentType: "image/png" });
      }
    }
  });

  expect(errors, errors.join("\n")).toEqual([]);
});
