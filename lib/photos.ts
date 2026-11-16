import 'server-only';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/env';

export const PHOTO_BUCKET = 'menu-photos';
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // keep under hosting request limits (Netlify ~6 MB)

/** Public URL for a stored photo path (bucket is public; paths are random and unguessable). */
export function photoUrl(path: string): string {
  return `${serverEnv().SUPABASE_URL}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
}

/** Detects the real file type from its first bytes; the name and declared type are not trusted. */
export function sniffImageType(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b))
    return 'png';
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  )
    return 'webp';
  return null;
}

export interface ProcessedPhoto {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

export type PhotoCheck = { ok: true; bytes: Uint8Array } | { ok: false; message: string };

export async function checkUpload(file: FormDataEntryValue | null): Promise<PhotoCheck> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose a photo to upload.' };
  if (file.size > MAX_UPLOAD_BYTES)
    return { ok: false, message: 'That photo is larger than 4 MB. Please use a smaller one.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sniffImageType(bytes)) return { ok: false, message: 'Only JPEG, PNG or WebP photos can be uploaded.' };
  return { ok: true, bytes };
}

/**
 * Re-encodes the photo: honours camera rotation, limits size for phones, and outputs WebP.
 * Re-encoding discards all embedded metadata (EXIF, including any GPS location).
 * Meal photos are cropped to 4:3 landscape (decision A-28), keeping the most interesting
 * region in frame (sharp's "attention" strategy) rather than a blind centre crop.
 */
export async function processPhoto(bytes: Uint8Array, opts: { landscape?: boolean } = {}): Promise<ProcessedPhoto> {
  const base = sharp(bytes, { failOn: 'error', limitInputPixels: 50_000_000 }).rotate();
  const fit = (w: number, h: number) =>
    opts.landscape
      ? { width: w, height: Math.round((w * 3) / 4), fit: 'cover' as const, position: sharp.strategy.attention }
      : { width: w, height: h, fit: 'inside' as const, withoutEnlargement: true };
  const { data: full, info } = await base
    .clone()
    .resize(fit(1600, 1600))
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  const thumb = await base.clone().resize(fit(640, 640)).webp({ quality: 75 }).toBuffer();
  return { full, thumb, width: info.width, height: info.height };
}

/** Uploads both sizes as the signed-in Administrator; Storage policy enforces the role again. */
export async function storePhoto(
  db: SupabaseClient,
  folder: 'meals' | 'gallery' | 'products',
  photo: ProcessedPhoto,
): Promise<{ ok: true; imagePath: string; thumbPath: string } | { ok: false }> {
  const id = randomUUID();
  const imagePath = `${folder}/${id}.webp`;
  const thumbPath = `${folder}/${id}-thumb.webp`;
  const opts = { contentType: 'image/webp', upsert: false, cacheControl: '31536000' };
  const a = await db.storage.from(PHOTO_BUCKET).upload(imagePath, photo.full, opts);
  if (a.error) return { ok: false };
  const b = await db.storage.from(PHOTO_BUCKET).upload(thumbPath, photo.thumb, opts);
  if (b.error) return { ok: false };
  return { ok: true, imagePath, thumbPath };
}
