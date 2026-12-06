"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { submitStaffIntake } from "@/modules/clients/service";

/** Returns nothing internal: the client is looking at the screen. */
export async function submitClientModeIntake(values: Record<string, string>, clientId: string | null) {
  const actor = await requireActor();
  return runAction(async () => {
    await submitStaffIntake(actor, values as never, clientId);
    return null;
  });
}
