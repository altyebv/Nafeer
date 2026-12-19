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
import { emailOwners } from '@/lib/email/notify';
import { notify, reviewersFor, clip, TITLE_MAX } from '@/lib/notify';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { Notification } from '@/lib/models/Notification';
import { notesCount } from '@/shared/inbox';

export { notesCount };

// The lead's review page, open on this lesson's conversation.
const leadLink = (contentId) => `/editor/lead?c=${encodeURIComponent(contentId)}`;

/**
 * A lesson was sent for review: its subject's leads who can review it now
 * hear of it in their inbox. `by` is { id, name } of who sent it; a lead who
 * sends their own lesson is not told. With no lead around, the sender hears
 * that it waits (walk 2026-12-18), and the founder's daily digest counts it.
 */
export async function notifyReviewRequested(lesson, by) {
  try {
    if (!lesson?.subjectId) return;
    const again = (lesson.reviewState?.round || 0) > 0;
    const { ids: reviewers, cover } = await reviewersFor(lesson.subjectId, by?.id);
    if (!reviewers.length) {
      await notify([by?.id], {
        kind: 'review.reply',
        title: `لا قائد متاح لمراجعة «${lesson.title}» الآن`,
        body: 'يُراجَع حين يعود قائد المادة، ويظهر للمؤسس في ملخّصه اليومي.',
        link: `/editor/lessons/${encodeURIComponent(lesson.contentId)}`, ref: lesson.contentId,
      });
      return;
    }
    await notify(reviewers, {
      kind: 'review.requested',
      title: again ? `«${lesson.title}» عاد بعد التعديل` : `«${lesson.title}» ينتظر مراجعتك`,
      body: [
        by?.name ? `أُرسل للمراجعة من ${by.name}.` : 'أُرسل للمراجعة.',
        cover ? `بالنيابة عن فريق ${SUBJECTS_BY_ID[lesson.subjectId]?.nameAr || lesson.subjectId}: لا قائد فيه يراجعه الآن.` : '',
      ].filter(Boolean).join(' '),
      link: leadLink(lesson.contentId),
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
 * the other side; `by` { id, name }. Rows on one lesson collapse. A question
 * waits on the author like a small return, so it reaches the phone; the
 * author's replies stay in the inbox.
 */
export async function notifyConversation({ lesson, toId, by, text, asking }) {
  if (!lesson?.contentId) return;
  await notify([toId], {
    kind: 'review.reply',
    title: asking ? `سؤال من ${by?.name || 'المراجِع'} عن «${lesson.title}»` : `ردّ من ${by?.name || 'الكاتب'} على ملاحظتك في «${lesson.title}»`,
    body: text,
    link: asking ? `/editor/lessons/${encodeURIComponent(lesson.contentId)}?review=1` : leadLink(lesson.contentId),
    ref: lesson.contentId,
    actorName: by?.name || '',
    push: !!asking,
  }, { skip: by?.id });
}

/**
 * A lead raised a comment to the founder (docs/review-conversation.md R2). The
 * author hears that it is the founder's now and doesn't hold up a resend; the
 * founder gets an email, as for an appeal: both are rare and someone waits.
 */
export async function notifyEscalated({ lesson, note, by }) {
  try {
    const ownerId = lesson.ownerId || lesson.createdBy;
    await notify([ownerId], {
      kind: 'review.reply',
      title: `رُفعت ملاحظة في «${lesson.title}» إلى المؤسس`,
      body: 'يحسمها المؤسس، ولا تمنعك من إعادة الإرسال.',
      link: `/editor/lessons/${encodeURIComponent(lesson.contentId)}?review=1`,
      ref: lesson.contentId, actorName: by?.name || '',
    }, { skip: by?.id });
    await emailOwners(
      `ملاحظة رُفعت إليك من ${by?.name || 'قائد فريق'}`,
      `في «${lesson.title}»:\n${clip(note.text || '', 400)}\n\nللحسم: ${appUrl('/admin/dashboard#review')}`,
    );
  } catch (e) {
    console.warn('[notifyEscalated]', e.message);
  }
}

/**
 * The founder settled a raised comment: the lead who raised it hears how, and
 * the author too when it was dropped (a reply reaches them already).
 */
export async function notifyEscalationSettled({ lesson, note, action, text, by = 'المؤسس' }) {
  try {
    const dropped = action === 'drop';
    const how = dropped ? 'أسقطها' : 'ردّ عليها';
    const leadId = note.escalated?.byId;
    if (leadId) {
      await notify([leadId], {
        kind: 'lead.notice',
        title: `حسم ${by} ملاحظتك في «${lesson.title}»`,
        body: dropped ? 'أسقطها.' : `ردّ: ${text || ''}`,
        link: leadLink(lesson.contentId), ref: `${lesson.contentId}:${note._id}`, actorName: by,
      });
    }
    if (dropped) {
      await notify([lesson.ownerId || lesson.createdBy], {
        kind: 'review.reply',
        title: `حسم ${by} ملاحظة في «${lesson.title}»`,
        body: `${how}، فلا حاجة لتعديلها.`,
        link: `/editor/lessons/${encodeURIComponent(lesson.contentId)}?review=1`,
        ref: lesson.contentId, actorName: by,
      });
    }
  } catch (e) {
    console.warn('[notifyEscalationSettled]', e.message);
  }
}

/**
 * A lesson was decided: every lead's «ينتظر مراجعتك» row on it now says how it
 * ended, so a co-lead isn't left asked to review what is done. `at` stays, so
 * nothing comes back as new. One write, whoever decided.
 */
export async function settleReviewRequests(contentId, title, outcome, by = '') {
  const returned = outcome === 'returned';
  await Notification.updateMany({ kind: 'review.requested', ref: String(contentId) }, {
    $set: {
      title: clip(returned ? `أُعيد «${title}» بملاحظات` : `اعتُمد «${title}»`, TITLE_MAX),
      body: `بمراجعة ${by || 'المراجِع'}.`,
    },
  }).catch((e) => console.warn('[settleReviewRequests]', e.message));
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
    await settleReviewRequests(contentId, lesson.title, outcome, by);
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
