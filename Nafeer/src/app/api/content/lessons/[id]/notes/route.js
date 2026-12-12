import { requireContentAccess, ok, err } from '@/lib/api/guard';
import { connectDB } from '@/lib/db';
import { Lesson } from '@/lib/models/Lesson';
import { addLessonNote } from '@/lib/api/lessons';
import { trackStat } from '@/lib/trackStat';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import { readBody } from '@/lib/limits';

// GET /api/content/lessons/[id]/notes
// Returns notes for a lesson. Auth-gated to any contributor.
export async function GET(request, { params }) {
  try {
    await requireContentAccess(Lesson, (await params).id);
    await connectDB();

    const contentId = (await params).id;
    const lesson = await Lesson.findOne({ contentId }).select('notes notesCount').lean();
    if (!lesson) return err('الدرس غير موجود', 404);

    return ok({ notes: lesson.notes || [], total: lesson.notesCount || 0 });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/content/lessons/[id]/notes]', e);
    return err('خطأ في الخادم', 500);
  }
}

// POST /api/content/lessons/[id]/notes
// Body: { text, noteType? }   noteType: 'comment' | 'flag'
export async function POST(request, { params }) {
  try {
    const { user, doc } = await requireContentAccess(Lesson, (await params).id, { write: true });
    const { text, noteType } = await readBody(request);

    if (typeof text !== 'string' || !text.trim()) return err('نص الملاحظة مطلوب');
    if (text.trim().length > 1000) return err('الملاحظة طويلة جداً (الحد 1000 حرف)');
    if (noteType && !['comment', 'flag'].includes(noteType)) return err('نوع ملاحظة غير صالح');

    const contentId = (await params).id;
    const note = await addLessonNote(contentId, {
      text:       text.trim(),
      authorId:   user.id,
      authorName: user.name,
      // A lead of this subject speaks as its lead (stress note-lead-role).
      authorRole: user.role === 'admin' ? 'admin'
        : user.lead?.active && user.lead.subject === doc.subjectId ? 'lead' : 'contributor',
      noteType:   noteType || 'comment',
    });

    if (!note) return err('الدرس غير موجود', 404);

    // Track — fire-and-forget. 'flag' notes are peer quality-review; everything
    // else is a comment. Admins don't have a Contributor _id.
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;
    trackStat(actorId, noteType === 'flag' ? 'reviewsSubmitted' : 'commentsPosted');

    return ok(note, { status: 201 });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/content/lessons/[id]/notes]', e);
    return err('خطأ في الخادم', 500);
  }
}
