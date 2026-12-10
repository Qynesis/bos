/**
 * Idempotent seed: safe to run on every deploy. Creates missing defaults; never overwrites what people changed
 * (except the CEO role, which always holds every permission).
 *   pnpm db:seed
 */
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
if (existsSync(".env")) process.loadEnvFile(".env");

const { PrismaPg } = await import("@prisma/adapter-pg");
const { PrismaClient } = await import("../src/generated/prisma/client");
const { ALL_PERMISSIONS, DEFAULT_ROLES } = await import("../src/platform/authz/catalogue");
const { DEFAULT_SEQUENCES } = await import("../src/platform/numbering/defaults");
const { DEFAULT_LEDGER_CATEGORIES } = await import("../src/modules/finance/categories");
const { defaultTemplates } = await import("../src/modules/documents/templates");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const KNOWN_KEY = "authz.distributed_permissions";

async function seedRoles() {
  const knownRow = await db.systemSetting.findUnique({ where: { key: KNOWN_KEY } });
  // First run after this mechanism existed: treat the catalogue as of session 1 as already distributed.
  const known = new Set<string>(
    Array.isArray(knownRow?.value)
      ? (knownRow.value as string[])
      : ALL_PERMISSIONS.filter((k) => !["tickets.view_all", "tickets.routing.manage", "messages.channels.manage"].includes(k)),
  );
  for (const [i, r] of DEFAULT_ROLES.entries()) {
    const perms = r.permissions === "ALL" ? [...ALL_PERMISSIONS] : [...r.permissions];
    const existing = await db.role.findUnique({ where: { key: r.key } });
    if (!existing) {
      await db.role.create({
        data: {
          key: r.key,
          name: r.name,
          description: r.description,
          scope: r.scope,
          isSystem: true,
          locked: Boolean(r.locked),
          sortOrder: i,
          permissions: { create: perms.map((permissionKey) => ({ permissionKey })) },
        },
      });
      console.log(`role ${r.key} created`);
      continue;
    }
    // Built-in roles follow the catalogue's lock and order (the CEO role was locked before the super admin existed).
    const lockChanged = existing.locked !== Boolean(r.locked);
    if (lockChanged || existing.sortOrder !== i) {
      await db.role.update({ where: { id: existing.id }, data: { locked: Boolean(r.locked), sortOrder: i, ...(lockChanged ? { description: r.description } : {}) } });
      if (lockChanged) console.log(`role ${r.key}: ${r.locked ? "locked" : "unlocked"}`);
    }
    if (r.locked) {
      // Super admin: always every permission (new catalogue keys included).
      await db.rolePermission.deleteMany({ where: { roleId: existing.id } });
      await db.rolePermission.createMany({ data: perms.map((permissionKey) => ({ roleId: existing.id, permissionKey })) });
    } else {
      // Permissions added to the catalogue since the last seed go to the roles whose defaults include them.
      // Keys distributed before are left alone, so an admin's removal of a permission from a role sticks.
      const fresh = perms.filter((k) => !known.has(k));
      if (fresh.length) {
        await db.rolePermission.createMany({ data: fresh.map((permissionKey) => ({ roleId: existing.id, permissionKey })), skipDuplicates: true });
        console.log(`role ${r.key}: added ${fresh.join(", ")}`);
      }
    }
  }
  await db.systemSetting.upsert({
    where: { key: KNOWN_KEY },
    create: { key: KNOWN_KEY, value: [...ALL_PERMISSIONS] },
    update: { value: [...ALL_PERMISSIONS] },
  });
}

async function seedBasics() {
  for (const s of DEFAULT_SEQUENCES) {
    await db.sequence.upsert({ where: { key: s.key }, create: { key: s.key, format: s.format, padding: s.padding, nextValue: s.nextValue }, update: {} });
  }
  for (const [i, c] of DEFAULT_LEDGER_CATEGORIES.entries()) {
    await db.ledgerCategory.upsert({ where: { key: c.key }, create: { key: c.key, name: c.name, direction: c.direction, sortOrder: i }, update: {} });
  }
  for (const name of ["Management", "Engineering", "Design", "Sales", "Operations", "Finance", "HR"]) {
    await db.department.upsert({ where: { name }, create: { name }, update: {} });
  }
  for (const name of ["CEO", "Project Manager", "Team Lead", "Software Engineer", "Frontend Developer", "Backend Developer", "UI/UX Designer", "QA Engineer", "HR Executive", "Accounts Officer", "Business Development Executive", "Intern"]) {
    await db.designation.upsert({ where: { name }, create: { name }, update: {} });
  }
  await db.companySettings.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      name: "Qynesis",
      tagline: "Software Development & AI Solutions",
      email: "hello@qynesis.com",
      phone: "+8801857589709",
      website: "qynesis.com",
      defaultCurrency: "BDT",
      timezone: "Asia/Dhaka",
      features: { messaging: true, tickets: true, dailyReports: true },
    },
    update: {},
  });
  const general = await db.channel.findFirst({ where: { kind: "GENERAL" } });
  if (!general) await db.channel.create({ data: { kind: "GENERAL", name: "Company", description: "Everyone at Qynesis." } });
  // Databases seeded before the channel was renamed.
  else if (general.name === "General") await db.channel.update({ where: { id: general.id }, data: { name: "Company", description: general.description ?? "Everyone at Qynesis." } });
}

async function seedLogo(): Promise<string | null> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  if (settings?.logoAssetId) return settings.logoAssetId;
  if (!process.env.S3_ACCESS_KEY_ID) {
    console.warn("S3 not configured: skipping logo upload");
    return null;
  }
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
  });
  const bytes = readFileSync("prisma/seed-assets/qynesis-logo.png");
  const key = `brand/logo/qynesis-${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.png`;
  await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET ?? "bos-dev", Key: key, Body: bytes, ContentType: "image/png" }));
  const asset = await db.brandAsset.upsert({
    where: { key },
    create: { kind: "LOGO", name: "Qynesis logo", key, mime: "image/png", width: 310, height: 229, createdById: "system" },
    update: {},
  });
  await db.companySettings.update({ where: { id: 1 }, data: { logoAssetId: asset.id } });
  console.log("logo uploaded");
  return asset.id;
}

async function seedTemplates(logoAssetId: string | null) {
  const settings = await db.companySettings.findUniqueOrThrow({ where: { id: 1 } });
  for (const t of defaultTemplates({ logoAssetId, company: settings })) {
    const exists = await db.docTemplate.findFirst({ where: { kind: t.kind, isDefault: true } });
    if (!exists) {
      await db.docTemplate.create({ data: { kind: t.kind, name: t.name, model: t.model as object, isDefault: true } });
      console.log(`template ${t.name} created`);
    }
  }
}

/** The first super admin, who then makes someone CEO from People → Access. Only while no super admin exists. */
async function seedSuperAdmin() {
  const email = process.env.SEED_SUPERADMIN_EMAIL?.toLowerCase();
  if (!email) return;
  const ownerRole = await db.role.findUniqueOrThrow({ where: { key: "superadmin" } });
  if (await db.roleAssignment.findFirst({ where: { roleId: ownerRole.id } })) return; // a super admin already exists
  const name = process.env.SEED_SUPERADMIN_NAME ?? "Super admin";
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  if (!password || password.length < 10) throw new Error("SEED_SUPERADMIN_PASSWORD (10+ characters) is required to create the first super admin.");
  const { isLocalUrl, publicSecrets } = await import("../src/platform/env-schema");
  if (process.env.NODE_ENV === "production" && !isLocalUrl(process.env.APP_URL) && publicSecrets({ SEED_SUPERADMIN_PASSWORD: password }).length) {
    throw new Error("SEED_SUPERADMIN_PASSWORD is the development password committed to the repository. Set a new one in .env.production.");
  }
  const { createCredentialUserStandalone } = await import("../src/platform/auth/standalone");
  let user = await db.user.findUnique({ where: { email } });
  if (!user) user = await createCredentialUserStandalone(db, { email, name, password });
  // No staff record: the super admin stays out of People, pickers and teams, and is hidden from everyone else.
  await db.roleAssignment.create({ data: { userId: user.id, roleId: ownerRole.id, assignedById: "system" } });
  await db.auditLog.create({ data: { action: "seed.superadmin", entity: "user", entityId: user.id, summary: `First super admin account created for ${email}` } });
  console.log(`Super admin ${email} created — change the password after the first sign-in.`);
}

try {
  await seedRoles();
  await seedBasics();
  const logo = await seedLogo();
  await seedTemplates(logo);
  await seedSuperAdmin();
  console.log("seed done");
} finally {
  await db.$disconnect();
}
