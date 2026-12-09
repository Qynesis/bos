import { randomUUID } from "node:crypto";
import { db } from "@/platform/db";

/** Empties every table in bos_test (TRUNCATE skips the append-only row triggers by design). */
export async function wipe() {
  const [{ current_database }] = await db.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (current_database !== "bos_test") throw new Error(`Refusing to wipe ${current_database}: integration tests only run on bos_test.`);
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

export async function makeUser(name = "Test person") {
  const id = randomUUID();
  return db.user.create({ data: { id, name, email: `${id}@test.invalid` } });
}

let n = 0;
export async function makeProject(code?: string) {
  n++;
  const client = await db.client.create({ data: { code: `C-T${n}-${randomUUID().slice(0, 6)}`, kind: "ORGANIZATION", name: `Client ${n}` } });
  return db.project.create({ data: { code: code ?? `P-T${n}-${randomUUID().slice(0, 6)}`, name: `Project ${n}`, clientId: client.id } });
}
