// Damage photos sent with a request. The browser shrinks each photo first
// (src/integrations/photoCompress.js: at most 1280 px, about 150 KB, metadata
// such as GPS location removed), so these limits are only a safety net.
// Photos are kept in a private Supabase Storage bucket and shown in admin
// through /api/admin/requests/<id>/photos/<n>, never by a public address.
export const PHOTO_BUCKET = 'request-photos';
export const PHOTO_LIMITS = Object.freeze({ count: 4, bytes: 400 * 1024 });
const DATA_URL = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;

const isWebp = (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** { error } or { list: [{ type, ext, bytes }] } from the form's photos field. */
export function readPhotos(raw) {
  if (raw == null || (Array.isArray(raw) && !raw.length)) return { list: [] };
  if (!Array.isArray(raw) || raw.length > PHOTO_LIMITS.count)
    return { error: `Add up to ${PHOTO_LIMITS.count} photos.` };
  const list = [];
  for (const item of raw) {
    const match = typeof item === 'string' && item.length < PHOTO_LIMITS.bytes * 1.4 ? DATA_URL.exec(item) : null;
    if (!match) return { error: 'One of the photos could not be read. Remove it and try again.' };
    const bytes = Buffer.from(match[2], 'base64');
    const ext = match[1] === 'jpeg' ? 'jpg' : 'webp';
    if (bytes.length > PHOTO_LIMITS.bytes || !(ext === 'jpg' ? isJpeg(bytes) : isWebp(bytes)))
      return { error: 'One of the photos could not be read. Remove it and try again.' };
    list.push({ type: `image/${match[1]}`, ext, bytes });
  }
  return { list };
}

/** Saves the photos for a request and returns their storage paths (failures are skipped). */
export async function storePhotos(db, requestId, list) {
  const paths = [];
  for (const [i, photo] of list.entries()) {
    const path = `${requestId}/${i + 1}.${photo.ext}`;
    try {
      await db.uploadPhoto(path, photo.bytes, photo.type);
      paths.push(path);
    } catch (error) {
      console.error('[photos] A photo could not be saved', { errorType: error?.name || 'unknown' });
    }
  }
  return paths;
}
