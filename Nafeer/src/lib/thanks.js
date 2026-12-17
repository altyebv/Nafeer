import { connectDB } from '@/lib/db';
import { Thanks } from '@/lib/models/Thanks';
import { Block } from '@/lib/models/Block';
import { Section } from '@/lib/models/Section';
import { Contributor } from '@/lib/models/Contributor';
import { CommunitySnapshot, SNAPSHOT_ID } from '@/lib/models/CommunitySnapshot';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { notify } from '@/lib/notify';

// ─── Thanks between colleagues (docs/together.md C0) ──────────────────────────
// «شكراً على هذا» on a block, a section or a moment. It reaches whoever made
// the piece, never the sender; one per person per piece; the receiver may hide
// it from their profile. Students' «شكراً» from Basheer (thanksCount) is not
// here: it waits on how the counts come back (open decision 6).

export const MAX_THANKS_TEXT = 140;
export const THANKS_KINDS = ['block', 'section', 'moment'];
const DAY_MS = 86_400_000;
export const RECEIVED_DAYS = 30;

/** The optional line: one line, trimmed, at most 140 characters. */
export function cleanThanksText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_THANKS_TEXT);
}

/** A few words of a block, to quote in the receiver's card. */
export function pieceLabel(raw, max = 60) {
  const text = String(raw || '')
    .replace(/\$\$?[^$]*\$\$?/g, '…')      // math
    .replace(/[*_`#>\[\]{}|]/g, '')       // markup
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text;
}

/** Who a thanks reaches: the makers, without the sender, each once. */
export function recipientsOf(makerIds, senderId) {
  const me = String(senderId);
  return [...new Set((makerIds || []).filter(Boolean).map(String))].filter((id) => id !== me);
}

// What a target is, who made it, and a label to quote. Null when it is gone.
async function resolveTarget(kind, id) {
  if (kind === 'block') {
    const b = await Block.findOne({ contentId: id })
      .select('createdBy subjectId sectionContentId type content caption').lean();
    if (!b) return null;
    const s = await Section.findOne({ contentId: b.sectionContentId }).select('lessonContentId').lean();
    return {
      makers: [b.createdBy], subjectId: b.subjectId, lessonId: s?.lessonContentId || null,
      label: pieceLabel(b.type === 'TEXT' || b.type === 'EXAMPLE' ? b.content : (b.caption || b.content)),
    };
  }
  if (kind === 'section') {
    const s = await Section.findOne({ contentId: id }).select('createdBy subjectId lessonContentId title').lean();
    if (!s) return null;
    return { makers: [s.createdBy], subjectId: s.subjectId, lessonId: s.lessonContentId, label: pieceLabel(s.title) };
  }
  if (kind === 'moment') {
    const snap = await CommunitySnapshot.findById(SNAPSHOT_ID).select('moments').lean();
    const m = snap?.moments?.find((x) => x.id === id);
    if (!m) return null;
    return { makers: m.people || [], subjectId: m.subjectId || null, lessonId: null, label: pieceLabel(m.text) };
  }
  return null;
}

/**
 * Leave a thanks. Returns { ok, ... } or { ok: false, status, error, code }.
 * `user` is the signed-in contributor ({ id, name, subject }).
 */
export async function giveThanks(user, { kind, id, text }) {
  if (!THANKS_KINDS.includes(kind) || typeof id !== 'string' || !id || id.length > 200) {
    return { ok: false, status: 400, error: 'ما تشكر عليه غير صالح' };
  }
  await connectDB();
  const target = await resolveTarget(kind, id);
  if (!target) return { ok: false, status: 404, error: 'لم يعد موجوداً' };

  const ids = recipientsOf(target.makers, user.id);
  if (!ids.length) return { ok: false, status: 400, code: 'own', error: 'هذه قطعتك أنت' };
  // The seed actor (a scaffold from the book's contents) and members who left
  // are nobody to thank.
  const people = await Contributor.find({ _id: { $in: ids }, status: 'approved', ...REAL_PEOPLE }).select('_id name').lean();
  if (!people.length) return { ok: false, status: 400, code: 'nobody', error: 'لا أحد يصله الشكر على هذه القطعة' };

  try {
    await Thanks.create({
      fromId: user.id, fromName: user.name || '', fromSubject: user.subject || null,
      toIds: people.map((p) => p._id),
      target: { kind, id, lessonId: target.lessonId, subjectId: target.subjectId, label: target.label },
      text: cleanThanksText(text),
    });
  } catch (e) {
    if (e?.code === 11000) return { ok: false, status: 409, code: 'already', error: 'شكرته من قبل' };
    throw e;
  }

  // A moment keeps its clap count in the snapshot, so the strip reads it
  // without counting.
  if (kind === 'moment') {
    await CommunitySnapshot.updateOne({ _id: SNAPSHOT_ID, 'moments.id': id }, { $inc: { 'moments.$.claps': 1 } })
      .catch(() => {});
  }
  // In their inbox too (docs/notifications.md). Unread thanks gather in one
  // row, which the inbox counts.
  await notify(people.map((p) => p._id), {
    kind: 'thanks',
    title: `شكرٌ من ${firstName(user.name) || 'زميل'}${target.label ? ` على «${target.label}»` : ''}`,
    body: cleanThanksText(text),
    link: '/editor/profile',
    ref: `thanks:${user.id}`, // each person's thanks collapse only with their own
    actorName: user.name || '',
  }, { skip: user.id });
  return { ok: true, to: people.map((p) => firstName(p.name)) };
}

/** Hide or show one thanks the user received. */
export async function setThanksHidden(user, id, hidden) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return { ok: false, status: 400, error: 'المعرّف غير صالح' };
  await connectDB();
  const res = await Thanks.updateOne({ _id: id, toIds: user.id }, { $set: { hidden: !!hidden } });
  if (!res.matchedCount) return { ok: false, status: 404, error: 'غير موجود' };
  return { ok: true };
}

export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** One received thanks, as the dashboard card shows it. */
export function shapeReceived(t) {
  return {
    id: String(t._id),
    kind: t.target?.kind,
    label: t.target?.label || '',
    lessonId: t.target?.lessonId || null,
    text: t.text || '',
    from: firstName(t.fromName),
    fromSubject: t.fromSubject || null,
    hidden: !!t.hidden,
    at: t.at,
  };
}

/** The dashboard's «شكر وصلك»: the last 30 days, newest first. */
export async function receivedThanks(contributorId, now = new Date(), limit = 8) {
  const since = new Date(now.getTime() - RECEIVED_DAYS * DAY_MS);
  const filter = { toIds: contributorId, at: { $gte: since } };
  const [items, count] = await Promise.all([
    Thanks.find(filter).sort({ at: -1 }).limit(limit).lean(),
    Thanks.countDocuments(filter),
  ]);
  return { items: items.map(shapeReceived), count };
}

/** The profile's count: every thanks received and not hidden. */
export const publicThanksCount = (contributorId) =>
  Thanks.countDocuments({ toIds: contributorId, hidden: false });
