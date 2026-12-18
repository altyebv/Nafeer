import { connectDB } from '@/lib/db';
import { Need, NEED_KINDS } from '@/lib/models/Need';
import { Bridge } from '@/lib/models/Bridge';
import { Lesson } from '@/lib/models/Lesson';
import { Concept } from '@/lib/models/Concept';
import { Media } from '@/lib/models/Media';
import { Contribution, WORK_KINDS } from '@/lib/models/Contribution';
import { leadCan } from '@/lib/leads';
import { lessonOwnerId, creditLesson } from '@/lib/credits';
import { openImageRequests } from '@/lib/imageRequests';
import { submitCode, codeDecided } from '@/lib/widgets';
import { recordAudit } from '@/lib/audit';
import { awardMark } from '@/lib/honours';
import { notify } from '@/lib/notify';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── The board (docs/together.md C3) ──────────────────────────────────────────
// Two kinds of post, each a small specific ask that lands on another team:
//
//   «نحتاج»  a need on a lesson: a language check, a curriculum check, a local
//            example, a widget (C5), something else. Posted by a member or
//            lead of the lesson's subject; taken by anyone from any subject
//            but the one who posted it; delivered as a few lines and a link;
//            accepted by the subject's lead or the lesson's owner, which
//            credits the helper on the lesson. Image requests show beside
//            them, read from their empty blocks (lib/imageRequests.js).
//   «جسر»   two concepts of two subjects that meet. Proposed by anyone,
//            standing only once the other subject's lead accepts; the one who
//            proposed it gets the «جسر» mark.
//
// Specialists (C4) have skills and maybe no subject. Needs whose skill they
// have come first and say so; an image request is taken only with the
// `illustration` skill, and its delivery is an upload to the subject's
// library. Work not tied to a lesson is logged here and confirmed by a lead or
// the owner.
//
// No chat: a need carries its text, the delivery and, when sent back, one
// line on why. Talk stays in WhatsApp. Read when the board opens; no polling.

export const NEED_TEXT_MIN = 10;
export const NEED_TEXT_MAX = 400;
export const DELIVERY_MAX = 1000;
export const RETURN_MAX = 280;
export const BRIDGE_NOTE_MIN = 10;
export const BRIDGE_NOTE_MAX = 280;

/** What each kind is called, and the skill that answers it (matched in C4). */
export const NEED_KIND_INFO = {
  language: { label: 'تدقيق لغوي', skill: 'language' },
  check:    { label: 'تدقيق علمي', skill: 'teaching' },
  example:  { label: 'مثال من بيئتنا', skill: null },
  widget:   { label: 'تجربة تفاعلية', skill: 'development' },
  other:    { label: 'شيء آخر', skill: null },
  image:    { label: 'صورة', skill: 'illustration' },
};

/** Kinds a member posts; `image` comes from an image request taken. */
export const POSTED_KINDS = ['language', 'check', 'example', 'widget', 'other'];

export const WORK_TEXT_MIN = 10;
export const WORK_TEXT_MAX = 400;
export const WORK_LABEL = { outreach: 'نشر الفكرة', testing: 'تجربة التطبيق', other: 'عمل آخر' };

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const fail = (error, status = 400, code = null) => ({ ok: false, status, error, code });
const idOf = (v) => (v == null ? '' : String(v));
const clean = (t, max) => (typeof t === 'string' ? t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
const subjectName = (id) => SUBJECTS_BY_ID[id]?.nameAr || id || '';

/** A link to the delivered work: http(s) only, or none. */
export function cleanLink(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return '';
  if (s.length > 500) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

// ─── Who may do what (pure) ───────────────────────────────────────────────────

const isAdmin = (user) => user?.role === 'admin';

/** A member or lead of the subject may post a need on its lessons. */
export const canPost = (user, subjectId) => !isAdmin(user) && !!subjectId && user?.subject === subjectId;

/** The subject's lead, the lesson's owner, or the platform owner decides. */
export function canDecide(user, need, lesson) {
  if (!user) return false;
  if (leadCan(user, 'canReview', need.subjectId)) return true;
  return !!lesson && lessonOwnerId(lesson) === idOf(user.id);
}

/** The poster, or anyone who decides, may close a need not yet accepted. */
export const canClose = (user, need, lesson) =>
  idOf(need.postedBy) === idOf(user?.id) || canDecide(user, need, lesson);

/** The credit a delivery earns on the lesson. */
export const creditKindOf = (need) => (need.kind === 'widget' ? 'developer' : 'helper');

// ─── Needs ────────────────────────────────────────────────────────────────────

async function lessonFor(lessonId) {
  if (typeof lessonId !== 'string' || !lessonId) return null;
  return Lesson.findOne({ contentId: lessonId, status: { $ne: 'archived' } })
    .select('contentId title subjectId createdBy ownerId').lean();
}

// A request changed hands: tell the other side (docs/notifications.md).
// Each step is its own row (taken, delivered…): folded together, «taken» then
// «delivered» read as delivered twice. The same step again still collapses.
const tellAboutNeed = (need, step, toId, title, body, by) => notify([toId], {
  kind: 'request.status', title, body, link: '/editor/board', ref: `${need._id}:${step}`, actorName: by?.name || '',
}, { skip: by?.id });

const onLesson = (need) => (need.lessonTitle ? ` على «${need.lessonTitle}»` : '');

async function needFor(id) {
  if (typeof id !== 'string' || !OBJECT_ID.test(id)) return null;
  return Need.findById(id).lean();
}

export async function postNeed(user, { lessonId, blockId = null, kind, text, sketch = '' }) {
  if (!POSTED_KINDS.includes(kind) || !NEED_KINDS.includes(kind)) return fail('نوع الطلب غير معروف');
  const body = clean(text, NEED_TEXT_MAX);
  if (body.length < NEED_TEXT_MIN) return fail(`صف ما تحتاجه (${NEED_TEXT_MIN} أحرف على الأقل)`);
  await connectDB();
  const lesson = await lessonFor(lessonId);
  if (!lesson) return fail('الدرس غير موجود', 404);
  if (!canPost(user, lesson.subjectId)) return fail('يطلب المساعدة أعضاء المادة', 403);
  // A widget request carries a sketch or an example, as a link (C5); one open request per block.
  const sketchLink = kind === 'widget' ? cleanLink(sketch) : '';
  if (sketchLink === null) return fail('رابط الرسم غير صالح');
  if (kind === 'widget' && typeof blockId === 'string' && blockId
    && await Need.exists({ kind: 'widget', blockId, status: { $in: ['open', 'taken', 'delivered'] } })) {
    return fail('على هذا العنصر طلب مفتوح', 409, 'already');
  }

  const need = await Need.create({
    kind, subjectId: lesson.subjectId, lessonId: lesson.contentId, lessonTitle: lesson.title || '',
    blockId: typeof blockId === 'string' && blockId ? blockId.slice(0, 80) : null,
    text: body, skill: NEED_KIND_INFO[kind].skill, sketch: sketchLink,
    postedBy: user.id, postedName: user.name || '',
  });
  return { ok: true, id: String(need._id) };
}

export async function takeNeed(user, id) {
  if (isAdmin(user)) return fail('سجّل الدخول كعضو لتأخذ طلباً', 403);
  await connectDB();
  const need = await needFor(id);
  if (!need) return fail('الطلب غير موجود', 404);
  if (idOf(need.postedBy) === idOf(user.id)) return fail('هذا طلبك', 400, 'own');
  // Only an open need can be taken; two people pressing at once, one wins.
  const r = await Need.updateOne(
    { _id: need._id, status: 'open' },
    { $set: { status: 'taken', takenBy: user.id, takenName: user.name || '', takenAt: new Date(), returnNote: '' } },
  );
  if (!r.modifiedCount) return fail('أخذه غيرك', 409, 'taken');
  await tellAboutNeed(need, 'taken', need.postedBy, `طلبك${onLesson(need)} صار في يد ${user.name || 'زميل'}`, need.text, user);
  return { ok: true };
}

const hasSkill = (user, skill) => !!skill && (user?.skills || []).includes(skill);

/** A specialist works for every team: approved, no subject, not a lead (C4). */
export const isSpecialist = (user) => !!user && user.role !== 'admin' && !user.subject && !user.lead?.active;

/**
 * May this person read a lesson read-only from the board? Anyone while a need
 * on it is live; a specialist or the owner always, to see where they can help.
 */
export async function canReadLesson(user, lessonId) {
  if (user?.role === 'admin' || isSpecialist(user)) return true;
  return !!(await Need.exists({ lessonId, status: { $in: ['open', 'taken', 'delivered'] } }));
}

/** A subject's lessons by unit and order, for a specialist to pick one to read. */
export async function lessonsToRead(subjectId) {
  const lessons = await Lesson.find({ subjectId }).select('contentId title unitContentId order').lean();
  return lessons
    .sort((a, b) => String(a.unitContentId).localeCompare(String(b.unitContentId), 'en', { numeric: true }) || (a.order ?? 0) - (b.order ?? 0))
    .map((l) => ({ id: l.contentId, title: l.title }));
}

/**
 * An illustrator takes an image request: it becomes a need of kind `image`,
 * taken by them, so they may upload for it (POST /api/media with needId).
 */
export async function takeImage(user, blockId) {
  if (isAdmin(user)) return fail('سجّل الدخول كعضو', 403);
  if (!hasSkill(user, 'illustration')) return fail('تأخذ الصور من مهارتها الرسم والتصميم', 403);
  await connectDB();
  const request = (await openImageRequests()).find((r) => r.blockId === blockId);
  if (!request) return fail('الطلب لم يعد مفتوحاً', 404);
  if (await Need.exists({ kind: 'image', blockId, status: { $in: ['open', 'taken', 'delivered'] } })) {
    return fail('أخذه غيرك', 409, 'taken');
  }
  const lesson = await lessonFor(request.lessonId);
  const need = await Need.create({
    kind: 'image', subjectId: request.subjectId, lessonId: request.lessonId, blockId,
    lessonTitle: request.title || '', text: clean(request.note, NEED_TEXT_MAX) || 'صورة للدرس', skill: 'illustration',
    status: 'taken', takenBy: user.id, takenName: user.name || '', takenAt: new Date(),
    postedBy: lesson ? lessonOwnerId(lesson) : user.id, postedName: '',
  });
  return { ok: true, id: String(need._id) };
}

/** The one who took it gives it back to the board. */
export async function releaseNeed(user, id) {
  await connectDB();
  const r = await Need.updateOne(
    { _id: OBJECT_ID.test(String(id)) ? id : null, status: 'taken', takenBy: user.id },
    { $set: { status: 'open', takenBy: null, takenName: '', takenAt: null, returnNote: '' } },
  );
  return r.modifiedCount ? { ok: true } : fail('لم تأخذ هذا الطلب', 409);
}

export async function deliverNeed(user, id, { delivery, link, mediaId }) {
  const words = clean(delivery, DELIVERY_MAX);
  if (words.length < NEED_TEXT_MIN) return fail('اكتب ما سلّمته في سطرين');
  let href = cleanLink(link);
  if (href === null) return fail('الرابط غير صالح');
  await connectDB();
  const need = await needFor(String(id));
  if (!need || need.status !== 'taken' || idOf(need.takenBy) !== idOf(user.id)) return fail('لم تأخذ هذا الطلب', 409);
  // An image is delivered as the upload made for it.
  let media = null;
  if (need.kind === 'image') {
    media = typeof mediaId === 'string'
      ? await Media.findOne({ contentId: mediaId, uploadedBy: idOf(user.id), subjectId: need.subjectId }).select('contentId url').lean()
      : null;
    if (!media) return fail('ارفع الصورة أولاً');
    href = media.url;
  }
  // A widget is delivered as its code, saved on its page and checked (C5).
  if (need.kind === 'widget') {
    const sent = await submitCode(user, need);
    if (!sent.ok) return sent;
    href = '';
  }
  const r = await Need.updateOne(
    { _id: need._id, status: 'taken', takenBy: user.id },
    { $set: { status: 'delivered', delivery: words, link: href, mediaId: media?.contentId || null, deliveredAt: new Date() } },
  );
  if (!r.modifiedCount) return fail('لم تأخذ هذا الطلب', 409);
  await tellAboutNeed(need, 'delivered', need.postedBy, `سُلّم طلبك${onLesson(need)}`, words, user);
  return { ok: true };
}

/** Accept a delivery (credits the helper) or send it back with a line on why. */
export async function decideNeed(user, id, { decision, note }) {
  if (!['accept', 'return'].includes(decision)) return fail('قرار غير معروف');
  await connectDB();
  const need = await needFor(id);
  if (!need) return fail('الطلب غير موجود', 404);
  if (need.status !== 'delivered') return fail('لم يُسلَّم بعد', 409);
  const lesson = await lessonFor(need.lessonId);
  if (!canDecide(user, need, lesson)) return fail('يقبله قائد المادة أو صاحب الدرس', 403);

  if (decision === 'return') {
    const why = clean(note, RETURN_MAX);
    if (why.length < 5) return fail('اكتب سطراً عمّا ينقص');
    await Need.updateOne({ _id: need._id, status: 'delivered' }, { $set: { status: 'taken', returnNote: why } });
    if (need.kind === 'widget') await codeDecided(need._id, 'return');
    await tellAboutNeed(need, 'sentBack', need.takenBy, `أُعيد إليك ما سلّمته${onLesson(need)}`, why, user);
    return { ok: true };
  }

  const r = await Need.updateOne(
    { _id: need._id, status: 'delivered' },
    { $set: { status: 'accepted', acceptedBy: isAdmin(user) ? null : user.id, closedAt: new Date() } },
  );
  if (!r.modifiedCount) return fail('قُرّر من قبل', 409);
  if (lesson) await creditLesson(lesson.contentId, { contributorId: need.takenBy, name: need.takenName, kind: creditKindOf(need) });
  await tellAboutNeed(need, 'accepted', need.takenBy, `قُبل ما سلّمته${onLesson(need)}`, 'صار اسمك بين من ساهموا في الدرس.', user);
  if (need.kind === 'widget') await codeDecided(need._id, 'accept');
  // An accepted image goes into the subject's library, ready for the block.
  if (need.kind === 'image' && need.mediaId) {
    await Media.updateOne(
      { contentId: need.mediaId, status: 'pending' },
      { $set: { status: 'approved', review: { by: idOf(user.id), byName: user.name || 'المشرف', at: new Date(), reason: '' } } },
    );
  }
  await recordAudit({ id: user.id, name: user.name, kind: isAdmin(user) ? 'admin' : leadCan(user, 'canReview', need.subjectId) ? 'lead' : 'member' }, {
    action: 'need.accept', subjectId: need.subjectId,
    target: { kind: 'lesson', id: need.lessonId, label: need.lessonTitle },
    meta: { kind: need.kind, helper: need.takenName },
  });
  return { ok: true };
}

export async function closeNeed(user, id) {
  await connectDB();
  const need = await needFor(id);
  if (!need) return fail('الطلب غير موجود', 404);
  if (['accepted', 'closed'].includes(need.status)) return fail('أُغلق من قبل', 409);
  const lesson = await lessonFor(need.lessonId);
  if (!canClose(user, need, lesson)) return fail('يغلقه من طلبه أو قائد المادة', 403);
  await Need.updateOne({ _id: need._id }, { $set: { status: 'closed', closedAt: new Date() } });
  return { ok: true };
}

// ─── Bridges ──────────────────────────────────────────────────────────────────

export async function proposeBridge(user, { from, to, note }) {
  if (isAdmin(user)) return fail('سجّل الدخول كعضو', 403);
  const words = clean(note, BRIDGE_NOTE_MAX);
  if (words.length < BRIDGE_NOTE_MIN) return fail('اكتب سطراً عن كيف يلتقيان');
  if (typeof from !== 'string' || typeof to !== 'string' || from === to) return fail('اختر مفهومين');
  await connectDB();
  const concepts = await Concept.find({ contentId: { $in: [from, to] }, status: { $ne: 'archived' } })
    .select('contentId subjectId titleAr').lean();
  const a = concepts.find((c) => c.contentId === from);
  const b = concepts.find((c) => c.contentId === to);
  if (!a || !b) return fail('المفهوم غير موجود', 404);
  if (a.subjectId === b.subjectId) return fail('الجسر بين مادتين مختلفتين');
  if (await Bridge.exists({ $or: [{ fromConcept: from, toConcept: to }, { fromConcept: to, toConcept: from }] })) {
    return fail('اقتُرح هذا الجسر من قبل', 409, 'already');
  }
  const bridge = await Bridge.create({
    fromSubject: a.subjectId, fromConcept: a.contentId, fromTitle: a.titleAr,
    toSubject: b.subjectId, toConcept: b.contentId, toTitle: b.titleAr,
    note: words, proposedBy: user.id, proposedName: user.name || '',
  });
  return { ok: true, id: String(bridge._id) };
}

/** The other subject's lead accepts or declines; accepting marks the proposer. */
export async function decideBridge(user, id, decision) {
  if (!['accepted', 'declined'].includes(decision)) return fail('قرار غير معروف');
  await connectDB();
  const bridge = typeof id === 'string' && OBJECT_ID.test(id) ? await Bridge.findById(id).lean() : null;
  if (!bridge) return fail('الجسر غير موجود', 404);
  if (!leadCan(user, 'canReview', bridge.toSubject)) return fail('يقبله قائد المادة الأخرى', 403);
  const r = await Bridge.updateOne(
    { _id: bridge._id, status: 'pending' },
    { $set: { status: decision, decidedBy: isAdmin(user) ? null : user.id, decidedAt: new Date() } },
  );
  if (!r.modifiedCount) return fail('قُرّر من قبل', 409);
  if (decision === 'accepted') {
    await awardMark({
      kind: 'bridge', toId: bridge.proposedBy, ref: String(bridge._id), subjectId: bridge.fromSubject,
      reason: `«${bridge.fromTitle}» في ${subjectName(bridge.fromSubject)} و«${bridge.toTitle}» في ${subjectName(bridge.toSubject)}`,
    });
    await recordAudit({ id: user.id, name: user.name, kind: isAdmin(user) ? 'admin' : 'lead' }, {
      action: 'bridge.accept', subjectId: bridge.toSubject,
      target: { kind: 'concept', id: bridge.toConcept, label: bridge.toTitle },
      meta: { from: bridge.fromConcept, by: bridge.proposedName },
    });
  }
  return { ok: true };
}

// ─── Reading the board ────────────────────────────────────────────────────────

/** A need as the board shows it, with what this viewer may do to it. */
export function shapeNeed(n, user, { ownLessons = new Set() } = {}) {
  const me = idOf(user?.id);
  const decides = leadCan(user, 'canReview', n.subjectId) || ownLessons.has(n.lessonId);
  const forMe = hasSkill(user, n.skill);
  return {
    id: idOf(n._id), kind: n.kind, label: NEED_KIND_INFO[n.kind]?.label || n.kind,
    subjectId: n.subjectId, subject: subjectName(n.subjectId),
    lessonId: n.lessonId, lessonTitle: n.lessonTitle, blockId: n.blockId,
    text: n.text, sketch: n.sketch || '', status: n.status, at: n.at,
    postedBy: n.postedName, takenBy: n.takenName || null,
    delivery: n.delivery || '', link: n.link || '', returnNote: n.returnNote || '',
    mine: n.kind !== 'image' && idOf(n.postedBy) === me, taker: idOf(n.takenBy) === me, forMe,
    can: {
      take: n.status === 'open' && idOf(n.postedBy) !== me && !isAdmin(user) && (n.kind !== 'image' || forMe),
      decide: n.status === 'delivered' && decides,
      close: ['open', 'taken'].includes(n.status) && (idOf(n.postedBy) === me || decides),
    },
  };
}

// ─── Work not tied to a lesson ────────────────────────────────────────────────

/** A member logs work outside the lessons; a lead or the owner confirms it. */
export async function logWork(user, { kind, text, link }) {
  if (isAdmin(user)) return fail('سجّل الدخول كعضو', 403);
  if (!WORK_KINDS.includes(kind)) return fail('نوع العمل غير معروف');
  const words = clean(text, WORK_TEXT_MAX);
  if (words.length < WORK_TEXT_MIN) return fail('اكتب ما فعلته في سطرين');
  const href = cleanLink(link);
  if (href === null) return fail('الرابط غير صالح');
  await connectDB();
  if ((await Contribution.countDocuments({ who: user.id, status: 'pending' })) >= 5) {
    return fail('لك خمسة أعمال تنتظر التأكيد. انتظر قبل أن تضيف غيرها.', 429);
  }
  const w = await Contribution.create({ who: user.id, whoName: user.name || '', kind, text: words, link: href });
  return { ok: true, id: String(w._id) };
}

/** Any active lead, or the owner, confirms or declines logged work. */
export const canConfirmWork = (user) => isAdmin(user) || !!user?.lead?.active;

export async function decideWork(user, id, decision) {
  if (!['confirmed', 'declined'].includes(decision)) return fail('قرار غير معروف');
  if (!canConfirmWork(user)) return fail('يؤكده قائد أو المشرف', 403);
  if (typeof id !== 'string' || !OBJECT_ID.test(id)) return fail('العمل غير موجود', 404);
  await connectDB();
  const work = await Contribution.findById(id).lean();
  if (!work) return fail('العمل غير موجود', 404);
  if (idOf(work.who) === idOf(user.id)) return fail('عملك يؤكده غيرك', 403);
  const r = await Contribution.updateOne(
    { _id: work._id, status: 'pending' },
    { $set: { status: decision, decidedBy: idOf(user.id), decidedByName: user.name || 'المشرف', decidedAt: new Date() } },
  );
  if (!r.modifiedCount) return fail('قُرّر من قبل', 409);
  if (decision === 'confirmed') {
    await recordAudit({ id: user.id, name: user.name, kind: isAdmin(user) ? 'admin' : 'lead' }, {
      action: 'work.confirm', subjectId: user.subject || '',
      target: { kind: 'contributor', id: work.who, label: work.whoName },
      meta: { kind: work.kind, text: work.text },
    });
  }
  return { ok: true };
}

const shapeWork = (w) => ({
  id: idOf(w._id), kind: w.kind, label: WORK_LABEL[w.kind] || w.kind, text: w.text, link: w.link || '',
  status: w.status, who: w.whoName, at: w.at, by: w.decidedByName || null,
});

/** A person's confirmed work, for the profile and the certificate. */
export async function confirmedWork(contributorId, limit = 30) {
  await connectDB();
  const rows = await Contribution.find({ who: contributorId, status: 'confirmed' }).sort({ at: -1 }).limit(limit).lean();
  return rows.map(shapeWork);
}

/**
 * Everything the board shows, in one read: the open and moving needs (those
 * matching my skills first, then my subject's), what this viewer took, image
 * requests not yet taken, bridges waiting for this lead plus the latest
 * accepted, my logged work, and the work waiting for a lead's confirmation.
 */
export async function readBoard(user) {
  await connectDB();
  const leadSubject = user?.lead?.active && user.lead.canReview ? user.subject : null;
  const [needs, images, pending, accepted, owned, myWork, workQueue] = await Promise.all([
    Need.find({ status: { $in: ['open', 'taken', 'delivered'] } }).sort({ at: -1 }).limit(200).lean(),
    openImageRequests(),
    isAdmin(user) || leadSubject
      ? Bridge.find({ status: 'pending', ...(isAdmin(user) ? {} : { toSubject: leadSubject }) }).sort({ at: 1 }).limit(50).lean()
      : [],
    Bridge.find({ status: 'accepted' }).sort({ decidedAt: -1 }).limit(20).lean(),
    isAdmin(user) ? [] : Lesson.find({ $or: [{ ownerId: user.id }, { ownerId: null, createdBy: user.id }] }).select('contentId').lean(),
    isAdmin(user) ? [] : Contribution.find({ who: user.id }).sort({ at: -1 }).limit(20).lean(),
    canConfirmWork(user) ? Contribution.find({ status: 'pending', who: { $ne: user.id } }).sort({ at: 1 }).limit(50).lean() : [],
  ]);
  const ownLessons = new Set(owned.map((l) => l.contentId));
  const mySubject = user?.subject || null;
  const rank = (n) => (n.forMe ? 0 : n.subjectId === mySubject ? 1 : 2);
  const shaped = needs.map((n) => shapeNeed(n, user, { ownLessons })).sort((a, b) => rank(a) - rank(b));
  const takenBlocks = new Set(needs.filter((n) => n.kind === 'image').map((n) => n.blockId));
  const illustrator = hasSkill(user, 'illustration') && !isAdmin(user);
  const bridge = (b) => ({
    id: idOf(b._id), note: b.note, by: b.proposedName, at: b.at,
    from: { id: b.fromConcept, title: b.fromTitle, subject: subjectName(b.fromSubject) },
    to: { id: b.toConcept, title: b.toTitle, subject: subjectName(b.toSubject) },
  });
  return {
    needs: shaped,
    images: images.filter((r) => !takenBlocks.has(r.blockId)).map((r) => ({
      blockId: r.blockId, lessonId: r.lessonId, lessonTitle: r.title, note: r.note,
      subjectId: r.subjectId, subject: subjectName(r.subjectId), at: r.at, canTake: illustrator,
    })),
    bridges: { pending: pending.map(bridge), accepted: accepted.map(bridge) },
    work: { mine: myWork.map(shapeWork), queue: workQueue.map(shapeWork), canConfirm: canConfirmWork(user) },
    skills: user?.skills || [],
  };
}

/**
 * What became of the member's own board requests, for «الآن» on their
 * dashboard (read with /api/contributors/activity, no request of its own):
 * open, taken (by whom), or delivered and waiting for them to look.
 */
export async function myRequests(userId, limit = 5) {
  await connectDB();
  const rows = await Need.find({ postedBy: userId, status: { $in: ['open', 'taken', 'delivered'] } })
    .select('kind lessonId lessonTitle status takenName at takenAt deliveredAt')
    .sort({ at: 1 }).limit(limit).lean();
  return rows.map((n) => ({
    id: String(n._id), kind: n.kind, lessonId: n.lessonId, lessonTitle: n.lessonTitle || '',
    status: n.status, takenName: n.takenName || '', at: n.at, takenAt: n.takenAt, deliveredAt: n.deliveredAt,
  }));
}
