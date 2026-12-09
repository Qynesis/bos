import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Brings bos_test up to the current migrations before any test runs. */
export default function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.DATABASE_TEST_URL;
  if (!url) throw new Error("DATABASE_TEST_URL is not set: integration tests need the bos_test database.");
  if (!/\/bos_test(\?|$)/.test(url)) throw new Error("DATABASE_TEST_URL must point at a database named bos_test; these tests wipe it.");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
