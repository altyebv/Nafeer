import { requireContributor, assertInSubject, ok, err } from '@/lib/api/guard';
import { Section } from '@/lib/models/Section';
import { Lesson } from '@/lib/models/Lesson';
import { batchUpsertSections, deleteSection } from '@/lib/api/content';
import { withEditorNames } from '@/lib/api/versionCheck';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import { assertCanEditLessons, lessonsForSections } from '@/lib/lessonAccess';
import { reopenForRevision } from '@/lib/publishedCopy';
import { readBody, assertBatch, invalidData } from '@/lib/limits';

// POST /api/content/sections
// Body: { sections: [...] }  — batch upsert (create or update)
// Called when contributor saves a lesson. Handles both new and existing sections.
// A section may carry `baseVersion`; stale or deleted ones come back in
// `conflicts` instead of being written.
export async function POST(request) {
  try {
    const user = await requireContributor({ write: true });
    // Admins don't have a Contributor _id — substitute the system seed actor
    // so that createdBy / changelog ObjectId fields pass Mongoose validation.
    const actorId = user.role === 'admin'
      ? await ensureSystemSeedContributor()
      : user.id;
    const { sections } = await readBody(request);
    if (Array.isArray(sections)) assertBatch(sections);

    if (!Array.isArray(sections) || sections.length === 0) {
      return err('sections مطلوب كمصفوفة');
    }

    // Every section — new or existing — and the lesson it belongs to must be in
    // the contributor's subject.
    if (user.role !== 'admin' && sections.some((s) => s?.subjectId && s.subjectId !== user.subject)) {
      return err('ليس لديك صلاحية الوصول إلى هذه المادة', 403);
    }
    await Promise.all([
      assertInSubject(user, Section, sections.map((s) => s?.contentId)),
      assertInSubject(user, Lesson,  sections.map((s) => s?.lessonContentId)),
    ]);
    // A section needs a real lesson to sit in (stress x-orphan-section): every
    // lesson named must exist, and a new section must name one.
    const lessonIds = [...new Set(sections.map((s) => s?.lessonContentId).filter(Boolean))];
    const unnamed = sections.filter((s) => !s?.lessonContentId).map((s) => s?.contentId);
    const [lessonsFound, unnamedFound] = await Promise.all([
      lessonIds.length ? Lesson.countDocuments({ contentId: { $in: lessonIds } }) : 0,
      unnamed.length ? Section.countDocuments({ contentId: { $in: unnamed } }) : 0,
    ]);
    if (lessonsFound !== lessonIds.length || unnamedFound !== unnamed.length) {
      return err('الدرس غير موجود', 400);
    }

    // Only the owner of each lesson these sections are in, or are moving to.
    const lessons = await assertCanEditLessons(user, await lessonsForSections(
      sections.map((s) => s?.contentId), sections.map((s) => s?.lessonContentId),
    ));
    const reopened = await reopenForRevision(lessons);

    const { saved, conflicts } = await batchUpsertSections(sections, actorId, user.name || '');
    return ok(saved, { total: saved.length, conflicts: await withEditorNames(conflicts), reopened });
  } catch (e) {
    if (e instanceof Response) return e;
    const bad = invalidData(e);
    if (bad) return bad;
    console.error('[POST /api/content/sections]', e);
    return err('خطأ في الخادم', 500);
  }
}