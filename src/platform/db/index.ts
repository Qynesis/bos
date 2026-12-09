import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { __bosPrisma?: PrismaClient };

/** Postgres refused the value's syntax for the column type, e.g. "abc" for a uuid id taken from the address bar. */
export function isMalformedInput(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { code?: string; meta?: { driverAdapterError?: { cause?: { originalCode?: string } } } };
  return err.code === "P2007" && err.meta?.driverAdapterError?.cause?.originalCode === "22P02";
}

function create(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  // A lookup by an id that can't exist (a mistyped or truncated link) finds nothing, like any other unknown id,
  // so every page and route answers "not found" instead of a server error.
  const lenient = <T>(empty: T) =>
    async ({ args, query }: { args: unknown; query: (args: unknown) => Promise<unknown> }) => {
      try {
        return await query(args);
      } catch (e) {
        if (isMalformedInput(e)) return empty;
        throw e;
      }
    };
  const client = new PrismaClient({ adapter }).$extends({
    name: "malformed-ids-find-nothing",
    query: { $allModels: { findUnique: lenient(null), findFirst: lenient(null), findMany: lenient([]), count: lenient(0) } },
  });
  // The extension changes no types; keep the plain client type everywhere.
  return client as unknown as PrismaClient;
}

/** Single Prisma client per process (survives dev hot reloads). */
export const db: PrismaClient = globalForPrisma.__bosPrisma ?? create();
if (process.env.NODE_ENV !== "production") globalForPrisma.__bosPrisma = db;

export type Db = PrismaClient;
/** Transaction client type, as passed to db.$transaction(async (tx) => …). */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
