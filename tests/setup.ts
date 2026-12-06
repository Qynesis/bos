import { existsSync } from "node:fs";
import { vi } from "vitest";

// "server-only" throws outside the React Server Components build; unit tests import server modules directly.
vi.mock("server-only", () => ({}));

if (existsSync(".env") && !process.env.DATABASE_URL) process.loadEnvFile(".env");
