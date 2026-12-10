import { randomUUID } from 'crypto';
import { uploadMedia } from '@/lib/supabase';
import { optimizeImage, getOptimizedExtension } from '@/lib/imageOptimizer';
import { MAX_UPLOAD_BYTES, UPLOAD_LIMIT_LABEL } from '@/lib/uploadLimits';

// ─── storeImage ───────────────────────────────────────────────────────────────
// Checks, optimises and stores one uploaded image; returns the fields a Media
// record needs. Shared by the owner's upload, a contributor's request and a
// request sent again with a new file (UI pass U6), so all three apply the same
// limits. Throws { status, error } for the route to answer with.

export class UploadError extends Error {
  constructor(error, status = 400) { super(error); this.status = status; }
}

export function inferMediaType(mimeType) {
  if (mimeType === 'image/gif') return 'GIF';
  if (mimeType?.startsWith('image/')) return 'IMAGE';
  return null;
}

export function sanitiseFilename(name) {
  return name.replace(/[^a-zA-Z0-9.\-_؀-ۿ ]/g, '_').trim().slice(0, 120);
}

export async function storeImage(file, subjectId, contentId = randomUUID()) {
  if (!file || typeof file === 'string') throw new UploadError('الملف مطلوب');
  const mediaType = inferMediaType(file.type);
  if (!mediaType) throw new UploadError('نوع الملف غير مدعوم. المقبول: JPEG، PNG، GIF، WebP، SVG');
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError(`حجم الملف يتجاوز ${UPLOAD_LIMIT_LABEL}`);

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const { buffer, mimeType, originalSize, optimizedSize, skipped } = await optimizeImage(rawBuffer, file.type, 'content');
  if (!skipped) {
    console.log(`[media upload] optimized ${file.name}: ${(originalSize / 1024).toFixed(1)}KB → ${(optimizedSize / 1024).toFixed(1)}KB`);
  }

  const extension = getOptimizedExtension(file.type, mimeType);
  // A new path per file, so a replaced picture is never served from a cache.
  const path = `${subjectId}/${contentId}-${Date.now().toString(36)}.${extension}`;
  let url;
  try {
    url = await uploadMedia(path, buffer, mimeType);
  } catch (e) {
    console.error('[storeImage] Supabase upload error:', e);
    throw new UploadError('فشل رفع الملف إلى التخزين السحابي', 500);
  }

  return {
    contentId,
    filename: sanitiseFilename(file.name || `media.${extension}`),
    path, url, mimeType,
    size: optimizedSize,
    originalSize,
    type: mediaType,
  };
}
