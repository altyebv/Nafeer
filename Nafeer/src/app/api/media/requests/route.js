import { connectDB } from '@/lib/db';
import { Media } from '@/lib/models/Media';
import { Lesson } from '@/lib/models/Lesson';
import { Contributor } from '@/lib/models/Contributor';
import { requireContributor, requireLeadOfOwnSubject, ok } from '@/lib/api/guard';

// ─── GET /api/media/requests ──────────────────────────────────────────────────
// Upload requests (UI pass U6), from one request per page open:
//   ?view=mine   (default) — the caller's own requests, newest first
//   ?view=queue[&subjectId] — a lead's subject: waiting (oldest first) and the
//                            last decided; the owner names the subject
// Each row: { contentId, url, filename, size, title, alt, note, status,
//   lessonId, lessonTitle, submittedAt, review, sender, mine }.

const DONE_SHOWN = 30;

async function rows(list, userId) {
  if (!list.length) return [];
  const lessonIds = [...new Set(list.map((m) => m.lessonContentId).filter(Boolean))];
  const senderIds = [...new Set(list.map((m) => m.uploadedBy))].filter((id) => /^[a-f0-9]{24}$/i.test(id));
  const [lessons, senders] = await Promise.all([
    lessonIds.length ? Lesson.find({ contentId: { $in: lessonIds } }).select('contentId title').lean() : [],
    senderIds.length ? Contributor.find({ _id: { $in: senderIds } }).select('name').lean() : [],
  ]);
  const lessonTitle = Object.fromEntries(lessons.map((l) => [l.contentId, l.title]));
  const senderName = Object.fromEntries(senders.map((c) => [String(c._id), c.name]));
  return list.map((m) => ({
    contentId: m.contentId, url: m.url, filename: m.filename, size: m.size, type: m.type,
    title: m.title || '', alt: m.alt || '', note: m.note || '', status: m.status || 'approved',
    lessonId: m.lessonContentId || null, lessonTitle: lessonTitle[m.lessonContentId] || null,
    submittedAt: m.submittedAt, review: m.review || null,
    sender: senderName[m.uploadedBy] || 'المشرف',
    mine: m.uploadedBy === userId,
  }));
}

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const view = params.get('view') || 'mine';

    if (view === 'queue') {
      const { user, subjectId } = await requireLeadOfOwnSubject('canReview', params.get('subjectId'));
      await connectDB();
      const [waiting, done, doneTotal] = await Promise.all([
        Media.find({ subjectId, status: 'pending' }).sort({ submittedAt: 1 }).lean(),
        Media.find({ subjectId, submittedAt: { $ne: null }, status: { $in: ['approved', 'rejected'] } })
          .sort({ 'review.at': -1 }).limit(DONE_SHOWN).lean(),
        Media.countDocuments({ subjectId, submittedAt: { $ne: null }, status: { $in: ['approved', 'rejected'] } }),
      ]);
      return ok({ subjectId, waiting: await rows(waiting, user.id), done: await rows(done, user.id), doneTotal });
    }

    const user = await requireContributor();
    await connectDB();
    const mine = await Media.find({ uploadedBy: user.id, submittedAt: { $ne: null } })
      .sort({ updatedAt: -1 }).limit(50).lean();
    return ok({ mine: await rows(mine, user.id) });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/media/requests]', e);
    return Response.json({ ok: false, error: 'خطأ في الخادم' }, { status: 500 });
  }
}
