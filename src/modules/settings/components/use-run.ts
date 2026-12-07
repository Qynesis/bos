"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/platform/action";

/** Runs a server action from a menu item: toast either way, refresh on success. */
export function useRunAction() {
  const router = useRouter();
  return async function run<T>(fn: () => Promise<ActionResult<T>>, onSuccess?: (d: T) => void) {
    const res = await fn();
    if (res.ok) {
      if (res.message) toast.success(res.message);
      router.refresh();
      onSuccess?.(res.data);
    } else toast.error(res.error);
  };
}
