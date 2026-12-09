import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { db } from "@/platform/db";
import { queueMail, actionEmail } from "@/platform/mail";
import { dispatchSoon } from "@/platform/events/outbox";
import { createCredentialUserStandalone } from "./standalone";

const appUrl = (process.env.APP_URL ?? "http://localhost:3200").replace(/\/+$/, "");

export const auth = betterAuth({
  appName: "Qynesis BOS",
  baseURL: process.env.BETTER_AUTH_URL ?? appUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [appUrl],
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Invite-only: accounts are created when an invitation is accepted (modules/employees/invitations.ts).
    disableSignUp: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      // Queued, so a mail relay hiccup means a retry rather than a reset link that never arrives.
      await queueMail(db, {
        to: user.email,
        subject: "Reset your Qynesis BOS password",
        html: actionEmail({
          intro: `Someone asked to reset the password for ${user.email}. If it was you, choose a new one.`,
          action: { label: "Choose a new password", url },
          outro: "The link works for one hour. If you did not ask for this, ignore this email.",
        }),
      });
      dispatchSoon();
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 60 },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 8 },
      // Reset emails and second-step codes are the guessable / spammable endpoints.
      "/request-password-reset": { window: 15 * 60, max: 5 },
      "/forget-password": { window: 15 * 60, max: 5 },
      "/reset-password": { window: 15 * 60, max: 10 },
      "/two-factor/verify-totp": { window: 5 * 60, max: 10 },
      "/two-factor/verify-backup-code": { window: 5 * 60, max: 10 },
      "/change-password": { window: 15 * 60, max: 10 },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await db.user.findUnique({ where: { id: session.userId }, select: { disabledAt: true } });
          if (!user || user.disabledAt) {
            throw new APIError("FORBIDDEN", { message: "This account is turned off. Ask HR to turn it back on." });
          }
          return { data: session };
        },
      },
    },
  },
  plugins: [twoFactor({ issuer: "Qynesis BOS" }), nextCookies()],
});

export type Auth = typeof auth;

/** Creates a user with an email + password credential (invite acceptance). Bypasses disableSignUp on purpose. */
export async function createCredentialUser(input: { email: string; name: string; password: string }) {
  return createCredentialUserStandalone(db, input);
}
