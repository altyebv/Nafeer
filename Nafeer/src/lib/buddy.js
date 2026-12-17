import { after } from 'next/server';
import { connectDB } from '@/lib/db';
import { Buddy } from '@/lib/models/Buddy';
import { Contributor } from '@/lib/models/Contributor';
import { Lesson } from '@/lib/models/Lesson';
import { Testimonial } from '@/lib/models/Testimonial';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { isPaused, normaliseLead } from '@/lib/leads';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── The buddy (docs/together.md C6) ──────────────────────────────────────────
// Every newcomer is paired with a volunteer from a different subject, on
// purpose: someone to ask who is not judging their work. Until the newcomer's
// first approved lesson; then a moment for both, the «مرافق» seal for the
// buddy, and an invitation to write a line about them. Talking stays in
// WhatsApp: Nafeer shows who, and links there.
//
// Nothing polls. Pairings are made, checked and ended when someone reads
// their dashboard (it already makes one request), when a lesson is approved,
// or when a lead changes one.

const DAY_MS = 86_400_000;
/** A volunteer guides at most this many newcomers at once. */
export const MAX_LOAD = 2;
/** The buddy alone is told when their newcomer has been quiet this long. */
export const QUIET_DAYS = 7;
/** The invitation to write about one's buddy stays this long. */
export const INVITE_DAYS = 30;
export const HELLO_MAX = 140;
/** On the lead's list, «new» means joined this recently (or still paired). */
export const NEWCOMER_DAYS = 30;

const fail = (error, status = 400, code = null) => ({ ok: false, status, error, code });
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const subjectName = (id) => SUBJECTS_BY_ID[id]?.nameAr || '';
const idOf = (v) => (v == null ? '' : String(v));

// ─── Pure rules ───────────────────────────────────────────────────────────────

/**
 * A WhatsApp number as stored: digits only, international form (country code
 * first, no leading 0). `null` when it cannot be one; '' clears it.
 */
export function cleanWhatsapp(v) {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  let d = raw.replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  if (!/^[1-9]\d{7,14}$/.test(d)) return null;
  return d;
}

/** A chat with them, opened from Nafeer. */
export const waLink = (digits, text = '') =>
  (digits ? `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null);

/** Who may be a newcomer: a member of a subject who is not a lead. */
const isRecent = (at, now) => !!at && now.getTime() - new Date(at).getTime() < NEWCOMER_DAYS * DAY_MS;

export const canBeNewcomer = (c) =>
  !!c && c.status === 'approved' && !!c.subject && !normaliseLead(c.lead, c.subject);

/**
 * The volunteer to pair a newcomer with: another subject, not paused, below
 * MAX_LOAD; the least busy first, then the one who waited longest since
 * their last pairing. `loads`: Map id → { open, lastAt }.
 */
export function pickBuddy(newcomer, volunteers, loads = new Map(), now = new Date()) {
  const me = idOf(newcomer._id ?? newcomer.id);
  const pool = volunteers.filter((v) => {
    const id = idOf(v._id ?? v.id);
    return id !== me && v.subject && v.subject !== newcomer.subject
      && !isPaused(v.paused, now) && (loads.get(id)?.open || 0) < MAX_LOAD;
  });
  pool.sort((a, b) => {
    const la = loads.get(idOf(a._id ?? a.id)) || {};
    const lb = loads.get(idOf(b._id ?? b.id)) || {};
    if ((la.open || 0) !== (lb.open || 0)) return (la.open || 0) - (lb.open || 0);
    const ta = la.lastAt ? new Date(la.lastAt).getTime() : 0;
    const tb = lb.lastAt ? new Date(lb.lastAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return idOf(a._id ?? a.id) < idOf(b._id ?? b.id) ? -1 : 1;
  });
  return pool[0] || null;
}

/**
 * The newcomer's way to a first lesson, as words, not a gauge: no percent
 * and no date. `lessons`: their own, `{ title, status, reviewState }`.
 */
export function pathSteps(lessons = [], stats = {}) {
  const first = lessons[0];
  // Sent once is sent: a lesson returned with notes was still sent.
  const sent = lessons.some((l) => ['review', 'approved'].includes(l.status) || l.revising
    || l.reviewState?.submittedAt || l.reviewState?.returned || (l.reviewState?.round || 0) > 0);
  return [
    { key: 'chose', label: first ? `اخترت درسك: «${first.title || 'درس'}»` : 'اختر درسك الأول', done: !!first },
    { key: 'wrote', label: 'كتبت أول ما فيه', done: (stats.blocksAdded || 0) > 0 },
    { key: 'sent', label: 'أرسلته للمراجعة', done: sent },
    { key: 'approved', label: 'اعتُمد', done: lessons.some((l) => l.status === 'approved' || l.revising) },
  ];
}

/** Where a newcomer is, in one line for their buddy. */
export function stepLine(steps) {
  const done = steps.filter((s) => s.done);
  if (!done.length) return 'لم يختر درسه بعد';
  const last = done[done.length - 1];
  return {
    chose: last.label.replace('اخترت درسك', 'اختار درسه'),
    wrote: 'بدأ الكتابة في درسه',
    sent: 'أرسل درسه للمراجعة',
    approved: 'اعتُمد درسه',
  }[last.key];
}

/** Their buddy should know: nothing from the newcomer for QUIET_DAYS. */
export function isQuiet(pair, lastActiveAt, now = new Date()) {
  const since = Math.max(new Date(pair.startedAt).getTime(), lastActiveAt ? new Date(lastActiveAt).getTime() : 0);
  return now.getTime() - since >= QUIET_DAYS * DAY_MS;
}

// ─── Reads ────────────────────────────────────────────────────────────────────

const ownLessons = (id) => ({
  $or: [{ ownerId: id }, { ownerId: null, createdBy: id }],
  status: { $ne: 'archived' },
});

/** Their first approved lesson, if any. */
const approvedLessonOf = (id) => Lesson.findOne({
  $and: [
    { $or: [{ ownerId: id }, { ownerId: null, createdBy: id }] },
    { $or: [{ status: 'approved' }, { revising: true }] },
  ],
}).select('contentId title').sort({ reviewedAt: 1 }).lean();

/** Volunteers who may guide a newcomer of `subject`. */
export async function volunteersFor(subject) {
  const people = await Contributor.find({
    status: 'approved', onboarded: true, 'buddy.welcomes': true,
    subject: { $nin: ['', subject] }, ...REAL_PEOPLE,
  }).select('name username subject paused lead buddy.hello').lean();
  if (!people.length) return { people: [], loads: new Map() };

  // Experienced: a lead, or someone with an approved lesson.
  const ids = people.map((p) => p._id);
  const [authors, pairs] = await Promise.all([
    Lesson.aggregate([
      { $match: { $or: [{ status: 'approved' }, { revising: true }] } },
      { $project: { who: { $ifNull: ['$ownerId', '$createdBy'] } } },
      { $match: { who: { $in: ids } } },
      { $group: { _id: '$who' } },
    ]),
    Buddy.aggregate([
      { $match: { buddyId: { $in: ids } } },
      { $group: { _id: '$buddyId', open: { $sum: { $cond: [{ $eq: ['$endedAt', null] }, 1, 0] } }, lastAt: { $max: '$startedAt' } } },
    ]),
  ]);
  const wrote = new Set(authors.map((a) => idOf(a._id)));
  const loads = new Map(pairs.map((p) => [idOf(p._id), { open: p.open, lastAt: p.lastAt }]));
  return {
    people: people.filter((p) => wrote.has(idOf(p._id)) || normaliseLead(p.lead, p.subject)),
    loads,
  };
}

// ─── Changes ──────────────────────────────────────────────────────────────────

async function startPairing(newcomer, buddy, pairedBy = null) {
  return Buddy.create({
    newcomerId: newcomer._id, buddyId: buddy._id,
    newcomerSubject: newcomer.subject || '', buddySubject: buddy.subject || '',
    pairedBy, startedAt: new Date(),
  });
}

/**
 * End an open pairing. A first approved lesson earns the buddy «مرافق»
 * (ref: the newcomer, so one per person guided) and marks «المسيرة» stale.
 */
export async function endPairing(pair, reason, { by = null, lessonId = null } = {}) {
  const res = await Buddy.updateOne(
    { _id: pair._id, endedAt: null },
    { $set: { endedAt: new Date(), endReason: reason, endedBy: by, lessonId } },
  );
  if (!res.modifiedCount || reason !== 'first-lesson') return res;
  const [{ awardMark }, { markCommunityStale }, newcomer] = await Promise.all([
    import('@/lib/honours'),
    import('@/lib/community'),
    Contributor.findById(pair.newcomerId).select('name').lean(),
  ]);
  await awardMark({
    kind: 'buddy', toId: pair.buddyId, ref: idOf(pair.newcomerId),
    subjectId: pair.buddySubject || null, reason: firstName(newcomer?.name),
  });
  await markCommunityStale();
  return res;
}

/**
 * After an approval: the author's pairing ends, if this was their first.
 * Never throws into the approval, whose work is done.
 */
export async function buddyAfterApproval(authorId, lessonId) {
  try {
    if (!authorId) return;
    await connectDB();
    const pair = await Buddy.findOne({ newcomerId: authorId, endedAt: null }).lean();
    if (pair) await endPairing(pair, 'first-lesson', { lessonId });
  } catch (e) {
    console.warn('[buddy after approval]', e.message);
  }
}

/** Pair a newcomer now, if a volunteer is free. Returns the pairing or null. */
async function matchNewcomer(newcomer) {
  const { people, loads } = await volunteersFor(newcomer.subject);
  const buddy = pickBuddy(newcomer, people, loads);
  return buddy ? startPairing(newcomer, buddy) : null;
}

/** A buddy who can no longer guide: paused, or no longer an approved member. */
const gone = (b, now) => !b || b.status !== 'approved' || isPaused(b.paused, now);

// ─── The dashboard ────────────────────────────────────────────────────────────

/**
 * What the dashboard shows of the buddy, read with its existing request:
 *
 *   mine    the newcomer's buddy: name, subject, hello, WhatsApp link, steps
 *   guiding the newcomers they guide: where each is, quiet or not
 *   invite  after a first lesson: write a line about your buddy
 *
 * As the newcomer reads it, their pairing is checked: ended by a first
 * approved lesson, replaced when the buddy is paused or gone, and made when
 * they have none and a volunteer is free.
 */
export async function buddyForDashboard(userId, now = new Date()) {
  await connectDB();
  const me = await Contributor.findById(userId)
    .select('name subject status lead onboarded stats.blocksAdded buddy').lean();
  if (!me) return null;
  const out = { mine: null, guiding: [], invite: null, ask: false, welcomes: !!me.buddy?.welcomes };

  if (canBeNewcomer(me)) out.mine = await newcomerSide(me, now);
  out.guiding = await buddySide(me, now);
  out.invite = await inviteFor(me, now);
  out.ask = await shouldAsk(me);
  return out;
}

/**
 * «تحب ترحّب بالجدد؟», asked once, of someone who knows the way: a lead, or
 * a member with an approved lesson. Without it nobody volunteers, and every
 * newcomer would wait for a buddy who never comes.
 */
async function shouldAsk(me) {
  if (me.status !== 'approved' || !me.subject || me.buddy?.welcomes || me.buddy?.askedAt) return false;
  if (normaliseLead(me.lead, me.subject)) return true;
  return !!(await approvedLessonOf(me._id));
}

async function newcomerSide(me, now) {
  let pair = await Buddy.findOne({ newcomerId: me._id, endedAt: null }).lean();
  const approved = await approvedLessonOf(me._id);
  if (approved) {
    if (pair) await endPairing(pair, 'first-lesson', { lessonId: approved.contentId });
    return null;
  }

  let buddy = pair ? await Contributor.findById(pair.buddyId).select('name username subject status paused buddy').lean() : null;
  if (pair && gone(buddy, now)) {
    await endPairing(pair, 'replaced', { by: 'system' });
    pair = null;
    buddy = null;
  }
  if (!pair) {
    // Someone who ended their own pairing is not given another.
    const declined = await Buddy.exists({ newcomerId: me._id, endReason: 'ended', endedBy: idOf(me._id) });
    if (declined) return { none: 'declined' };
    pair = await matchNewcomer(me);
    if (!pair) return { none: 'nobody' };
    buddy = await Contributor.findById(pair.buddyId).select('name username subject buddy').lean();
  }

  const lessons = await Lesson.find(ownLessons(me._id)).select('title status revising reviewState').sort({ createdAt: 1 }).lean();
  return {
    pairId: idOf(pair._id),
    since: pair.startedAt,
    buddy: {
      name: buddy.name, firstName: firstName(buddy.name), username: buddy.username || null,
      subject: subjectName(buddy.subject), hello: buddy.buddy?.hello || '',
      whatsapp: waLink(buddy.buddy?.whatsapp, `السلام عليكم ${firstName(buddy.name)}، أنا ${firstName(me.name)} من نفير.`),
    },
    steps: pathSteps(lessons, me.stats || {}),
  };
}

async function buddySide(me, now) {
  const pairs = await Buddy.find({ buddyId: me._id, endedAt: null }).lean();
  if (!pairs.length) return [];
  const ids = pairs.map((p) => p.newcomerId);
  const [people, lessons] = await Promise.all([
    Contributor.find({ _id: { $in: ids } }).select('name subject stats.lastActiveAt stats.blocksAdded buddy.whatsapp').lean(),
    Lesson.find({ $or: [{ ownerId: { $in: ids } }, { ownerId: null, createdBy: { $in: ids } }], status: { $ne: 'archived' } })
      .select('title status revising reviewState ownerId createdBy').sort({ createdAt: 1 }).lean(),
  ]);
  const byId = new Map(people.map((p) => [idOf(p._id), p]));
  return pairs.map((pair) => {
    const p = byId.get(idOf(pair.newcomerId));
    if (!p) return null;
    const theirs = lessons.filter((l) => idOf(l.ownerId || l.createdBy) === idOf(p._id));
    return {
      pairId: idOf(pair._id),
      since: pair.startedAt,
      name: p.name, firstName: firstName(p.name), subject: subjectName(p.subject),
      line: stepLine(pathSteps(theirs, p.stats || {})),
      lastActiveAt: p.stats?.lastActiveAt || null,
      quiet: isQuiet(pair, p.stats?.lastActiveAt, now),
      whatsapp: waLink(p.buddy?.whatsapp, `السلام عليكم ${firstName(p.name)}، أنا ${firstName(me.name)}، مرافقك في نفير.`),
    };
  }).filter(Boolean);
}

async function inviteFor(me, now) {
  const pair = await Buddy.findOne({
    newcomerId: me._id, endReason: 'first-lesson', inviteDone: false,
    endedAt: { $gte: new Date(now.getTime() - INVITE_DAYS * DAY_MS) },
  }).sort({ endedAt: -1 }).lean();
  if (!pair) return null;
  const [buddy, wrote] = await Promise.all([
    Contributor.findById(pair.buddyId).select('name username status').lean(),
    Testimonial.exists({ fromId: me._id, toId: pair.buddyId }),
  ]);
  if (!buddy?.username || buddy.status !== 'approved' || wrote) return null;
  return { pairId: idOf(pair._id), name: buddy.name, firstName: firstName(buddy.name), username: buddy.username };
}

// ─── What either of them does ─────────────────────────────────────────────────

/** End it («أنهِ المرافقة»), or put the invitation away. */
export async function buddyAction(user, { action, pairId }) {
  // The answer to «تحب ترحّب بالجدد؟»: yes turns on «أرحّب بالجدد» (the same
  // switch as in «ملفي»); either way they are not asked again.
  if (action === 'welcome' || action === 'not-now') {
    await connectDB();
    await Contributor.updateOne({ _id: user.id }, { $set: {
      'buddy.askedAt': new Date(), ...(action === 'welcome' && { 'buddy.welcomes': true }),
    } });
    return { ok: true };
  }
  if (!/^[a-f\d]{24}$/i.test(String(pairId || ''))) return fail('المعرّف غير صالح');
  await connectDB();
  const pair = await Buddy.findById(pairId).lean();
  const me = idOf(user.id);
  if (!pair || (idOf(pair.newcomerId) !== me && idOf(pair.buddyId) !== me)) return fail('غير موجودة', 404);

  if (action === 'end') {
    if (pair.endedAt) return fail('انتهت من قبل', 409);
    await endPairing(pair, 'ended', { by: me });
    return { ok: true };
  }
  if (action === 'invite-done') {
    if (idOf(pair.newcomerId) !== me) return fail('غير موجودة', 404);
    await Buddy.updateOne({ _id: pair._id }, { $set: { inviteDone: true } });
    return { ok: true };
  }
  return fail('إجراء غير معروف');
}

// ─── The lead's team page ─────────────────────────────────────────────────────

/**
 * The subject's newcomers and their buddies, and the volunteers a lead can
 * choose from. Read with the team page's request.
 */
export async function teamBuddies(subjectId, now = new Date()) {
  await connectDB();
  const people = await Contributor.find({ subject: subjectId, status: 'approved', onboarded: true, ...REAL_PEOPLE })
    .select('name subject status lead paused onboardedAt createdAt').lean();
  // Not everyone without an approved lesson is new: a paused member is not,
  // nor someone who joined weeks ago (unless a buddy still guides them).
  const paired = new Set((await Buddy.find({ endedAt: null }).select('newcomerId').lean()).map((p) => idOf(p.newcomerId)));
  const candidates = people.filter((p) => canBeNewcomer(p) && !isPaused(p.paused, now)
    && (paired.has(idOf(p._id)) || isRecent(p.onboardedAt || p.createdAt, now)));
  if (!candidates.length) return { newcomers: [], volunteers: [] };

  const ids = candidates.map((p) => p._id);
  const [approvedAuthors, pairs, vol] = await Promise.all([
    Lesson.aggregate([
      { $match: { subjectId, $or: [{ status: 'approved' }, { revising: true }] } },
      { $project: { who: { $ifNull: ['$ownerId', '$createdBy'] } } },
      { $match: { who: { $in: ids } } },
      { $group: { _id: '$who' } },
    ]),
    Buddy.find({ newcomerId: { $in: ids }, endedAt: null }).lean(),
    volunteersFor(subjectId),
  ]);
  const done = new Set(approvedAuthors.map((a) => idOf(a._id)));
  const newcomers = candidates.filter((p) => !done.has(idOf(p._id)));
  const pairOf = new Map(pairs.map((p) => [idOf(p.newcomerId), p]));
  const buddyIds = pairs.map((p) => p.buddyId);
  const buddies = buddyIds.length
    ? await Contributor.find({ _id: { $in: buddyIds } }).select('name subject status paused').lean()
    : [];
  const buddyOf = new Map(buddies.map((b) => [idOf(b._id), b]));

  return {
    newcomers: newcomers.map((n) => {
      const pair = pairOf.get(idOf(n._id));
      const b = pair ? buddyOf.get(idOf(pair.buddyId)) : null;
      return {
        id: idOf(n._id), name: n.name,
        buddy: b ? { id: idOf(b._id), name: b.name, subject: subjectName(b.subject), away: gone(b, now) } : null,
      };
    }),
    volunteers: vol.people
      .filter((v) => !isPaused(v.paused, now))
      .map((v) => ({ id: idOf(v._id), name: v.name, subject: subjectName(v.subject), open: vol.loads.get(idOf(v._id))?.open || 0 })),
  };
}

/** A lead sets a newcomer's buddy (a volunteer from another subject). */
export async function setBuddy({ subjectId, newcomerId, buddyId, actor }) {
  const ok24 = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));
  if (!ok24(newcomerId) || !ok24(buddyId)) return fail('المعرّف غير صالح');
  await connectDB();
  const newcomer = await Contributor.findOne({ _id: newcomerId, subject: subjectId, ...REAL_PEOPLE })
    .select('name subject status lead').lean();
  if (!canBeNewcomer(newcomer)) return fail('ليس عضواً جديداً في فريقك', 404);
  if (await approvedLessonOf(newcomer._id)) return fail('اعتُمد أول درس له، فانتهت المرافقة', 409);

  const { people } = await volunteersFor(subjectId);
  const buddy = people.find((v) => idOf(v._id) === String(buddyId));
  if (!buddy || isPaused(buddy.paused)) return fail('ليس متطوعاً متاحاً من مادة أخرى', 400);

  const open = await Buddy.findOne({ newcomerId: newcomer._id, endedAt: null }).lean();
  if (open && idOf(open.buddyId) === idOf(buddy._id)) return { ok: true, unchanged: true };
  if (open) await endPairing(open, 'replaced', { by: actor.id });
  await startPairing(newcomer, buddy, actor.id);

  const { recordAudit } = await import('@/lib/audit');
  await recordAudit(actor, {
    action: 'buddy.change', subjectId,
    target: { kind: 'contributor', id: newcomer._id, label: newcomer.name },
    meta: { buddy: buddy.name, buddySubject: buddy.subject, before: open ? idOf(open.buddyId) : null },
  });
  return { ok: true };
}

/** Called where an approval happens: after the response, never in its way. */
export function buddyAfterApprovalLater(authorId, lessonId) {
  try {
    after(() => buddyAfterApproval(authorId, lessonId));
  } catch {
    // Outside a request (a script): the newcomer's next dashboard read ends it.
  }
}
