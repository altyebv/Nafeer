// ─── reviewNotify.js ──────────────────────────────────────────────────────────
// Tell a lesson's author when the reviewer approves or returns it (UX queue 4).
// One email per decision, to the lesson's owner (docs/team-leads.md L4), not
// whoever edited it last, which can be the lead (stress verdict-to-owner).
// The creator, then the last editor, only when there is no real owner: the
// seed account owns the scaffold and never gets mail.

import { connectDB } from '@/lib/db';
import { Lesson } from '@/lib/models/Lesson';
import { Contributor } from '@/lib/models/Contributor';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { sendEmail } from '@/lib/email/emailService';
import { appUrl } from '@/lib/appUrl';
import { notify, reviewersOf } from '@/lib/notify';

/**
 * A lesson was sent for review: its subject's leads who can review it now
 * hear of it in their inbox. `by` is { id, name } of who sent it; a lead who
 * sends their own lesson is not told. With no lead around, nobody is: the
 * founder's daily digest already counts it.
 */
export async function notifyReviewRequested(lesson, by) {
  try {
    if (!lesson?.subjectId) return;
    const again = (lesson.reviewState?.round || 0) > 0;
    await notify(await reviewersOf(lesson.subjectId), {
      kind: 'review.requested',
      title: again ? `«${lesson.title}» عاد بعد التعديل` : `«${lesson.title}» ينتظر مراجعتك`,
      body: by?.name ? `أُرسل للمراجعة من ${by.name}.` : 'أُرسل للمراجعة.',
      link: '/editor/lead',
      ref: lesson.contentId,
      actorName: by?.name || '',
    }, { skip: by?.id });
  } catch (e) {
    console.warn('[notifyReviewRequested]', e.message);
  }
}

/**
 * A turn in a review conversation (docs/review-conversation.md): the reviewer
 * asks the author about a part, or the author replies to a comment. `toId` is
 * the other side; `by` { id, name }. Rows on one lesson collapse.
 */
export async function notifyConversation({ lesson, toId, by, text, asking }) {
  if (!lesson?.contentId) return;
  await notify([toId], {
    kind: 'review.reply',
    title: asking ? `سؤال من ${by?.name || 'المراجِع'} عن «${lesson.title}»` : `ردّ من ${by?.name || 'الكاتب'} على ملاحظتك في «${lesson.title}»`,
    body: text,
    link: asking ? `/editor/lessons/${encodeURIComponent(lesson.contentId)}?review=1` : '/editor/lead',
    ref: lesson.contentId,
    actorName: by?.name || '',
  }, { skip: by?.id });
}

// «3 ملاحظات», agreeing with the count.
export function notesCount(n) {
  if (n === 1) return 'ملاحظة واحدة';
  if (n === 2) return 'ملاحظتان';
  return n >= 3 && n <= 10 ? `${n} ملاحظات` : `${n} ملاحظة`;
}

/**
 * @param outcome 'approved' | 'returned'
 * @param by      the reviewer's name, for the inbox line
 */
export async function notifyLessonReviewed(contentId, outcome, { comments = 0, by = '' } = {}) {
  try {
    await connectDB();
    const lesson = await Lesson.findOne({ contentId }, 'title ownerId createdBy updatedBy').lean();
    if (!lesson) return;
    const ids = [lesson.ownerId, lesson.createdBy, lesson.updatedBy].filter(Boolean);
    const people = await Contributor.find({ _id: { $in: ids }, ...REAL_PEOPLE }, 'name email').lean();
    const author = ids.map((id) => people.find((p) => String(p._id) === String(id))).find(Boolean);
    if (!author) return;
    // The inbox first (docs/notifications.md): it needs no email address.
    const returned = outcome === 'returned';
    const who = by || 'المراجِع';
    await notify([author._id], {
      kind: returned ? 'lesson.returned' : 'lesson.approved',
      title: returned ? `أُعيد «${lesson.title}» إليك` : `اعتُمد «${lesson.title}»`,
      body: returned
        ? (comments ? `مع ${notesCount(comments)} من ${who}.` : `بمراجعة ${who}.`)
        : `بمراجعة ${who}، ويصل إلى الطلاب مع الإصدار القادم.`,
      link: `/editor/lessons/${encodeURIComponent(contentId)}${returned ? '?review=1' : ''}`,
      ref: contentId,
      actorName: by,
    });
    if (!author.email) return;
    await sendEmail({
      to: author.email,
      template: 'lesson_reviewed',
      data: {
        name: author.name?.split(' ')[0],
        title: lesson.title,
        outcome,
        comments,
        link: appUrl(`/editor/lessons/${encodeURIComponent(contentId)}`),
      },
    });
  } catch (e) {
    console.warn('[notifyLessonReviewed]', e.message);
  }
}
