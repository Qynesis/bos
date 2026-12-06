import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { ClientModeGuard } from "./client-mode-guard";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Client mode: a standalone screen shown to customers on a staff device. No workspace chrome, no internal data.
 * Entering it locks the browser (src/proxy.ts + src/platform/kiosk): internal pages need the staff password again.
 */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  await requirePagePermission("clients.create");
  return (
    <div className="min-h-dvh bg-bg">
      <ClientModeGuard />
      {children}
    </div>
  );
}
