import { requireLeadOfContent, ok, err } from '@/lib/api/guard';
import { Lesson } from '@/lib/models/Lesson';
import { askAboutLesson } from '@/lib/api/lessons';
import { ReviewError } from '@/lib/review';
import { isOwnWork } from '@/lib/credits';
import { readBody } from '@/lib/limits';

// ─── POST /api/lead/review/[contentId]/notes ──────────────────────────────────
// «اسأله عنها» (docs/review-conversation.md R5): { text, anchor } — a question
// to the author about one part of the lesson, sent at once. For a lead of the
// lesson's subject who may review, never on their own work.
export async function POST(request, { params }) {
  try {
    const { contentId } = await params;
    const { user, doc } = await requireLeadOfContent(Lesson, contentId, 'canReview');
    const isAdmin = user.role === 'admin';
    if (!isAdmin && isOwnWork(doc, user.id)) {
      return err('لا تراجع عملك بنفسك — يراجعه القائد الآخر أو المؤسس', 403);
    }
    const { text, anchor } = await readBody(request);
    const actor = isAdmin
      ? { id: null, name: user.name, role: 'admin' }
      : { id: user.id, name: user.name || 'قائد الفريق', role: 'lead' };
    const note = await askAboutLesson(contentId, { text, anchor, actor });
    if (!note) return err('الدرس غير موجود', 404);
    return ok(note);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof ReviewError) return err(e.message, 400);
    console.error('[POST /api/lead/review/[contentId]/notes]', e);
    return err('خطأ في الخادم', 500);
  }
}
