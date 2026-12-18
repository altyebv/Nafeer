import crypto from 'crypto';
import { connectDB } from '@/lib/db';
import { Seal } from '@/lib/models/Seal';
import { Testimonial } from '@/lib/models/Testimonial';
import { Contributor } from '@/lib/models/Contributor';
import { Lesson } from '@/lib/models/Lesson';
import { Unit } from '@/lib/models/Unit';
import { Subject } from '@/lib/models/Subject';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { leadCan } from '@/lib/leads';
import { recordAudit } from '@/lib/audit';
import { notify } from '@/lib/notify';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { FRIEND_NAME } from '@/shared/leaving';

// ─── Honours on the profile (docs/together.md C2) ─────────────────────────────
// What someone gave, recorded where it can be seen. Not a game: no points, no
// levels, nothing to chase, nothing lost. Three kinds, told apart by their
// frame (the art is in public/honours/):
//
//   work     automatic, from facts: first approved lesson, a unit finished,
//            reached students
//   people   a colleague's seal with one line on why, 3 a month at most
//   service  «من المؤسسين», automatic, for everyone who joined before launch
//
// and the ijazah, a lead's own words about a member's work in their subject.
// Then testimonials (approved by the person they are about), what each owner
// hides, and the certificate link.

const DAY_MS = 86_400_000;

// Members who joined before this date are founders. Null until launch: every
// member is one. Setting it stops new awards; none already given is taken back.
export const FOUNDING_UNTIL = null;

export const SEALS_PER_MONTH = 3;
export const REASON_MIN = 10;
export const REASON_MAX = 140;
export const IJAZAH_MIN = 20;
export const IJAZAH_MAX = 280;
export const TESTIMONIAL_MAX = 200;

/** Every honour: its words, its picture and its frame. */
export const HONOURS = {
  'first-lesson': { word: 'أول درس', title: 'أول درس معتمد', art: 'first-lesson', frame: 'work' },
  unit:           { word: 'أتمّ وحدة', title: 'أتمّ وحدة', art: 'unit', frame: 'work' },
  reached:        { word: 'وصل للطلاب', title: 'وصل درسه إلى الطلاب', art: 'reached', frame: 'work' },
  bridge:         { word: 'جسر', title: 'مدّ جسراً بين مادتين', art: 'bridge', frame: 'work' },
  // Guided a newcomer to their first approved lesson (C6); ref: the newcomer.
  buddy:          { word: 'مرافق', title: 'رافق عضواً جديداً حتى أول درس له', art: 'buddy', frame: 'work' },
  help:           { word: 'وسام العون', title: 'وسام العون', art: 'from-people', frame: 'people' },
  mastery:        { word: 'وسام الإتقان', title: 'وسام الإتقان', art: 'from-people', frame: 'people' },
  patience:       { word: 'وسام الصبر', title: 'وسام الصبر', art: 'from-people', frame: 'people' },
  founder:        { word: 'من المؤسسين', title: 'من المؤسسين', art: 'founder', frame: 'service' },
  ijazah:         { word: 'إجازة', title: 'إجازة', art: 'ijazah', frame: 'ijazah' },
};
export const PEOPLE_SEALS = ['help', 'mastery', 'patience'];
export const HIDEABLE = ['stats', 'thanks', 'honours', 'testimonials'];

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const fail = (error, status = 400, code = null) => ({ ok: false, status, error, code });
const oneLine = (t, max) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const subjectName = (id) => SUBJECTS_BY_ID[id]?.nameAr || '';
const monthStart = (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

// ─── Marks of the work and of service: awarded from facts ─────────────────────

const isApproved = (l) => l.status === 'approved' || l.revising === true;
const authorOf = (l) => String(l.ownerId || l.createdBy || '');

/**
 * The automatic marks the facts call for, as { kind, toId, ref, subjectId,
 * reason, at }. Pure: `lessons` are every non-archived lesson, `people` a Map
 * of real approved members (id → { createdAt }), `published` subjectId →
 * last publish date, `units` contentId → title.
 */
export function workMarks({ lessons, people, published = new Map(), units = new Map(), foundingUntil = FOUNDING_UNTIL }) {
  const out = [];
  const mine = new Map();
  for (const l of lessons) {
    if (!isApproved(l) || !l.reviewedAt) continue;
    const who = authorOf(l);
    if (!people.has(who)) continue;
    if (!mine.has(who)) mine.set(who, []);
    mine.get(who).push(l);
  }

  for (const [who, ls] of mine) {
    const sorted = [...ls].sort((a, b) => new Date(a.reviewedAt) - new Date(b.reviewedAt));
    const first = sorted[0];
    out.push({ kind: 'first-lesson', toId: who, ref: first.contentId, subjectId: first.subjectId, reason: first.title || '', at: new Date(first.reviewedAt) });

    // Reached students: their first lesson approved before a publish of its subject.
    const reached = sorted.find((l) => {
      const p = published.get(l.subjectId);
      return p && new Date(l.reviewedAt) <= new Date(p);
    });
    if (reached) {
      out.push({ kind: 'reached', toId: who, ref: 'reached', subjectId: reached.subjectId, reason: reached.title || '', at: new Date(published.get(reached.subjectId)) });
    }
  }

  // A unit finished: every lesson in it approved; each of its authors.
  const byUnit = new Map();
  for (const l of lessons) {
    if (!l.unitContentId) continue;
    if (!byUnit.has(l.unitContentId)) byUnit.set(l.unitContentId, []);
    byUnit.get(l.unitContentId).push(l);
  }
  for (const [unitId, ls] of byUnit) {
    if (!ls.length || !ls.every(isApproved) || ls.some((l) => !l.reviewedAt)) continue;
    const at = new Date(Math.max(...ls.map((l) => new Date(l.reviewedAt).getTime())));
    for (const who of new Set(ls.map(authorOf))) {
      if (!people.has(who)) continue;
      out.push({ kind: 'unit', toId: who, ref: unitId, subjectId: ls[0].subjectId, reason: units.get(unitId) || '', at });
    }
  }

  // Founders: everyone who joined before launch.
  for (const [who, p] of people) {
    if (foundingUntil && !(new Date(p.createdAt) < new Date(foundingUntil))) continue;
    out.push({ kind: 'founder', toId: who, ref: 'founder', subjectId: p.subject || null, reason: '', at: new Date(p.createdAt || Date.now()) });
  }
  return out;
}

/** Award what the facts call for. Idempotent: run by the daily cron. */
export async function awardWorkHonours() {
  await connectDB();
  const [lessons, peopleDocs, subjects, units] = await Promise.all([
    Lesson.find({ status: { $ne: 'archived' } })
      .select('contentId title subjectId unitContentId status revising reviewedAt createdBy ownerId').lean(),
    Contributor.find({ status: 'approved', onboarded: true, ...REAL_PEOPLE }).select('_id createdAt subject').lean(),
    Subject.find({ lastPublishedAt: { $ne: null } }).select('subjectId lastPublishedAt').lean(),
    Unit.find({}).select('contentId title').lean(),
  ]);
  const marks = workMarks({
    lessons,
    people: new Map(peopleDocs.map((p) => [String(p._id), p])),
    published: new Map(subjects.map((s) => [s.subjectId, s.lastPublishedAt])),
    units: new Map(units.map((u) => [u.contentId, u.title])),
  });
  if (!marks.length) return 0;
  const res = await Seal.bulkWrite(marks.map((m) => ({
    updateOne: {
      filter: { kind: m.kind, toId: m.toId, ref: m.ref, auto: true },
      update: { $setOnInsert: { ...m, auto: true, fromId: null, hidden: false } },
      upsert: true,
    },
  })), { ordered: false });
  return res.upsertedCount || 0;
}

/**
 * One automatic mark that an event earns (a bridge accepted, C3). Awarding it
 * twice changes nothing; never throws into the caller, whose work is done.
 */
export async function awardMark({ kind, toId, ref, subjectId = null, reason = '' }) {
  try {
    await connectDB();
    const r = await Seal.updateOne(
      { kind, toId, ref, auto: true },
      { $setOnInsert: { kind, toId, ref, subjectId, reason, at: new Date(), auto: true, fromId: null, hidden: false } },
      { upsert: true },
    );
    // Only the first time it is earned (docs/notifications.md).
    if (r.upsertedCount) await notify([toId], { kind: 'honour', title: HONOURS[kind]?.title || 'علامة جديدة', body: reason, link: '/editor/profile' });
  } catch (e) {
    console.warn('[award mark failed]', kind, ref, e.message);
  }
}

// ─── Seals from people and the ijazah ─────────────────────────────────────────

async function recipient(to) {
  const filter = typeof to === 'string' && OBJECT_ID.test(to) ? { _id: to } : { username: String(to || '') };
  return Contributor.findOne({ ...filter, status: 'approved', ...REAL_PEOPLE }).select('_id name username subject').lean();
}

/** How many seals `fromId` gave this month. */
export const sealsGivenThisMonth = (fromId, now = new Date()) =>
  Seal.countDocuments({ fromId, kind: { $in: PEOPLE_SEALS }, at: { $gte: monthStart(now) } });

export async function giveSeal(user, { to, kind, reason }, now = new Date()) {
  if (!PEOPLE_SEALS.includes(kind)) return fail('وسام غير معروف');
  const why = oneLine(reason, REASON_MAX);
  if (why.length < REASON_MIN) return fail(`اكتب سطراً عن السبب (${REASON_MIN} أحرف على الأقل)`);
  await connectDB();
  const person = await recipient(to);
  if (!person) return fail('العضو غير موجود', 404);
  if (String(person._id) === String(user.id)) return fail('لا تمنح نفسك وساماً', 400, 'own');
  if (await sealsGivenThisMonth(user.id, now) >= SEALS_PER_MONTH) {
    return fail(`منحت ${SEALS_PER_MONTH} أوسمة هذا الشهر، وهذا أقصى ما يُمنح كي يبقى للوسام معناه`, 429, 'limit');
  }
  const seal = await Seal.create({
    kind, toId: person._id, fromId: user.id, fromName: user.name || '', subjectId: person.subject || null,
    reason: why, ref: '', auto: false, at: now,
  });
  await recordAudit({ id: user.id, name: user.name, kind: 'member' }, {
    action: 'seal.give', subjectId: person.subject || '',
    target: { kind: 'contributor', id: person._id, label: person.name }, meta: { kind, reason: why },
  });
  await notify([person._id], {
    kind: 'honour', title: `${HONOURS[kind].title} من ${user.name || 'زميل'}`, body: why, link: '/editor/profile', actorName: user.name || '',
  });
  return { ok: true, id: String(seal._id), username: person.username };
}

export async function grantIjazah(user, { to, words }, now = new Date()) {
  const text = oneLine(words, IJAZAH_MAX);
  if (text.length < IJAZAH_MIN) return fail(`اكتب كلماتك في عمله (${IJAZAH_MIN} حرفاً على الأقل)`);
  await connectDB();
  const person = await recipient(to);
  if (!person) return fail('العضو غير موجود', 404);
  if (String(person._id) === String(user.id)) return fail('لا تمنح نفسك إجازة', 400, 'own');
  if (!person.subject || !leadCan(user, 'canReview', person.subject)) return fail('الإجازة يمنحها قائد مادته', 403);
  const ref = `${person.subject}:${user.id}`;
  if (await Seal.exists({ kind: 'ijazah', toId: person._id, ref })) return fail('أجزته من قبل', 409, 'already');
  await Seal.create({
    kind: 'ijazah', toId: person._id, fromId: user.id, fromName: user.name || '', subjectId: person.subject,
    reason: text, ref, auto: false, at: now,
  });
  await recordAudit({ id: user.id, name: user.name, kind: 'lead' }, {
    action: 'ijazah.grant', subjectId: person.subject,
    target: { kind: 'contributor', id: person._id, label: person.name }, meta: { words: text },
  });
  await notify([person._id], {
    kind: 'honour', title: `إجازة من ${user.name || 'قائد مادتك'}`, body: text, link: '/editor/profile', actorName: user.name || '',
  });
  return { ok: true, username: person.username };
}

// ─── Testimonials ─────────────────────────────────────────────────────────────

export async function writeTestimonial(user, { to, text }) {
  const line = oneLine(text, TESTIMONIAL_MAX);
  if (line.length < REASON_MIN) return fail('اكتب جملة عنه');
  await connectDB();
  const person = await recipient(to);
  if (!person) return fail('العضو غير موجود', 404);
  if (String(person._id) === String(user.id)) return fail('لا تكتب شهادة عن نفسك', 400, 'own');
  try {
    await Testimonial.create({ fromId: user.id, fromName: user.name || '', fromSubject: user.subject || null, toId: person._id, text: line });
  } catch (e) {
    if (e?.code === 11000) return fail('كتبت عنه شهادة من قبل', 409, 'already');
    throw e;
  }
  return { ok: true, username: person.username };
}

/** The person a testimonial is about approves or declines it. */
export async function decideTestimonial(user, id, decision) {
  if (!OBJECT_ID.test(String(id || ''))) return fail('المعرّف غير صالح');
  if (!['approved', 'declined'].includes(decision)) return fail('قرار غير صالح');
  await connectDB();
  const res = await Testimonial.updateOne({ _id: id, toId: user.id }, { $set: { status: decision, decidedAt: new Date() } });
  return res.matchedCount ? { ok: true } : fail('غير موجودة', 404);
}

// ─── What the owner hides ─────────────────────────────────────────────────────

export async function setSealHidden(user, id, hidden) {
  if (!OBJECT_ID.test(String(id || ''))) return fail('المعرّف غير صالح');
  await connectDB();
  const res = await Seal.updateOne({ _id: id, toId: user.id }, { $set: { hidden: !!hidden } });
  return res.matchedCount ? { ok: true } : fail('غير موجود', 404);
}

export async function setPartHidden(user, part, hidden) {
  if (!HIDEABLE.includes(part)) return fail('جزء غير معروف');
  await connectDB();
  await Contributor.updateOne({ _id: user.id }, { $set: { [`profileHidden.${part}`]: !!hidden } });
  return { ok: true };
}

// ─── The certificate ──────────────────────────────────────────────────────────

export async function makeCertificate(user) {
  await connectDB();
  const token = crypto.randomBytes(12).toString('hex');
  await Contributor.updateOne({ _id: user.id }, { $set: { certificateToken: token } });
  return { ok: true, token };
}

export async function revokeCertificate(user) {
  await connectDB();
  await Contributor.updateOne({ _id: user.id }, { $set: { certificateToken: null } });
  return { ok: true };
}

// ─── Reading ──────────────────────────────────────────────────────────────────

/** One honour as the profile shows it. */
export function shapeSeal(s) {
  const h = HONOURS[s.kind] || { word: s.kind, title: s.kind, art: 'from-people', frame: 'people' };
  return {
    id: String(s._id), kind: s.kind, word: h.word, title: h.title, art: h.art, frame: h.frame,
    from: s.fromFriend ? FRIEND_NAME : s.fromName ? String(s.fromName).trim().split(/\s+/)[0] : '',
    fromFull: s.fromFriend ? FRIEND_NAME : s.fromName || '',
    subject: subjectName(s.subjectId),
    reason: s.reason || '', at: s.at, hidden: !!s.hidden,
  };
}

/**
 * Honours grouped for the shelf: one medallion per kind of work or service
 * (its stories inside), one per seal from a person (the giver on the band),
 * and the ijazahs apart, shown above as cards.
 */
export function groupHonours(seals) {
  const shaped = seals.map(shapeSeal);
  const ijazahs = shaped.filter((s) => s.kind === 'ijazah');
  const shelf = [];
  const byKind = new Map();
  for (const s of shaped) {
    if (s.kind === 'ijazah') continue;
    if (s.frame === 'people') { shelf.push({ ...s, stories: [s] }); continue; }
    if (!byKind.has(s.kind)) { byKind.set(s.kind, { ...s, stories: [] }); shelf.push(byKind.get(s.kind)); }
    byKind.get(s.kind).stories.push(s);
  }
  const ORDER = ['founder', 'first-lesson', 'reached', 'unit', 'bridge', 'buddy'];
  const rank = (s) => (ORDER.includes(s.kind) ? ORDER.indexOf(s.kind) : ORDER.length);
  shelf.sort((a, b) => rank(a) - rank(b) || new Date(a.at) - new Date(b.at));
  for (const s of shelf) s.stories.sort((a, b) => new Date(a.at) - new Date(b.at));
  return { ijazahs, shelf };
}

/** What the public profile shows, honouring what its owner hid. */
export async function profileHonours(contributor) {
  const hide = contributor.profileHidden || {};
  await connectDB();
  const [seals, testimonials] = await Promise.all([
    hide.honours ? [] : Seal.find({ toId: contributor._id, hidden: false }).sort({ at: 1 }).lean(),
    hide.testimonials ? [] : Testimonial.find({ toId: contributor._id, status: 'approved' }).sort({ at: -1 }).limit(20).lean(),
  ]);
  // Givers who left as a friend with no name are shown as one (docs/leaving.md).
  const givers = [...new Set([...seals, ...testimonials].map((x) => String(x.fromId || '')).filter((id) => OBJECT_ID.test(id)))];
  const friends = givers.length
    ? new Set((await Contributor.find({ _id: { $in: givers }, status: 'left', 'left.remembered': 'friend' }).select('_id').lean()).map((c) => String(c._id)))
    : new Set();
  const isFriend = (x) => friends.has(String(x.fromId || ''));
  return {
    ...groupHonours(seals.map((s) => (isFriend(s) ? { ...s, fromFriend: true } : s))),
    testimonials: testimonials.map((t) => ({
      id: String(t._id), text: t.text, from: isFriend(t) ? FRIEND_NAME : t.fromName || '',
      subject: isFriend(t) ? '' : subjectName(t.fromSubject), at: t.at,
    })),
    hidden: { stats: !!hide.stats, thanks: !!hide.thanks },
  };
}

/** What a signed-in visitor may do on someone's profile. */
export async function viewerAllowances(user, username, now = new Date()) {
  await connectDB();
  const person = await recipient(username);
  if (!person || String(person._id) === String(user.id)) return { self: !!person, canSeal: false };
  const [given, ijazah, wrote] = await Promise.all([
    sealsGivenThisMonth(user.id, now),
    Seal.exists({ kind: 'ijazah', toId: person._id, ref: `${person.subject}:${user.id}` }),
    Testimonial.exists({ fromId: user.id, toId: person._id }),
  ]);
  return {
    self: false,
    canSeal: true,
    sealsLeft: Math.max(0, SEALS_PER_MONTH - given),
    canIjazah: !!person.subject && leadCan(user, 'canReview', person.subject) && !ijazah,
    gaveIjazah: !!ijazah,
    canTestify: !wrote,
  };
}

/** The owner's own view: everything, hidden parts and pending testimonials included. */
export async function myHonours(userId) {
  await connectDB();
  const [me, seals, testimonials] = await Promise.all([
    Contributor.findById(userId).select('username profileHidden certificateToken').lean(),
    Seal.find({ toId: userId }).sort({ at: 1 }).lean(),
    Testimonial.find({ toId: userId, status: { $ne: 'declined' } }).sort({ at: -1 }).limit(50).lean(),
  ]);
  return {
    username: me?.username || null,
    hidden: Object.fromEntries(HIDEABLE.map((k) => [k, !!me?.profileHidden?.[k]])),
    certificateToken: me?.certificateToken || null,
    seals: seals.map(shapeSeal),
    testimonials: testimonials.map((t) => ({
      id: String(t._id), text: t.text, from: t.fromName || '', subject: subjectName(t.fromSubject), status: t.status, at: t.at,
    })),
  };
}

/** The certificate page's facts, or null for a revoked link or a removed member. */
export async function certificateFor(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{24}$/.test(token)) return null;
  await connectDB();
  const c = await Contributor.findOne({ certificateToken: token, status: 'approved', ...REAL_PEOPLE })
    .select('_id name username subject createdAt').lean();
  if (!c) return null;
  const [lessons, seals] = await Promise.all([
    Lesson.find({
      status: 'approved',
      $or: [{ createdBy: c._id }, { credits: { $elemMatch: { contributorId: c._id } } }],
    }).select('title subjectId reviewedAt').sort({ reviewedAt: 1 }).limit(200).lean(),
    Seal.find({ toId: c._id, hidden: false }).sort({ at: 1 }).lean(),
  ]);
  const dates = lessons.map((l) => l.reviewedAt).filter(Boolean).map((d) => new Date(d).getTime());
  return {
    id: String(c._id), name: c.name, username: c.username,
    subjects: [...new Set([c.subject, ...lessons.map((l) => l.subjectId)].filter(Boolean))].map(subjectName).filter(Boolean),
    from: c.createdAt, to: dates.length ? new Date(Math.max(...dates)) : null,
    lessons: lessons.map((l) => ({ title: l.title, subject: subjectName(l.subjectId) })),
    ...groupHonours(seals),
  };
}

export { DAY_MS };
