"use server";
import { runAction } from "@/platform/action";
import { submitLinkIntake } from "@/modules/clients/service";

export async function submitPublicIntake(token: string, values: Record<string, string>) {
  return runAction(async () => {
    await submitLinkIntake(token, values as never);
    return null;
  });
}
