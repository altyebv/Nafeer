import { NextResponse }    from 'next/server';
import { connectDB }       from '@/lib/db';
import { verifyAdminAuth } from '@/lib/adminAuth';
import { Lesson }          from '@/lib/models/Lesson';
import { Unit }            from '@/lib/models/Unit';
import { initialChangelog } from '@/lib/models/versioning';
import { ensureSystemSeedContributor } from '@/lib/SeedActor';
import { nextLessonNumber, publishedIds } from '@/lib/curriculumIds';

// ─── POST /api/admin/curriculum/lessons ───────────────────────────────────────
// Create a new skeleton lesson inside an existing unit.
// Body: { subjectId, unitContentId, title, estimatedMinutes? }
//
// The id is chosen here, not by the client: `${subjectId}_U${u}_L${n}`, with n
// never reused, even after a delete (lib/curriculumIds.js). The lesson's order
// is n too. A client's contentId and order are ignored.

export async function POST(request) {
  const authErr = await verifyAdminAuth();
  if (authErr) return authErr;

  try {
    const body = await request.json();
    const { subjectId, unitContentId, title, estimatedMinutes = 15 } = body;

    if (!subjectId || !unitContentId || !title) {
      return NextResponse.json(
        { ok: false, error: 'الحقول المطلوبة: subjectId, unitContentId, title' },
        { status: 400 }
      );
    }
    if (typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ ok: false, error: 'العنوان مطلوب' }, { status: 400 });
    }

    await connectDB();

    // Verify the unit exists
    const unit = await Unit.findOne({ contentId: unitContentId, subjectId }).lean();
    if (!unit) {
      return NextResponse.json(
        { ok: false, error: 'الوحدة غير موجودة في قاعدة البيانات' },
        { status: 404 }
      );
    }

    const [local, published] = await Promise.all([
      Lesson.find({ subjectId }).select('contentId').lean(),
      publishedIds(subjectId, 'LESSON'),
    ]);
    const order = nextLessonNumber(subjectId, local.map((l) => l.contentId), published);
    const contentId = `${subjectId}_${unitContentId.split('_').pop()}_L${order}`;

    // Still taken (an id outside the pattern, or a race): refuse, never overwrite.
    const existing = await Lesson.findOne({ contentId }).lean();
    if (existing) {
      return NextResponse.json(
        { ok: false, error: `contentId مستخدم مسبقاً: ${contentId}` },
        { status: 409 }
      );
    }

    const actorId = await ensureSystemSeedContributor();

    const lesson = await Lesson.create({
      contentId,
      subjectId,
      unitContentId,
      title:            title.trim(),
      order,
      estimatedMinutes,
      status:           'approved',  
      changelog:        initialChangelog(actorId, `درس جديد أضافه المشرف`),
      createdBy:        actorId,
    });

    return NextResponse.json({
      ok: true,
      lesson: {
        _id:              lesson._id,
        contentId:        lesson.contentId,
        unitContentId:    lesson.unitContentId,
        title:            lesson.title,
        groupTitle:       lesson.groupTitle || null,
        estimatedMinutes: lesson.estimatedMinutes,
        order:            lesson.order,
        status:           lesson.status,
        summary:          null,
      },
    });
  } catch (err) {
    console.error('[POST /api/admin/curriculum/lessons]', err);
    return NextResponse.json({ ok: false, error: 'حدث خطأ في الخادم' }, { status: 500 });
  }
}