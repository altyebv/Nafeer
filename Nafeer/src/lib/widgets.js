import { connectDB } from '@/lib/db';
import catalogue from '../../widget-kit/catalogue.json';
import { Need } from '@/lib/models/Need';
import { Lesson } from '@/lib/models/Lesson';
import { Section } from '@/lib/models/Section';
import { Block } from '@/lib/models/Block';
import { WidgetCode } from '@/lib/models/WidgetCode';
import { getManifest } from '@/lib/FirebaseAdmin';
import { leadCan } from '@/lib/leads';
import { lessonOwnerId } from '@/lib/credits';
import { recordAudit } from '@/lib/audit';
import {
  checkWidgetBlock, checkWidgetFiles, entryFromDraft, widgetMeta, widgetHoldBack, DRAFT_FILES, FILE_MAX,
} from '@/shared/widgets';

// ─── Widgets on the server (docs/widgets.md, docs/together.md C5) ────────────
// Nafeer writes WIDGET blocks; the widgets themselves ship in Basheer. This
// holds the catalogue the blocks are checked against, the manifest's
// minVersionCode, the approval gate, and the new widgets developers write
// in Nafeer for a request (WidgetCode), which the owner bundles into Basheer
// by hand. The block's own rules are in shared/widgets.js.

export { catalogue };
export const catalogueNames = () => new Set(Object.keys(catalogue.widgets || {}));

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const idOf = (v) => (v == null ? '' : String(v));
const fail = (error, status = 400, code = null) => ({ ok: false, status, error, code });
const isAdmin = (user) => user?.role === 'admin';

// ── minVersionCode ────────────────────────────────────────────────────────────
// Typed into the manifest by hand (contract §6). Read once per ten minutes per
// server instance: the picker and publish ask; nothing polls.
const MIN_TTL_MS = 10 * 60 * 1000;
let minCache = { at: 0, value: null };

/** The manifest's minVersionCode: a number (0 when absent), or null if unreadable. */
export async function minVersionCode({ fresh = false } = {}) {
  if (!fresh && minCache.at && Date.now() - minCache.at < MIN_TTL_MS) return minCache.value;
  let value = null;
  try {
    const m = await getManifest();
    value = Number(m?.minVersionCode) || 0;
  } catch (e) {
    console.warn('[widgets] manifest not read:', e.message);
  }
  minCache = { at: Date.now(), value };
  return value;
}

// ── Entries ───────────────────────────────────────────────────────────────────

/**
 * Entries for these names: the catalogue's, else a draft's that was sent for
 * review or accepted (its widget.json), keyed by name.
 */
export async function entriesFor(names = []) {
  const out = new Map();
  const drafts = [];
  for (const n of new Set(names.filter(Boolean))) {
    if (catalogue.widgets?.[n]) out.set(n, catalogue.widgets[n]);
    else drafts.push(n);
  }
  if (drafts.length) {
    await connectDB();
    const codes = await WidgetCode.find({ name: { $in: drafts }, status: { $in: ['submitted', 'accepted', 'added'] } })
      .select('name files.json status').lean();
    for (const c of codes) {
      const e = entryFromDraft(c.name, c.files?.json);
      if (e) out.set(c.name, { ...e, codeStatus: c.status });
    }
  }
  return out;
}

async function lessonWidgetBlocks(lessonContentId) {
  const sections = await Section.find({ lessonContentId }).select('contentId').lean();
  if (!sections.length) return [];
  return Block.find({ type: 'WIDGET', sectionContentId: { $in: sections.map((s) => s.contentId) } })
    .select('contentId content conceptRef metadata').lean();
}

export const UNREADY_WIDGET = 'في الدرس تجربة تفاعلية غير جاهزة — تُختار تجربة وتُصحّح إعداداتها، أو يُحذف عنصرها، قبل الاعتماد';

/**
 * Why the lesson cannot be approved for its widgets, or null: a WIDGET block
 * that names no widget (a request), one in neither the catalogue nor an
 * accepted draft, or one whose settings break the block's rules.
 */
export async function unreadyWidget(lessonContentId) {
  await connectDB();
  const blocks = await lessonWidgetBlocks(lessonContentId);
  if (!blocks.length) return null;
  const entries = await entriesFor(blocks.map((b) => widgetMeta(b.metadata).widget));
  for (const b of blocks) {
    const name = widgetMeta(b.metadata).widget;
    const entry = entries.get(name) || null;
    const usable = entry && (!entry.draft || ['accepted', 'added'].includes(entry.codeStatus));
    const issues = checkWidgetBlock(b, usable ? entry : null);
    if (issues.some((i) => i.level === 'error')) return UNREADY_WIDGET;
  }
  return null;
}

/** Publish's verdict on each WIDGET block: [{ block, reason }] for those held back. */
export function heldWidgets(blocks, minCode) {
  return blocks
    .filter((b) => b.type === 'WIDGET')
    .map((b) => ({ block: b, reason: widgetHoldBack(b, catalogue, minCode) }))
    .filter((h) => h.reason);
}

// ── The lesson's widget requests, for the editor ──────────────────────────────

/** The widget needs on a lesson, with their code's name and state: one read each. */
export async function widgetRequestsFor(lessonId) {
  await connectDB();
  const needs = await Need.find({ lessonId, kind: 'widget', status: { $ne: 'closed' } })
    .select('blockId status takenName returnNote text sketch').lean();
  if (!needs.length) return [];
  const codes = await WidgetCode.find({ needId: { $in: needs.map((n) => n._id) } }).select('needId name status').lean();
  const codeOf = new Map(codes.map((c) => [idOf(c.needId), c]));
  return needs.map((n) => {
    const c = codeOf.get(idOf(n._id));
    return {
      needId: idOf(n._id), blockId: n.blockId, status: n.status, takenBy: n.takenName || null,
      returnNote: n.returnNote || '', code: c ? { name: c.name, status: c.status } : null,
    };
  });
}

// ── The code ──────────────────────────────────────────────────────────────────

async function needAndLesson(needId) {
  if (typeof needId !== 'string' || !OBJECT_ID.test(needId)) return {};
  await connectDB();
  const need = await Need.findById(needId).lean();
  if (!need || need.kind !== 'widget') return {};
  const lesson = await Lesson.findOne({ contentId: need.lessonId }).select('contentId title subjectId createdBy ownerId').lean();
  return { need, lesson };
}

/** Who may read a widget's code: its developer, those who decide, the poster, the owner. */
export function canReadCode(user, need, lesson) {
  if (!user || !need) return false;
  if (isAdmin(user)) return true;
  const me = idOf(user.id);
  if (idOf(need.takenBy) === me || idOf(need.postedBy) === me) return true;
  if (leadCan(user, 'canReview', need.subjectId)) return true;
  return !!lesson && lessonOwnerId(lesson) === me;
}

const pickFiles = (files) => Object.fromEntries(DRAFT_FILES.map(({ key }) => [key, typeof files?.[key] === 'string' ? files[key] : '']));

async function takenNames(exceptNeedId) {
  const rows = await WidgetCode.find({ needId: { $ne: exceptNeedId } }).select('name').lean();
  return new Set(rows.map((r) => r.name));
}

/** A need's widget, for its page: the code (or none yet) and what this viewer may do. */
export async function readCode(user, needId) {
  const { need, lesson } = await needAndLesson(needId);
  if (!need) return fail('الطلب غير موجود', 404);
  if (!canReadCode(user, need, lesson)) return fail('غير مسموح', 403);
  const code = await WidgetCode.findOne({ needId: need._id }).lean();
  const me = idOf(user.id);
  const developer = idOf(need.takenBy) === me;
  const decides = isAdmin(user) || leadCan(user, 'canReview', need.subjectId) || (!!lesson && lessonOwnerId(lesson) === me);
  const previous = code?.submissions?.length > 1 ? code.submissions[code.submissions.length - 2].files : null;
  return {
    ok: true,
    need: {
      id: idOf(need._id), status: need.status, text: need.text, sketch: need.sketch || '',
      lessonId: need.lessonId, lessonTitle: need.lessonTitle, subjectId: need.subjectId, blockId: need.blockId,
      postedBy: need.postedName, takenBy: need.takenName || null, returnNote: need.returnNote || '',
      delivery: need.delivery || '',
    },
    code: code ? {
      name: code.name, status: code.status, files: pickFiles(code.files), savedAt: code.savedAt,
      previous: previous ? pickFiles(previous) : null, rounds: code.submissions?.length || 0,
    } : null,
    taken: [...(await takenNames(need._id))],
    can: {
      edit: developer && need.status === 'taken',
      decide: decides && need.status === 'delivered',
    },
  };
}

/** The developer saves their files. Only while the need is theirs and not sent. */
export async function saveCode(user, needId, { name, files }) {
  const { need } = await needAndLesson(needId);
  if (!need) return fail('الطلب غير موجود', 404);
  if (idOf(need.takenBy) !== idOf(user?.id) || need.status !== 'taken') return fail('لم تأخذ هذا الطلب', 409);
  const clean = pickFiles(files);
  if (Object.values(clean).some((t) => t.length > FILE_MAX)) return fail(`ملف أكبر من ${FILE_MAX / 1000} كيلوبايت`, 413);
  const n = String(name || '').trim();
  const issues = checkWidgetFiles(n, clean, { catalogue: catalogueNames(), taken: await takenNames(need._id) })
    .filter((i) => i.file === null && i.level === 'error');
  if (issues.length) return fail(issues[0].text);
  await WidgetCode.updateOne(
    { needId: need._id },
    {
      $set: { name: n, files: clean, savedAt: new Date(), status: 'draft' },
      $setOnInsert: {
        subjectId: need.subjectId, lessonId: need.lessonId, blockId: need.blockId,
        by: user.id, byName: user.name || '',
      },
    },
    { upsert: true },
  );
  return { ok: true };
}

/**
 * Called by deliverNeed for a widget need: the code must exist, be the
 * developer's and pass the checks; it is snapshotted as a submission.
 */
export async function submitCode(user, need) {
  const code = await WidgetCode.findOne({ needId: need._id }).lean();
  if (!code || idOf(code.by) !== idOf(user.id)) return fail('احفظ ملفات التجربة أولاً');
  const issues = checkWidgetFiles(code.name, code.files, { catalogue: catalogueNames(), taken: await takenNames(need._id) });
  const first = issues.find((i) => i.level === 'error');
  if (first) return fail(`صحّح قبل الإرسال: ${first.file ? `${first.file} — ` : ''}${first.text}`);
  const submissions = [...(code.submissions || []), { at: new Date(), files: code.files }].slice(-5);
  await WidgetCode.updateOne({ _id: code._id }, { $set: { status: 'submitted', submissions } });
  return { ok: true, name: code.name };
}

/** The need was accepted or sent back: the code follows. */
export async function codeDecided(needId, decision) {
  await WidgetCode.updateOne(
    { needId },
    decision === 'accept'
      ? { $set: { status: 'accepted', acceptedAt: new Date() } }
      : { $set: { status: 'draft' } },
  );
}

// ── The owner: widgets waiting for Basheer ────────────────────────────────────

/** Accepted widgets not yet added to Basheer, and the last ones added. */
export async function waitingForBasheer() {
  await connectDB();
  const rows = await WidgetCode.find({ status: { $in: ['accepted', 'added'] } })
    .sort({ status: 1, acceptedAt: -1 }).limit(60)
    .select('needId name byName lessonId subjectId status acceptedAt addedAt files.json').lean();
  const lessons = await Lesson.find({ contentId: { $in: [...new Set(rows.map((r) => r.lessonId))] } }).select('contentId title').lean();
  const titleOf = new Map(lessons.map((l) => [l.contentId, l.title]));
  return rows.map((r) => ({
    needId: idOf(r.needId), name: r.name, by: r.byName, status: r.status,
    title: entryFromDraft(r.name, r.files?.json)?.title || r.name,
    lessonId: r.lessonId, lessonTitle: titleOf.get(r.lessonId) || '', subjectId: r.subjectId,
    acceptedAt: r.acceptedAt, addedAt: r.addedAt, inCatalogue: !!catalogue.widgets?.[r.name],
  }));
}

/** The owner marks a widget added to Basheer. Audited. */
export async function markAdded(user, needId) {
  if (!isAdmin(user)) return fail('للمشرف', 403);
  if (typeof needId !== 'string' || !OBJECT_ID.test(needId)) return fail('غير موجود', 404);
  await connectDB();
  const code = await WidgetCode.findOneAndUpdate(
    { needId, status: 'accepted' },
    { $set: { status: 'added', addedAt: new Date() } },
  ).lean();
  if (!code) return fail('ليست بانتظار الإضافة', 409);
  await recordAudit({ id: user.id, name: user.name, kind: 'admin' }, {
    action: 'widget.added', subjectId: code.subjectId,
    target: { kind: 'lesson', id: code.lessonId, label: code.name },
    meta: { name: code.name, by: code.byName },
  });
  return { ok: true };
}
