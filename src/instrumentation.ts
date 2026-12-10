import type { Instrumentation } from "next";

/**
 * Runs once when the server starts. Checks the settings so a broken deployment fails at boot with a clear message
 * instead of on the first request, and lists settings that are legal but wrong for production.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { envSchema, configProblems, isLocalUrl, publicSecrets, PUBLIC_SECRET_MESSAGE } = await import("./platform/env-schema");
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    console.error(`[startup] Missing or invalid settings: ${keys}. Fix .env and restart.`);
    throw new Error(`Invalid settings: ${keys}`);
  }
  // A live deployment on once-committed development secrets would let anyone with an old clone forge sessions.
  const leaked = process.env.NODE_ENV === "production" && !isLocalUrl(process.env.APP_URL) ? publicSecrets(process.env) : [];
  if (leaked.length) {
    console.error(`[startup] ${leaked.join(", ")}: ${PUBLIC_SECRET_MESSAGE}`);
    throw new Error(`Public development secrets in production: ${leaked.join(", ")}`);
  }
  for (const p of configProblems(parsed.data, process.env.NODE_ENV === "production")) {
    console[p.level === "error" ? "error" : "warn"](`[startup] ${p.key}: ${p.message}`);
  }
}

/** One structured line per unexpected server error; `digest` matches the reference people see on the error page. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const e = error as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      at: new Date().toISOString(),
      digest: e.digest,
      message: e.message,
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
      kind: context.routeType,
      stack: e.stack?.split("\n").slice(0, 8).join("\n"),
    }),
  );
};
