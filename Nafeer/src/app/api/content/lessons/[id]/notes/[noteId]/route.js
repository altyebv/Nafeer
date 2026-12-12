import { requireContentAccess, ok, err } from '@/lib/api/guard';
import { Lesson } from '@/lib/models/Lesson';
import { updateLessonNote, deleteLessonNote, actOnLessonNote } from '@/lib/api/lessons';
import { ReviewError } from '@/lib/review';
import { readBody } from '@/lib/limits';
import { assertCanEditLessons } from '@/lib/lessonAccess';

// PATCH /api/content/lessons/[id]/notes/[noteId]
// The author's side of a note (docs/review-conversation.md R0).
// Body, one of:
//   { action: 'fix' | 'unfix' }          any contributor who may edit the lesson
//   { action: 'reply', text }            on a review comment
//   { text }                             edit the text — the note's author only
// The reviewer's actions (drop, reopen, escalate) live on the review routes.
export async function PATCH(request, { params }) {
  try {
    const { id: contentId, noteId } = await params;
    const { user } = await requireContentAccess(Lesson, contentId, { write: true });
    const { action, text } = await readBody(request);

    if (action !== undefined) {
      if (!['fix', 'unfix', 'reply'].includes(action)) return err('إجراء غير صالح');
      // The author's side is the lesson's: its owner (or the owner of the
      // platform, or a lead's open intervention), not anyone in the subject
      // (stress resolve-others).
      await assertCanEditLessons(user, [contentId]);
      const note = await actOnLessonNote(contentId, noteId, action, {
        side:  'author',
        actor: { id: user.id, name: user.name || '', role: user.role === 'admin' ? 'admin' : 'contributor' },
        text,
      });
      if (!note) return err('الملاحظة غير موجودة', 404);
      return ok(note);
    }

    if (typeof text !== 'string' || !text.trim()) return err('نص الملاحظة لا يمكن أن يكون فارغاً');
    if (text.trim().length > 1000) return err('الملاحظة طويلة جداً (الحد 1000 حرف)');

    const note = await updateLessonNote(contentId, noteId, { text }, user.id);
    if (!note) return err('الملاحظة غير موجودة', 404);
    return ok(note);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof ReviewError) return err(e.message, e.code === 'NOT_ALLOWED' ? 409 : 400);
    if (e.message === 'FORBIDDEN') return err('لا يمكنك تعديل ملاحظة شخص آخر', 403);
    console.error('[PATCH /api/content/lessons/[id]/notes/[noteId]]', e);
    return err('خطأ في الخادم', 500);
  }
}

// DELETE /api/content/lessons/[id]/notes/[noteId]
// Only the note author or a contributor with role='admin' can delete.
export async function DELETE(request, { params }) {
  try {
    const { user } = await requireContentAccess(Lesson, (await params).id, { write: true });
    const { id: contentId, noteId } = await params;

    await deleteLessonNote(contentId, noteId, user.id, user.role);
    return ok({ deleted: noteId });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e.message === 'FORBIDDEN') return err('لا يمكنك حذف ملاحظة شخص آخر', 403);
    console.error('[DELETE /api/content/lessons/[id]/notes/[noteId]]', e);
    return err('خطأ في الخادم', 500);
  }
}
