import { execSync } from "node:child_process";
import pg from "pg";

/** Fresh bos_test for the golden path: wipe, migrate, seed (roles, numbering, categories, templates, first super admin). */
export default async function setup() {
  const url = process.env.DATABASE_TEST_URL;
  if (!url || !/\/bos_test(\?|$)/.test(url)) throw new Error("DATABASE_TEST_URL must point at bos_test; the end-to-end tests wipe it.");
  const env = { ...process.env, DATABASE_URL: url, S3_BUCKET: process.env.S3_TEST_BUCKET ?? "bos-test" };
  execSync("npx prisma migrate deploy", { stdio: "inherit", env });

  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const { rows } = await c.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
    if (rows.length) await c.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  } finally {
    await c.end();
  }
  execSync("pnpm -s db:seed", { stdio: "inherit", env });
}
