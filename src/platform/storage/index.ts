import "server-only";
import { randomUUID } from "node:crypto";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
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

const PART_BYTES = 8 * 1024 * 1024;

/**
 * Stores a file of any size as it arrives, keeping at most one part (8 MB) in memory. Stops and leaves nothing behind
 * when the body is longer than `maxBytes` or the connection drops. Returns the number of bytes stored.
 */
export async function putObjectStream(key: string, body: ReadableStream<Uint8Array>, mime: string, maxBytes: number): Promise<number> {
  const reader = body.getReader();
  let chunks: Uint8Array[] = [];
  let held = 0;
  let total = 0;
  let uploadId: string | undefined;
  const parts: { ETag?: string; PartNumber: number }[] = [];
  const take = () => {
    const part = Buffer.concat(chunks);
    chunks = [];
    held = 0;
    return part;
  };
  const sendPart = async () => {
    uploadId ??= (await s3().send(new CreateMultipartUploadCommand({ Bucket: bucket(), Key: key, ContentType: mime }))).UploadId;
    const PartNumber = parts.length + 1;
    const res = await s3().send(new UploadPartCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, PartNumber, Body: take() }));
    parts.push({ ETag: res.ETag, PartNumber });
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new AppError(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
      chunks.push(value);
      held += value.byteLength;
      if (held >= PART_BYTES) await sendPart();
    }
    if (!total) throw new AppError("The file is empty.");
    if (!uploadId) await putObject(key, take(), mime);
    else {
      if (held) await sendPart();
      await s3().send(new CompleteMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }));
    }
    return total;
  } catch (e) {
    await reader.cancel().catch(() => {});
    if (uploadId) await s3().send(new AbortMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId })).catch(() => {});
    throw e;
  }
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

/** The object as a stream, for routes that hand a file to the browser without loading it all into memory. `range` is an HTTP Range ("bytes=0-99"). */
export async function getObjectStream(key: string, range?: string): Promise<{ body: ReadableStream; size?: number; mime?: string }> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: range }));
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
