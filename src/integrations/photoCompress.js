// Shrinks a damage photo in the browser before it's sent, so it uploads fast on
// mobile data and takes little storage: at most 1280 px on the long side, WebP
// (JPEG where WebP can't be made), stepping quality and size down until it's
// about 150 KB or less. Redrawing on a canvas also drops the photo's metadata,
// such as the GPS location phones save in it.
export const PHOTO_MAX_COUNT = 4;
const MAX_SIDE = 1280;
const TARGET_BYTES = 150 * 1024;
const HARD_LIMIT = 380 * 1024; // the server refuses anything over 400 KB

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fall back to an <img> (older Safari).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** { dataUrl, bytes, width, height, type } or throws an Error with a friendly message. */
export async function compressPhoto(file) {
  if (!file || !/^image\//.test(file.type || 'image/'))
    throw new Error('That file isn’t a photo. Choose a JPG, PNG or HEIC picture.');
  let image;
  try {
    image = await decode(file);
  } catch {
    throw new Error('That photo couldn’t be opened. Try a JPG or PNG, or take the photo again.');
  }
  const w0 = image.width || image.naturalWidth;
  const h0 = image.height || image.naturalHeight;
  let side = Math.min(MAX_SIDE, Math.max(w0, h0));
  let quality = 0.72;
  let blob = null;
  let width = 0;
  let height = 0;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const scale = side / Math.max(w0, h0);
    width = Math.max(1, Math.round(w0 * scale));
    height = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNGs get a white background, not black
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    blob = await toBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= TARGET_BYTES) break;
    // Lower the quality first, then the size.
    if (quality > 0.5) quality = Math.round((quality - 0.1) * 100) / 100;
    else side = Math.round(side * 0.8);
  }
  image.close?.();
  if (!blob || blob.size > HARD_LIMIT) throw new Error('That photo is too large to send. Try a different one.');
  return { dataUrl: await toDataUrl(blob), bytes: blob.size, width, height, type: blob.type };
}

export const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
