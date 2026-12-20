import { requireContentAccess, assertInSubject, ok, err } from '@/lib/api/guard';
import { Concept } from '@/lib/models/Concept';
import { Exam } from '@/lib/models/Exam';
import { Section } from '@/lib/models/Section';
import { Lesson } from '@/lib/models/Lesson';
import { Unit } from '@/lib/models/Unit';
import { Question } from '@/lib/models/Question';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import { updateQuestion, updateQuestionStatus, deleteQuestion } from '@/lib/api/questions';
import { connectDB } from '@/lib/db'
import { assertCanEditLessons, lessonsForLinked } from '@/lib/lessonAccess';
import { reopenForItem } from '@/lib/publishedCopy';
import { markerIssues } from '@/lib/markerQuestion';
import { readBody, assertInput, invalidData } from '@/lib/limits';


// PUT /api/content/questions/[id]
export async function PUT(request, { params }) {
  try {
    await connectDB();
    const { user } = await requireContentAccess(Question, (await params).id, { write: true });
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;
    const body = await readBody(request);
    assertInput(body);
    const { note, ...updates } = body;

    const allowed = [
      'type', 'textAr', 'textEn', 'correctAnswer', 'options', 'explanation',
      'mistakeNote', 'optionNotes', 'acceptedAnswers',
      'imageUrl', 'tableData', 'difficulty', 'points', 'estimatedSeconds',
      'cognitiveLevel', 'source', 'sourceExamContentId', 'sourceDetails',
      'sourceYear', 'feedEligible', 'unitContentId', 'lessonContentId',
      'sectionContentId', 'isCheckpoint', 'conceptIds',
      'markers', 'markerMode', 'image', 'chosen',
    ];
    const safeUpdates = Object.fromEntries(
      Object.entries(updates).filter(([k]) => allowed.includes(k))
    );

    await Promise.all([
      assertInSubject(user, Unit,    [safeUpdates.unitContentId]),
      assertInSubject(user, Lesson,  [safeUpdates.lessonContentId]),
      assertInSubject(user, Section, [safeUpdates.sectionContentId]),
      assertInSubject(user, Exam,    [safeUpdates.sourceExamContentId]),
      assertInSubject(user, Concept, Array.isArray(safeUpdates.conceptIds) ? safeUpdates.conceptIds : []),
    ]);
    // The lesson it is in, and the one it may move to (lib/lessonAccess.js).
    const lessons = await assertCanEditLessons(user, await lessonsForLinked(Question, [(await params).id], [safeUpdates.lessonContentId]));

    const issues = markerIssues(safeUpdates);
    if (issues.length) return err(issues[0], 422);

    const reopened = await reopenForItem(lessons, Question, (await params).id, safeUpdates);
    const question = await updateQuestion((await params).id, safeUpdates, actorId, note || '');
    if (!question) return err('السؤال غير موجود', 404);

    return ok(question, { reopened });
  } catch (e) {
    if (e instanceof Response) return e;
    const bad = invalidData(e);
    if (bad) return bad;
    console.error('[PUT /api/content/questions/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}

// PATCH /api/content/questions/[id]
export async function PATCH(request, { params }) {
  await connectDB();
  try {
    const { user } = await requireContentAccess(Question, (await params).id, { write: true });
    const linked = await assertCanEditLessons(user, await lessonsForLinked(Question, [(await params).id]));
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;
    const { status, note } = await readBody(request);
    if (!['draft', 'review', 'approved', 'archived'].includes(status)) return err('حالة غير صالحة');
    if (status === 'approved' && user.role !== 'admin') return err('الاعتماد متاح للمشرفين فقط', 403);
    // Withdrawing an approved item changes what students have.
    if (status !== 'approved') {
      await reopenForItem(linked.filter((l) => l.status === 'approved'), Question, (await params).id);
    }

    const question = await updateQuestionStatus((await params).id, status, actorId, note || '');
    if (!question) return err('السؤال غير موجود', 404);
    return ok(question);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[PATCH /api/content/questions/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}

// DELETE /api/content/questions/[id]
export async function DELETE(request, { params }) {
  try {
    await connectDB();
    const { user } = await requireContentAccess(Question, (await params).id, { write: true });
    const owned = await assertCanEditLessons(user, await lessonsForLinked(Question, [(await params).id]));
    const reopened = await reopenForItem(owned, Question, (await params).id);
    await deleteQuestion((await params).id);
    return ok({ deleted: (await params).id, reopened });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[DELETE /api/content/questions/[id]]', e);
    return err('خطأ في الخادم', 500);
  }
}