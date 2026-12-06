import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { __bosPrisma?: PrismaClient };

function create(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

/** Single Prisma client per process (survives dev hot reloads). */
export const db: PrismaClient = globalForPrisma.__bosPrisma ?? create();
if (process.env.NODE_ENV !== "production") globalForPrisma.__bosPrisma = db;

export type Db = PrismaClient;
/** Transaction client type, as passed to db.$transaction(async (tx) => …). */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
