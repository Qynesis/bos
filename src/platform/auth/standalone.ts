// Creates a credential user without the Next.js runtime (seed, scripts). Uses Better Auth's own password hashing
// so the account signs in normally.
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";

export async function createCredentialUserStandalone(db: PrismaClient, input: { email: string; name: string; password: string }) {
  const id = randomUUID();
  const hash = await hashPassword(input.password);
  return db.user.create({
    data: {
      id,
      email: input.email.toLowerCase(),
      name: input.name,
      emailVerified: true,
      accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: hash } },
    },
  });
}
