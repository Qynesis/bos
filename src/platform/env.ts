import "server-only";
import { envSchema, type Env } from "./env-schema";

export type { Env } from "./env-schema";

let cached: Env | undefined;

/** Validated server environment. Throws on first use when required settings are missing. */
export function env(): Env {
  if (!cached) cached = envSchema.parse(process.env);
  return cached;
}
