import { NextResponse } from 'next/server';
import { connectDB }      from '@/lib/db';
import { Media }          from '@/lib/models/Media';
import { Lesson }         from '@/lib/models/Lesson';
import { requireContributor } from '@/lib/api/guard';
import { leadCan }        from '@/lib/leads';
import { deleteMedia }    from '@/lib/supabase';
import { storeImage, UploadError } from '@/lib/mediaUpload';

const fail = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });
const send = (doc) => {
  const { _id, ...rest } = doc.toObject ? doc.toObject() : doc;
  return NextResponse.json({ ok: true, data: { id: _id.toString(), ...rest } });
};

// Who is asking, and what they may do with this picture.
async function load(params, { write = true } = {}) {
  let user;
  try {
    user = await requireContributor({ write });
  } catch (e) {
    if (e instanceof Response) return { error: e };
    throw e;
  }
  const { id } = await params;
  if (!id) return { error: fail('المعرّف مطلوب') };
  await connectDB();
  const media = await Media.findOne({ contentId: id });
  if (!media) return { error: fail('الصورة غير موجودة', 404) };
  const isAdmin = user.role === 'admin';
  return {
    user, media, isAdmin,
    isOwner: media.uploadedBy === user.id,
    // The owner, or a lead of the picture's subject who reviews (docs/team-leads.md).
    isReviewer: isAdmin || leadCan(user, 'canReview', media.subjectId),
  };
}

const REASON_MIN = 3;

// ─── PATCH /api/media/[id] ────────────────────────────────────────────────────
// JSON { action }:
//   accept                 — a lead puts a waiting request in the library
//   reject { reason }      — a lead turns it down; the reason reaches the sender
//   edit { title, alt, lessonContentId, note, resend } — the sender fixes their
//       request (resend: a rejected one goes back to the lead); a lead or the
//       owner corrects the name or alt text of any picture in the subject
export async function PATCH(request, { params }) {
  const ctx = await load(params);
  if (ctx.error) return ctx.error;
  const { user, media, isAdmin, isOwner, isReviewer } = ctx;

  let body;
  try { body = await request.json(); } catch { return fail('بيانات الطلب غير صالحة'); }
  const action = body?.action;

  if (action === 'accept' || action === 'reject') {
    if (!isReviewer) return fail('مراجعة الطلبات لقائد المادة', 403);
    if (media.status !== 'pending') return fail('هذا الطلب لم يعد بانتظار المراجعة', 409);
    // Four eyes, as for lessons: a lead's own request is decided by someone else.
    if (isOwner && !isAdmin) return fail('طلبك يراجعه قائد آخر أو المشرف', 403);
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (action === 'reject' && reason.length < REASON_MIN) return fail('اكتب سبب الرفض: يصل لصاحب الطلب');
    media.status = action === 'accept' ? 'approved' : 'rejected';
    media.review = { by: user.id, byName: user.name || (isAdmin ? 'المشرف' : ''), at: new Date(), reason: action === 'reject' ? reason : '' };
    await media.save();
    return send(media);
  }

  if (action === 'edit') {
    const mayEditRequest = isOwner && media.status !== 'approved';
    if (!mayEditRequest && !isReviewer && !isOwner) return fail('لا يمكنك تعديل هذه الصورة', 403);
    const str = (v, max) => String(v ?? '').trim().slice(0, max);
    if (body.title !== undefined) media.title = str(body.title, 120);
    if (body.alt !== undefined) {
      const alt = str(body.alt, 500);
      if (!alt && media.status !== 'approved') return fail('النص البديل مطلوب');
      media.alt = alt;
    }
    if (mayEditRequest) {
      if (body.note !== undefined) media.note = str(body.note, 500);
      if (body.lessonContentId !== undefined) {
        const lessonContentId = str(body.lessonContentId, 80) || null;
        if (lessonContentId && !(await Lesson.exists({ contentId: lessonContentId, subjectId: media.subjectId }))) {
          return fail('الدرس ليس من مادتك');
        }
        media.lessonContentId = lessonContentId;
      }
      if (body.resend && media.status === 'rejected') {
        media.status = 'pending';
        media.submittedAt = new Date();
        media.review = null;
      }
    }
    await media.save();
    return send(media);
  }

  return fail('إجراء غير معروف');
}

// ─── PUT /api/media/[id] ──────────────────────────────────────────────────────
// multipart: the sender replaces the file of their waiting or rejected request
// (fields as PATCH edit; a rejected request goes back to the lead). The old
// file is removed from storage once the new one is in.
export async function PUT(request, { params }) {
  const ctx = await load(params);
  if (ctx.error) return ctx.error;
  const { media, isOwner } = ctx;
  if (!isOwner || media.status === 'approved') return fail('تُبدَّل صورة الطلب قبل قبوله فقط، ومن صاحبه', 403);

  let formData;
  try { formData = await request.formData(); } catch { return fail('بيانات الطلب غير صالحة'); }
  const text = (key, max) => String(formData.get(key) ?? '').trim().slice(0, max);

  const alt = text('alt', 500);
  if (!alt) return fail('النص البديل مطلوب');
  const lessonContentId = text('lessonContentId', 80) || null;
  if (lessonContentId && !(await Lesson.exists({ contentId: lessonContentId, subjectId: media.subjectId }))) {
    return fail('الدرس ليس من مادتك');
  }

  let stored;
  try {
    stored = await storeImage(formData.get('file'), media.subjectId, media.contentId);
  } catch (e) {
    if (e instanceof UploadError) return fail(e.message, e.status);
    throw e;
  }
  const oldPath = media.path;
  Object.assign(media, {
    filename: stored.filename, path: stored.path, url: stored.url, mimeType: stored.mimeType,
    size: stored.size, originalSize: stored.originalSize, type: stored.type,
    alt, title: text('title', 120), note: text('note', 500), lessonContentId,
    status: 'pending', submittedAt: new Date(), review: null,
  });
  await media.save();
  deleteMedia(oldPath).catch((e) => console.error('[PUT /api/media] old file not removed:', e));
  return send(media);
}

// ─── DELETE /api/media/[id] ───────────────────────────────────────────────────
// The owner deletes any picture; a sender withdraws their own request while it
// is not in the library. The file goes first: if that fails the record stays so
// it can be retried (orphaned storage is worse than a stale record).
export async function DELETE(request, { params }) {
  const ctx = await load(params);
  if (ctx.error) return ctx.error;
  const { media, isAdmin, isOwner } = ctx;
  if (!isAdmin && !(isOwner && media.status !== 'approved')) {
    return fail('حذف الوسائط متاح للمشرفين فقط', 403);
  }

  try {
    await deleteMedia(media.path);
  } catch (e) {
    console.error('[DELETE /api/media] Supabase delete error:', e);
    return fail('فشل حذف الملف من التخزين السحابي', 500);
  }
  await Media.deleteOne({ contentId: media.contentId });
  return NextResponse.json({ ok: true, data: { contentId: media.contentId } });
}
