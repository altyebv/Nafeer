import { requireContentAccess, assertInSubject, ok, err } from '@/lib/api/guard';
import { Question } from '@/lib/models/Question';
import { Exam } from '@/lib/models/Exam';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import { updateExam, updateExamStatus, deleteExam } from '@/lib/api/questions';

// PUT /api/content/exams/[id]
export async function PUT(request, { params }) {
  try {
    const { user } = await requireContentAccess(Exam, (await params).id, { write: true });
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;
    const body = await request.json();
    const { note, ...updates } = body;

    const allowed = [
      'titleAr', 'titleEn', 'source', 'year', 'schoolName',
      'duration', 'totalPoints', 'description', 'examType',
      'questionContentIds', 'sectionsJson',
    ];
    const safeUpdates = Object.fromEntries(
      Object.entries(updates).filter(([k]) => allowed.includes(k))
    );

    await assertInSubject(
      user, Question, Array.isArray(safeUpdates.questionContentIds) ? safeUpdates.questionContentIds : []
    );

    const exam = await updateExam((await params).id, safeUpdates, actorId);
    if (!exam) return err('الامتحان غير موجود', 404);

    return ok(exam);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[PUT /api/content/exams/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}

// PATCH /api/content/exams/[id] — { status, note? }. Approving is for admins,
// as for questions: only an approved exam is published.
export async function PATCH(request, { params }) {
  try {
    const { user } = await requireContentAccess(Exam, (await params).id, { write: true });
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;
    const { status, note } = await request.json();
    if (!['draft', 'review', 'approved', 'archived'].includes(status)) return err('حالة غير صالحة');
    if (status === 'approved' && user.role !== 'admin') return err('الاعتماد متاح للمشرفين فقط', 403);
    const exam = await updateExamStatus((await params).id, status, actorId, note || '');
    if (!exam) return err('الامتحان غير موجود', 404);
    return ok(exam);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[PATCH /api/content/exams/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}

// DELETE /api/content/exams/[id]
export async function DELETE(request, { params }) {
  try {
    await requireContentAccess(Exam, (await params).id, { write: true });
    await deleteExam((await params).id);
    return ok({ deleted: (await params).id });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[DELETE /api/content/exams/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}