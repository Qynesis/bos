import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** A random URL-safe token and the hash we store (the raw token only ever lives in the link). */
export function newToken(bytes = 32): { token: string; hash: string } {
  const token = randomBytes(bytes).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL ?? "http://localhost:3200").replace(/\/+$/, "");
  return `${base}${path}`;
}
