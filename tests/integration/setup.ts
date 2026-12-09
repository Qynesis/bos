import { existsSync } from "node:fs";

// Point the app's Prisma client at bos_test before any module creates it.
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.DATABASE_URL = process.env.DATABASE_TEST_URL;
delete (globalThis as { __bosPrisma?: unknown }).__bosPrisma;
