import { after } from 'next/server';
import { requireLeadOfContent, ok, err } from '@/lib/api/guard';
import { Lesson } from '@/lib/models/Lesson';
import { actOnLessonNote } from '@/lib/api/lessons';
import { ReviewError } from '@/lib/review';
import { isOwnWork } from '@/lib/credits';
import { recordAudit } from '@/lib/audit';
import { readBody } from '@/lib/limits';

// ─── PATCH /api/lead/review/[contentId]/notes/[noteId] ────────────────────────
// The reviewer's side of a review comment (docs/review-conversation.md R0):
//   { action: 'reply', text } | { action: 'drop' | 'reopen' | 'escalate' }
// For a lead of the lesson's subject who may review, never on their own work.
// Dropping and escalating go to the audit log.
const ACTIONS = ['reply', 'drop', 'reopen', 'escalate'];

export async function PATCH(request, { params }) {
  try {
    const { contentId, noteId } = await params;
    const { user, doc } = await requireLeadOfContent(Lesson, contentId, 'canReview');
    const isAdmin = user.role === 'admin';
    if (!isAdmin && isOwnWork(doc, user.id)) {
      return err('لا تراجع عملك بنفسك — يراجعه القائد الآخر أو المؤسس', 403);
    }

    const { action, text } = await readBody(request);
    if (!ACTIONS.includes(action)) return err('إجراء غير صالح');

    const actor = isAdmin
      ? { id: user.id, name: user.name, role: 'admin' }
      : { id: user.id, name: user.name || 'قائد الفريق', role: 'lead' };
    const note = await actOnLessonNote(contentId, noteId, action, {
      side: isAdmin ? 'owner' : 'reviewer', actor, text,
    });
    if (!note) return err('الملاحظة غير موجودة', 404);

    if (!isAdmin && (action === 'drop' || action === 'escalate')) {
      after(() => recordAudit({ id: user.id, name: actor.name, kind: 'lead' }, {
        action:    `note.${action}`,
        subjectId: doc.subjectId,
        target:    { kind: 'lesson', id: contentId, label: contentId },
        meta:      { noteId, text: String(note.text || '').slice(0, 120) },
      }));
    }

    return ok(note);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof ReviewError) return err(e.message, e.code === 'NOT_ALLOWED' ? 409 : 400);
    console.error('[PATCH /api/lead/review/[contentId]/notes/[noteId]]', e);
    return err('خطأ في الخادم', 500);
  }
}
