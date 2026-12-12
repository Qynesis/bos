import "server-only";
import { randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client, HeadObjectCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AppError } from "@/platform/errors";

let client: S3Client | undefined;

function s3(): S3Client {
  if (client) return client;
  if (!process.env.S3_ENDPOINT && !process.env.S3_ACCESS_KEY_ID) {
    throw new AppError("File storage is not set up (S3 settings missing).", "CONFLICT");
  }
  client = new S3Client({
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
  });
  return client;
}

export const bucket = () => process.env.S3_BUCKET ?? "bos-dev";

export const UPLOAD_LIMITS = {
  image: { maxBytes: 5 * 1024 * 1024, mimes: ["image/png", "image/jpeg", "image/webp"] },
  document: {
    maxBytes: 25 * 1024 * 1024,
    mimes: [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
      "application/zip",
    ],
  },
} as const;

export type UploadKind = keyof typeof UPLOAD_LIMITS;

export function newKey(prefix: string, filename: string): string {
  const ext = filename.includes(".") ? filename.slice(filename.lastIndexOf(".")).toLowerCase().replace(/[^.a-z0-9]/g, "") : "";
  return `${prefix.replace(/\/+$/, "")}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}${ext}`;
}

export function assertUploadAllowed(kind: UploadKind, mime: string, size: number) {
  const rule = UPLOAD_LIMITS[kind];
  if (!(rule.mimes as readonly string[]).includes(mime)) throw new AppError(`This file type (${mime || "unknown"}) is not allowed here.`);
  if (size > rule.maxBytes) throw new AppError(`The file is larger than ${Math.round(rule.maxBytes / 1024 / 1024)} MB.`);
}

export async function presignPut(key: string, mime: string, size: number): Promise<string> {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: mime, ContentLength: size }), {
    expiresIn: 300,
  });
}

export async function presignGet(key: string, opts: { filename?: string; inline?: boolean; expiresIn?: number } = {}): Promise<string> {
  const disposition = opts.filename
    ? `${opts.inline ? "inline" : "attachment"}; filename="${opts.filename.replace(/"/g, "")}"`
    : undefined;
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentDisposition: disposition }), {
    expiresIn: opts.expiresIn ?? 600,
  });
}

export async function putObject(key: string, body: Uint8Array | Buffer, mime: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: mime }));
}

/** The object as a stream, for routes that hand a file to the browser without loading it all into memory. */
export async function getObjectStream(key: string): Promise<{ body: ReadableStream; size?: number; mime?: string }> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!res.Body) throw new AppError("File not found in storage.", "NOT_FOUND");
  return { body: res.Body.transformToWebStream(), size: res.ContentLength, mime: res.ContentType };
}

export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!res.Body) throw new AppError("File not found in storage.", "NOT_FOUND");
  return res.Body.transformToByteArray();
}

export async function objectExists(key: string): Promise<{ size: number; mime?: string } | null> {
  try {
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: Number(r.ContentLength ?? 0), mime: r.ContentType };
  } catch {
    return null;
  }
}

/** Confirms the bucket exists and the credentials work (Settings → System). */
export async function checkStorage(): Promise<{ ok: boolean; error?: string }> {
  try {
    await s3().send(new HeadBucketCommand({ Bucket: bucket() }), { abortSignal: AbortSignal.timeout(5000) });
    return { ok: true };
  } catch (e) {
    const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: name === "NotFound" ? `Bucket "${bucket()}" doesn't exist.` : msg || name || "Storage didn't answer." };
  }
}
