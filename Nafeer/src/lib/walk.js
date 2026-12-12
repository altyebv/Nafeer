// ─── The review walk (docs/review-conversation.md R3) ─────────────────────────
// The reviewer goes through a lesson as a student would, one screen at a time,
// and reacts to each: تمام, عندي ملاحظة, or خطأ في المعلومة. Before the first
// screen come the findings the phone hides; after the last, the checklist and
// the decision. Notes taken on the way are drafts until the decision sends
// them, kept in this browser only (one key per lesson and stamp), so a reload
// loses nothing and costs no writes.
//
// Pure functions over the review detail (getLessonForReview); the screens are
// components/review/ReviewWalk.jsx.

import { INLINE_TYPES } from '@/lib/checkpoints';
import { widgetMeta } from '@/shared/widgets';
// As lib/imageRequests.js IMAGE_BLOCKS, which imports the models (server only).
const IMAGE_BLOCKS = ['IMAGE', 'GIF', 'INTERACTIVE_IMAGE'];

export const REACTIONS = {
  ok:    'تمام',
  note:  'عندي ملاحظة',
  wrong: 'خطأ في المعلومة',
};

/** What a «خطأ في المعلومة» note starts with, so the author sees which kind it is. */
export const WRONG_PREFIX = 'خطأ في المعلومة: ';

// Anchors as the lesson reader labels them (components/review/LessonReview.jsx).
export const anchors = {
  lesson:   () => ({ kind: 'lesson', id: null, label: 'الدرس كله' }),
  meta:     () => ({ kind: 'meta', id: null, label: 'التفاصيل' }),
  section:  (s, si) => ({ kind: 'section', id: s.id, label: `القسم ${si + 1}: ${s.title}` }),
  block:    (b, si, bi) => ({ kind: 'block', id: b.id, label: `القسم ${si + 1} · العنصر ${bi + 1}` }),
  question: (q, i) => ({ kind: 'question', id: q.id, label: `السؤال ${i + 1}` }),
  feed:     (f, i) => ({ kind: 'feed', id: f.id, label: `البطاقة ${i + 1}` }),
};

/** The lesson's widget blocks, with where they sit (docs/together.md C5). */
export function widgetBlocks(lesson) {
  const out = [];
  (lesson.sections || []).forEach((s, si) => (s.blocks || []).forEach((b, bi) => {
    if (b.type === 'WIDGET') out.push({ block: b, section: s, si, bi, anchor: anchors.block(b, si, bi) });
  }));
  return out;
}

/**
 * The screens, in order:
 *   before      findings the phone hides
 *   section     one per section, as the phone shows it, checkpoints played
 *   widgets     the lesson's widgets, tried, with their settings and checks
 *   questions   the practice questions, played
 *   feed        the feed cards
 *   checklist   the subject's checklist, then the decision
 */
export function walkSteps(lesson, { changesOnly = false } = {}) {
  const steps = [{ id: 'before', kind: 'before', title: 'قبل أن تبدأ', anchor: anchors.meta() }];
  // Round 2+: the notes of the last return, each asked «عولجت؟» (R4).
  if (previousNotes(lesson).length) {
    steps.push({ id: 'previous', kind: 'previous', title: 'ملاحظات الجولة السابقة', anchor: anchors.lesson() });
  }
  const touched = changesOnly ? sectionsTouched(lesson.edits) : null;
  (lesson.sections || []).forEach((s, si) => {
    if (touched && !touched.has(s.id)) return;
    steps.push({ id: `section:${s.id}`, kind: 'section', title: s.title || `القسم ${si + 1}`, section: s, index: si, anchor: anchors.section(s, si) });
  });
  const widgets = widgetBlocks(lesson).filter((w) => !touched || touched.has(w.section.id));
  if (widgets.length) steps.push({ id: 'widgets', kind: 'widgets', title: 'التجارب', anchor: anchors.lesson() });
  // Question and card edits are not in the lesson's history: a changes-only
  // walk cannot tell, so it leaves them to «امشِ الدرس كاملاً».
  if (!changesOnly && lesson.questions?.length) steps.push({ id: 'questions', kind: 'questions', title: 'الأسئلة', anchor: anchors.lesson() });
  if (!changesOnly && lesson.feed?.length) steps.push({ id: 'feed', kind: 'feed', title: 'بطاقات التغذية', anchor: anchors.lesson() });
  steps.push({ id: 'checklist', kind: 'checklist', title: 'القرار', anchor: anchors.lesson() });
  return steps;
}

/** Whether the lesson came back after a return: round 2 or later, in review. */
export const isRoundTwo = (lesson) => lesson.status === 'review' && (lesson.reviewState?.round || 0) > 0;

/** The notes of the last return (lesson.review rows of the current round). */
export function previousNotes(lesson) {
  if (!isRoundTwo(lesson)) return [];
  const round = lesson.reviewState.round;
  return (lesson.review || []).filter((n) => (n.round ?? 0) === round);
}

/** Sections an edit touched: the section itself, or one of its blocks. */
function sectionsTouched(edits = [], after = null) {
  const out = new Set();
  for (const e of edits) {
    if (after && new Date(e.at) <= new Date(after)) continue;
    if (e.sectionId) out.add(e.sectionId);
  }
  return out;
}

/**
 * The screens an edit after `after` touched: a section's screen for its own
 * edits and its blocks', «قبل أن تبدأ» for the lesson's details.
 */
export function changedStepIds(steps, edits = [], after = null) {
  const ids = new Set(steps.map((s) => s.id));
  const out = new Set();
  for (const e of edits) {
    if (after && new Date(e.at) <= new Date(after)) continue;
    const id = e.sectionId ? `section:${e.sectionId}` : 'before';
    out.add(ids.has(id) ? id : 'before');
    // A widget is on its section's screen and on «التجارب»: both are walked again.
    if (e.sectionId && ids.has('widgets') && e.entity === 'block' && e.label === 'WIDGET') out.add('widgets');
  }
  return [...out];
}

/** The edits that touched one section, oldest first. */
export const sectionEdits = (edits = [], sectionId) => edits.filter((e) => e.sectionId === sectionId);

/**
 * A walk loaded for the lesson as served now. When it was carried from an
 * earlier stamp (the lesson changed while it was walked), the screens changed
 * since it was read lose their reactions and are marked, so the walk is not
 * complete until they are walked again; its notes stay. A change the history
 * cannot place (a checkpoint, say) marks every screen of the lesson.
 */
export function reconcileWalk(walk, steps, edits = [], servedAt = null) {
  if (!walk.carried) return walk.readAt ? walk : { ...walk, readAt: servedAt };
  let changed = changedStepIds(steps, edits, walk.carried.readAt);
  if (!changed.length) changed = steps.filter((s) => s.kind === 'section' || s.kind === 'before').map((s) => s.id);
  const reactions = { ...walk.reactions };
  changed.forEach((id) => { delete reactions[id]; });
  const { carried, ...rest } = walk;
  return { ...rest, reactions, changed: [...new Set([...(walk.changed || []), ...changed])], readAt: servedAt, skipped: false };
}

const blank = (v) => !String(v ?? '').trim();

/**
 * What the phone does not show, or what will not ship if the lesson is
 * approved now. Each: { id, text, anchor, blocks } — `blocks` when an
 * approval is refused until it is fixed (an image not uploaded).
 */
export function walkFindings(lesson) {
  const out = [];
  const add = (id, text, anchor, blocks = false) => out.push({ id, text, anchor, blocks });

  if (blank(lesson.summary)) add('summary', 'الملخص فارغ', anchors.meta());
  if (blank(lesson.hook)) add('hook', 'لا سؤال تحفيزياً في بداية الدرس', anchors.meta());
  if (!lesson.sections?.length) add('no-sections', 'لا أقسام في الدرس', anchors.lesson());

  (lesson.sections || []).forEach((s, si) => {
    if (!s.blocks?.length) { add(`empty:${s.id}`, `قسم فارغ: ${s.title}`, anchors.section(s, si)); return; }
    s.blocks.forEach((b, bi) => {
      if (IMAGE_BLOCKS.includes(b.type) && blank(b.content)) {
        add(`image:${b.id}`, `صورة لم تُرفع بعد في «${s.title}» — لا يُعتمد الدرس قبلها`, anchors.block(b, si, bi), true);
      } else if (b.type === 'WIDGET' && !widgetMeta(b.metadata).widget) {
        add(`widget:${b.id}`, `تجربة لم تُختر بعد في «${s.title}» — لا يُعتمد الدرس قبلها`, anchors.block(b, si, bi), true);
      } else if (['TEXT', 'HEADING'].includes(b.type) && blank(b.content)) {
        add(`blank:${b.id}`, `عنصر نصي فارغ في «${s.title}»`, anchors.block(b, si, bi));
      }
    });
  });

  // Checkpoints the app cannot ask inside a lesson: the phone leaves them out.
  const sectionIndex = new Map((lesson.sections || []).map((s, si) => [s.id, si]));
  (lesson.checkpoints || []).forEach((q) => {
    if (INLINE_TYPES.includes(q.type)) return;
    const si = sectionIndex.get(q.sectionId);
    const anchor = si == null ? anchors.lesson() : anchors.section(lesson.sections[si], si);
    add(`inline:${q.id}`, `نقطة تحقق من نوع لا يُسأل داخل الدرس، فلن يراها الطالب: «${String(q.textAr || '').slice(0, 60)}»`, anchor);
  });

  if (lesson.draftConcepts?.length) {
    add('concepts', `مفاهيم لم تُعتمد بعد: ${lesson.draftConcepts.join('، ')} — يصل الدرس دون ربطه بها`, anchors.lesson());
  }
  (lesson.feed || []).forEach((f, i) => {
    if (f.held) add(`held:${f.id}`, `البطاقة ${i + 1} لن تُعتمد مع الدرس: ${f.held}`, anchors.feed(f, i));
  });
  return out;
}

/** Every screen before the decision has a reaction (or the walk was skipped). */
export function walkComplete(steps, reactions = {}, skipped = false) {
  if (skipped) return true;
  return steps.filter((s) => s.kind !== 'checklist').every((s) => !!reactions[s.id]);
}

// ─── Drafts in this browser ───────────────────────────────────────────────────

const PREFIX = 'nafeer:walk:';
export const walkKey = (contentId, stamp) => `${PREFIX}${contentId}:${stamp}`;

/** The saved walk for this lesson as read now, or a fresh one. */
export function loadWalk(storage, contentId, stamp) {
  const fresh = { step: 0, reactions: {}, notes: [], skipped: false };
  if (!storage) return fresh;
  try {
    let raw = storage.getItem(walkKey(contentId, stamp));
    let carried = null;
    if (!raw) {
      // A walk of an earlier stamp: the lesson changed while it was walked.
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k?.startsWith(`${PREFIX}${contentId}:`)) { raw = storage.getItem(k); carried = { stamp: k.slice(`${PREFIX}${contentId}:`.length) }; break; }
      }
    }
    if (!raw) return fresh;
    const saved = JSON.parse(raw);
    const walk = {
      step: Number.isInteger(saved.step) ? saved.step : 0,
      reactions: saved.reactions && typeof saved.reactions === 'object' ? saved.reactions : {},
      notes: Array.isArray(saved.notes) ? saved.notes.filter((n) => n && typeof n.text === 'string' && n.anchor) : [],
      skipped: !!saved.skipped,
      full: !!saved.full,
      changed: Array.isArray(saved.changed) ? saved.changed : [],
      answers: saved.answers && typeof saved.answers === 'object' ? saved.answers : {},
      readAt: saved.readAt || null,
    };
    if (carried) walk.carried = { ...carried, readAt: walk.readAt };
    return walk;
  } catch {
    return fresh;
  }
}

/** Save the walk; drop this lesson's walks of other stamps (they were of another text). */
export function saveWalk(storage, contentId, stamp, walk) {
  if (!storage) return;
  try {
    const key = walkKey(contentId, stamp);
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const k = storage.key(i);
      if (k && k !== key && k.startsWith(`${PREFIX}${contentId}:`)) storage.removeItem(k);
    }
    storage.setItem(key, JSON.stringify({ ...walk, at: Date.now() }));
  } catch { /* storage full or blocked: the walk still works, unsaved */ }
}

/** Forget the walk once its notes are sent or the lesson is approved. */
export function clearWalk(storage, contentId) {
  if (!storage) return;
  try {
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const k = storage.key(i);
      if (k?.startsWith(`${PREFIX}${contentId}:`)) storage.removeItem(k);
    }
  } catch { /* blocked */ }
}
