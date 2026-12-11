import { requireContributor, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import { connectDB } from '@/lib/db';
import { Concept } from '@/lib/models/Concept';
import { getLessonWithContent } from '@/lib/api/lessons';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import {
  readBoard, postNeed, takeNeed, releaseNeed, deliverNeed, decideNeed, closeNeed,
  proposeBridge, decideBridge, takeImage, logWork, decideWork,
  isSpecialist, canReadLesson, lessonsToRead,
} from '@/lib/needs';

// ─── /api/board (docs/together.md C3) ─────────────────────────────────────────
// GET                       the board, read once when it opens
// GET ?concepts=<subject>   a subject's concepts by title, for a bridge
// GET ?lesson=<lessonId>    a lesson to read, while a need on it is live:
//                           the helper may be of another subject; a specialist
//                           reads any lesson (C4)
// GET ?lessons=<subject>    a subject's lessons, for a specialist to pick one
// POST { action, … }
//   need      { lessonId, blockId?, kind, text }
//   take | release | close   { id }
//   deliver   { id, delivery, link? }
//   decide    { id, decision: 'accept'|'return', note? }
//   bridge    { from, to, note }
//   bridge-decide { id, decision: 'accepted'|'declined' }
//   take-image    { blockId }   an illustrator takes an image request (C4)
//   work          { kind, text, link? }   log work not tied to a lesson
//   work-decide   { id, decision: 'confirmed'|'declined' }   a lead or the owner

function refuse(r) {
  return Response.json({ ok: false, error: r.error, code: r.code || null }, { status: r.status || 400 });
}

export async function GET(request) {
  try {
    const user = await requireContributor();
    const subject = new URL(request.url).searchParams.get('concepts');
    if (subject) {
      if (!SUBJECTS_BY_ID[subject]) return err('مادة غير معروفة', 400);
      await connectDB();
      const concepts = await Concept.find({ subjectId: subject, status: { $ne: 'archived' } })
        .select('contentId titleAr').sort({ titleAr: 1 }).limit(1000).lean();
      return ok({ concepts: concepts.map((c) => ({ id: c.contentId, title: c.titleAr })) });
    }
    const lessonsOf = new URL(request.url).searchParams.get('lessons');
    if (lessonsOf) {
      if (!SUBJECTS_BY_ID[lessonsOf]) return err('مادة غير معروفة', 400);
      if (!isSpecialist(user) && user.role !== 'admin') return err('غير مسموح', 403);
      await connectDB();
      return ok({ lessons: await lessonsToRead(lessonsOf) });
    }
    const lessonId = new URL(request.url).searchParams.get('lesson');
    if (lessonId) {
      await connectDB();
      if (!(await canReadLesson(user, lessonId))) {
        return err('لا طلب مفتوح على هذا الدرس', 404);
      }
      const lesson = await getLessonWithContent(lessonId);
      if (!lesson) return err('الدرس غير موجود', 404);
      const { sections = [], contentId, title, subjectId } = lesson;
      return ok({ lesson: { contentId, title, subjectId }, sections });
    }
    return ok(await readBoard(user));
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/board]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function POST(request) {
  try {
    const body = await readBody(request, 8_000);
    // Posting, taking and delivering change who works on what: a paused
    // member may not. Deciding and closing are a lead's or owner's own call.
    const write = ['need', 'take', 'deliver', 'bridge', 'take-image', 'work'].includes(body.action);
    const user = await requireContributor({ write });
    let r;
    switch (body.action) {
      case 'need':          r = await postNeed(user, body); break;
      case 'take':          r = await takeNeed(user, body.id); break;
      case 'release':       r = await releaseNeed(user, body.id); break;
      case 'deliver':       r = await deliverNeed(user, body.id, body); break;
      case 'decide':        r = await decideNeed(user, body.id, body); break;
      case 'close':         r = await closeNeed(user, body.id); break;
      case 'bridge':        r = await proposeBridge(user, body); break;
      case 'bridge-decide': r = await decideBridge(user, body.id, body.decision); break;
      case 'take-image':    r = await takeImage(user, body.blockId); break;
      case 'work':          r = await logWork(user, body); break;
      case 'work-decide':   r = await decideWork(user, body.id, body.decision); break;
      default:              return err('إجراء غير معروف', 400);
    }
    return r.ok ? ok({ id: r.id || null }) : refuse(r);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/board]', e);
    return err('خطأ في الخادم', 500);
  }
}
