"use client";
import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // Full page load on purpose: the session cookie changed, so start from a clean router cache.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  plugins: [twoFactorClient({ onTwoFactorRedirect: () => window.location.assign("/login/2fa") })],
});
