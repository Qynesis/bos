import "server-only";
import { db } from "@/platform/db";
import { getObjectBytes } from "@/platform/storage";
import type { DocumentModel } from "./model";
import type { PdfAssets, PdfImage } from "./render/pdf";

// Stored objects never change under a key, so their bytes can be cached for the life of the process.
const bytesCache = new Map<string, Buffer>();
const MAX_CACHE = 64;

async function bytes(key: string): Promise<Buffer | null> {
  const hit = bytesCache.get(key);
  if (hit) return hit;
  try {
    const b = Buffer.from(await getObjectBytes(key));
    if (bytesCache.size >= MAX_CACHE) bytesCache.delete(bytesCache.keys().next().value as string);
    bytesCache.set(key, b);
    return b;
  } catch (e) {
    console.warn("[documents] image missing in storage", key, e instanceof Error ? e.message : e);
    return null;
  }
}

function format(mime: string): "png" | "jpg" | null {
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  return null;
}

/** Collects every image and signatory a model refers to (logo, image blocks, signature slots) and loads them. */
export async function loadAssets(m: DocumentModel): Promise<PdfAssets> {
  const assetIds = new Set<string>();
  const signatoryIds = new Set<string>();
  if (m.header.logo.show && m.header.logo.assetId) assetIds.add(m.header.logo.assetId);
  for (const b of m.blocks) {
    if (b.hidden) continue;
    if (b.type === "image" && b.assetId) assetIds.add(b.assetId);
    if (b.type === "signatures")
      for (const s of b.slots) {
        if (s.imageAssetId) assetIds.add(s.imageAssetId);
        if (s.signatoryId) signatoryIds.add(s.signatoryId);
      }
  }
  const signatories = signatoryIds.size
    ? await db.signatory.findMany({ where: { id: { in: [...signatoryIds] } }, include: { signatureAsset: true } })
    : [];
  for (const s of signatories) if (s.signatureAssetId) assetIds.add(s.signatureAssetId);
  const assets = assetIds.size ? await db.brandAsset.findMany({ where: { id: { in: [...assetIds] } } }) : [];

  const images = new Map<string, PdfImage>();
  await Promise.all(
    assets.map(async (a) => {
      const f = format(a.mime);
      if (!f) return;
      const data = await bytes(a.key);
      if (data) images.set(a.id, { data, format: f, width: a.width, height: a.height });
    }),
  );
  return {
    images,
    signatories: new Map(
      signatories.map((s) => [s.id, { name: s.displayName, title: s.title, image: s.signatureAssetId ? (images.get(s.signatureAssetId) ?? null) : null }]),
    ),
  };
}
