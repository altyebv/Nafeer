import { requireSubjectAccess, requireContributor, ok, err } from '@/lib/api/guard';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import {
  getConceptsForSubject, createConcept, updateConcept,
  updateConceptStatus, deleteConcept,
} from '@/lib/api/concepts';
import { connectDB } from '@/lib/db';
import { readBody, assertInput, invalidData } from '@/lib/limits';
import { generateId } from '@/lib/generateId';
import { Section } from '@/lib/models/Section';
import { FeedItem } from '@/lib/models/FeedItem';

// ─── Collection ───────────────────────────────────────────────────────────────

// GET /api/content/concepts?subjectId=PHYSICS[&status=approved][&type=FORMULA]
export async function GET(request) {
  try {
    const params    = new URL(request.url).searchParams;
    const subjectId = params.get('subjectId');
    if (!subjectId) return err('subjectId مطلوب');

    await requireSubjectAccess(subjectId);

    const concepts = await getConceptsForSubject(subjectId, {
      status: params.get('status') || undefined,
      type:   params.get('type')   || undefined,
    });

    // ?usage=1 (the editor's load): where each concept is used, so the
    // concepts page can say «3 دروس · 2 بطاقة» without a request per concept.
    // Two grouped reads on indexed fields, inside the request already made.
    if (params.get('usage') === '1') {
      const [inLessons, inFeed] = await Promise.all([
        Section.aggregate([
          { $match: { subjectId, 'conceptIds.0': { $exists: true } } },
          { $unwind: '$conceptIds' },
          { $group: { _id: '$conceptIds', lessons: { $addToSet: '$lessonContentId' } } },
        ]),
        FeedItem.aggregate([
          { $match: { subjectId, conceptContentId: { $ne: null } } },
          { $group: { _id: '$conceptContentId', n: { $sum: 1 } } },
        ]),
      ]);
      const lessonsOf = Object.fromEntries(inLessons.map((r) => [r._id, r.lessons]));
      const feedOf    = Object.fromEntries(inFeed.map((r) => [r._id, r.n]));
      for (const c of concepts) c.usage = { lessonIds: lessonsOf[c.contentId] || [], feed: feedOf[c.contentId] || 0 };
    }

    return ok(concepts, { total: concepts.length });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/content/concepts]', e);
    return err('خطأ في الخادم', 500);
  }
}

// POST /api/content/concepts
export async function POST(request) {
  try {
    const body = await readBody(request);
    assertInput(body);
    const { subjectId, type, titleAr } = body;
    if (!subjectId || !type || !titleAr) return err('الحقول المطلوبة: subjectId, type, titleAr');

    const user = await requireSubjectAccess(subjectId, { write: true });
    const actorId = user.role === 'admin' ? await ensureSystemSeedContributor() : user.id;

    const concept = await createConcept(
    {
        ...body,
        contentId: body.contentId || generateId('concept'),
        status: user.role === 'admin' ? 'approved' : undefined, // admins skip review
    },
    actorId
);

    return ok(concept);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e.code === 11000) return err('معرّف المفهوم موجود مسبقاً');
    const bad = invalidData(e);
    if (bad) return bad;
    console.error('[POST /api/content/concepts]', e);
    return err('خطأ في الخادم', 500);
  }
}