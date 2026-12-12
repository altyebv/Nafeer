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

/** @param outcome 'approved' | 'returned' */
export async function notifyLessonReviewed(contentId, outcome, { comments = 0 } = {}) {
  try {
    await connectDB();
    const lesson = await Lesson.findOne({ contentId }, 'title ownerId createdBy updatedBy').lean();
    if (!lesson) return;
    const ids = [lesson.ownerId, lesson.createdBy, lesson.updatedBy].filter(Boolean);
    const people = await Contributor.find({ _id: { $in: ids }, ...REAL_PEOPLE }, 'name email').lean();
    const author = ids.map((id) => people.find((p) => String(p._id) === String(id))).find(Boolean);
    if (!author?.email) return;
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
