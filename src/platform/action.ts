import "server-only";
import { ZodError } from "zod";
import { AppError, isImmutableViolation } from "@/platform/errors";

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fields?: Record<string, string> };

/** Wraps a server action body: expected errors become a message for the person, unexpected ones are logged. */
export async function runAction<T>(fn: () => Promise<T>, okMessage?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message: okMessage };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e; // redirect()/notFound()
    if (e instanceof AppError) return { ok: false, error: e.message, fields: e.fields };
    if (e instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of e.issues) {
        const k = issue.path.join(".");
        if (k && !fields[k]) fields[k] = issue.message;
      }
      return { ok: false, error: "Check the highlighted fields.", fields };
    }
    if (isImmutableViolation(e)) return { ok: false, error: "This record is locked. Corrections are made as new entries." };
    console.error("[action] unexpected error", e);
    return { ok: false, error: "Something went wrong on our side. Try again; if it keeps happening, tell the BOS admin." };
  }
}
