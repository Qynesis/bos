import "server-only";
import { AppError } from "@/platform/errors";

export const MAX_ASSET_BYTES = 3.5 * 1024 * 1024;

export type ImageInfo = { mime: "image/png" | "image/jpeg"; width: number; height: number };

/**
 * Reads the real type and pixel size from the file's bytes (never trusts the browser's type). Only PNG and JPEG are
 * accepted because the PDF renderer embeds those two; the uploader converts anything else to PNG first.
 */
export function inspectImage(b: Uint8Array, maxBytes: number = MAX_ASSET_BYTES): ImageInfo {
  if (b.length > maxBytes) throw new AppError(`The image is larger than ${maxBytes / 1024 / 1024} MB. Use a smaller one.`);
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length > 24 && png.every((v, i) => b[i] === v)) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return check({ mime: "image/png", width: dv.getUint32(16), height: dv.getUint32(20) });
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      // Start-of-frame markers carry the size (C0–CF except DHT C4, JPG C8, DAC CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return check({ mime: "image/jpeg", height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] });
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  throw new AppError("Use a PNG or JPEG image.");
}

function check(info: ImageInfo): ImageInfo {
  if (!info.width || !info.height) throw new AppError("This image looks damaged. Export it again and retry.");
  if (info.width > 6000 || info.height > 6000) throw new AppError("The image is too large (over 6000 pixels on a side).");
  return info;
}
