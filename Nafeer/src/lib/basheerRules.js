// ─── Basheer's rules, for the people who write for it ─────────────────────────
// What the app does with what a contributor writes, from Basheer's
// docs/guideline.md: the «ليه؟» line under a field, and where a question will
// appear, and the values Nafeer suggests. One file, so the editor's lines, its
// marks and (later) the readiness panel and the assistant's prompt cannot
// disagree. Shown only while the authoring guide is on
// (docs/authoring-guide.md); the only thing stored is an item's `chosen` list.

import { checkpointIssues } from '@/lib/checkpoints';

/**
 * The «ليه؟» lines (guideline §4 "Why line"), in Sudanese Arabic as the
 * guideline drafts them: what the student gets from the field, in one line.
 */
export const WHY = {
  'lesson.hook':             'أول حاجة الطالب بيشوفها قبل ما يبدأ الدرس. سؤال أو موقف يخليه عايز يعرف.',
  'lesson.hookAnswer':       'الطالب حيلقى الإجابة دي في آخر الدرس، بعد ما يكون فهم كفاية.',
  'lesson.orientation':      'نقاط قصيرة: الطالب حيطلع من الدرس ده بشنو.',
  'lesson.forwardPull':      'جملة بتشد الطالب للدرس الجاي.',
  'lesson.estimatedMinutes': 'الوقت بيظهر للطالب قبل ما يبدأ، فخليه حقيقي.',
  'section.partIndex':       'الجزء هو جلسة وحدة. الطالب بيكمّل جزء ويقيف، فقسّم الدرس الطويل.',
  'section.conceptIds':      'المفاهيم اللي القسم ده بيشرحها. لما الطالب يكمّل الدرس، التطبيق بيبدأ يراجعها معاه.',
  'concept.titleAr':         'الاسم ده بيظهر للطالب في الخطة والمراجعة، فخليه قصير وواضح، زي ما المعلم بيقوله.',
  'question.conceptIds':     'المفهوم هو اللي بيربط السؤال بالدرس وبالمراجعة. من غيره التطبيق ما بيعرف السؤال ده بيختبر شنو، وما بيقدر يرجّعه للطالب وقت المراجعة.',
  'question.cognitiveLevel': 'مستوى التفكير بيحدد متين السؤال يظهر في المراجعة: أسئلة التذكّر أول، والتطبيق والتحليل بعد ما الطالب يثبّت المفهوم.',
  'question.feedEligible':   'لو السؤال قصير وبيتجاوب في ثواني، فعّله للمراجعة السريعة.',
  'question.difficulty':     'الصعوبة بتساعد الطالب يختار تمرينه، وبتخلي المراجعة تبدأ بالأهم.',
  'question.source':         'أسئلة الوزارة بيتعامل معاها التطبيق كأولوية، وبتختم كل جزء من الدرس. حدد السنة.',
  'question.explanation':    'الطالب بيقرا الشرح ده بعد ما يجاوب، صح أو غلط.',
  'question.optionNotes':    'ليه الخيار ده غلط؟ الطالب اللي اختاره حيقرا الملاحظة دي.',
  'feed.lessonId':           'حدد الدرس اللي الكرت ده بيتبع ليه، عشان يظهر للطالب في وقته.',
  'feed.contentAr':          'الكرت بيتقرا في ثواني. لو أطول من 320 حرف حيتقسم.',
};

/** The places a question can appear in Basheer (guideline §4.6), in the order the editor shows them. */
export const SURFACES = [
  { id: 'practice', label: 'التدريب' },
  { id: 'exams',    label: 'الامتحانات' },
  { id: 'inline',   label: 'داخل الدرس' },
  { id: 'bridge',   label: 'جسر الامتحان' },
  { id: 'feed',     label: 'المراجعة السريعة' },
];

export const MINISTRY_SOURCES = ['MINISTRY_FINAL', 'MINISTRY_SEMIFINAL'];

/** Types the feed can ask as a quiz card, and the end of a part as its bridge question. */
export const QUICK_TYPES = ['MCQ', 'TRUE_FALSE'];

const has = (list) => Array.isArray(list) && list.length > 0;

/**
 * Where Basheer will show [q], surface by surface.
 * @param {object} q  a question as the editor's store holds it
 * @param {{ exams?: Array<{ questionIds?: string[] }> }} [ctx]
 * @returns {Array<{ id: string, label: string, on: boolean, reason: string|null, fix: boolean }>}
 *   `reason` says in a few words why it will not appear there; `fix` is true
 *   when the reason is something missing on this question (the S2 kind:
 *   written, but the student will never see it there), false when the
 *   surface is simply not this question's (it is not a ministry question,
 *   not a checkpoint, in no exam yet).
 */
export function questionSurfaces(q, { exams = [] } = {}) {
  const quick = QUICK_TYPES.includes(q.type);
  const ministry = MINISTRY_SOURCES.includes(q.source);
  const inExam = exams.some((e) => (e.questionIds || []).includes(q.id));
  const cpIssue = q.isCheckpoint ? checkpointIssues(q)[0] || null : null;

  const why = {
    // Every question can be practised; checkpoints only stay out of weak areas.
    practice: [null, false],
    exams: inExam ? [null, false] : ['ليس في امتحان بعد', false],
    inline: !q.isCheckpoint ? ['من «نقطة تحقق» في المحتوى', false]
      : cpIssue ? [cpIssue, true]
        : [null, false],
    bridge: q.isCheckpoint ? ['ليس لنقاط التحقق', false]
      : !ministry ? ['لأسئلة الوزارة فقط', false]
        : !quick ? ['اختيار أو صح وخطأ فقط', false]
          : !q.lessonId ? ['بلا درس', true]
            : [null, false],
    feed: !quick ? ['اختيار أو صح وخطأ فقط', false]
      : !q.feedEligible ? ['مطفأة لهذا السؤال', false]
        : !has(q.conceptIds) ? ['بلا مفهوم', true]
          : [null, false],
  };

  return SURFACES.map((s) => {
    const [reason, fix] = why[s.id];
    return { ...s, on: !reason, reason, fix };
  });
}

/** The first surface a question misses for something it lacks, as «المراجعة السريعة: بلا مفهوم»; null when none. */
export function firstFix(surfaces) {
  const s = surfaces.find((x) => x.fix);
  return s ? `${s.label}: ${s.reason}` : null;
}

/** Whether the author can switch the feed on and off for [q] (only quick types reach it). */
export const feedSwitchable = (q) => QUICK_TYPES.includes(q.type);

// ─── Suggested values (G2) ───────────────────────────────────────────────────
// Nafeer used to fill some fields silently (thinking level RECALL, 60 seconds,
// 15 minutes), and Basheer trusts them: a feed that never escalates, exam
// times that are guesses, a lesson that says 15 minutes whatever its length.
// Now Nafeer suggests a value from what is already written, shows it dashed as
// «مقترح», and keeps it following the question or lesson until the author
// sets it. An item's `chosen` lists the fields its author set. An item without
// the list predates it: there a field still on the old silent default counts
// as a suggestion, and any other value as chosen.

/** The old silent defaults, per field: what an item without `chosen` had if nobody set it. */
export const SILENT_DEFAULTS = {
  question: { cognitiveLevel: 'RECALL', estimatedSeconds: 60 },
  lesson:   { estimatedMinutes: 15 },
};

/** Whether [field] of [item] is Nafeer's suggestion, not the author's choice. */
export function isSuggested(item, field, kind) {
  if (Array.isArray(item?.chosen)) return !item.chosen.includes(field);
  const v = item?.[field];
  return v == null || v === SILENT_DEFAULTS[kind][field];
}

/** [item]'s `chosen` list with [field] added; an item without one starts from what it already holds. */
export function choose(item, field, kind) {
  const base = Array.isArray(item?.chosen)
    ? item.chosen
    : Object.keys(SILENT_DEFAULTS[kind]).filter((f) => !isSuggested(item, f, kind));
  return base.includes(field) ? base : [...base, field];
}

// Seconds a student needs, by type: a tap, a word, an ordering, a written answer.
const SECONDS_BY_TYPE = {
  TRUE_FALSE: 20, MCQ: 30, FILL_BLANK: 30, ORDER: 45, MATCH: 60, SHORT_ANSWER: 60,
  FIGURE: 60, IMAGE_MARKER: 60, LIST: 90, EXPLAIN: 120, COMPARE: 120, TABLE: 120,
};
// Answers that are explained, not picked, ask for more than recall.
const WRITTEN_TYPES = ['EXPLAIN', 'COMPARE', 'TABLE', 'FIGURE'];

/**
 * The thinking level Nafeer suggests (guideline §6.4): from the difficulty,
 * one step up for written answers. Easy → RECALL, medium → UNDERSTAND,
 * hard → APPLY; ANALYZE only for a hard written answer.
 */
export function suggestCognitive(q) {
  const d = q?.difficulty || 1;
  const steps = ['RECALL', 'UNDERSTAND', 'APPLY', 'ANALYZE'];
  const i = (d <= 2 ? 0 : d === 3 ? 1 : 2) + (WRITTEN_TYPES.includes(q?.type) ? 1 : 0);
  return steps[Math.min(i, 3)];
}

/** Seconds Nafeer suggests: by type, half again for a hard question, in steps of 5. */
export function suggestSeconds(q) {
  const base = SECONDS_BY_TYPE[q?.type] || 60;
  return Math.round((base * ((q?.difficulty || 1) >= 4 ? 1.5 : 1)) / 5) * 5;
}

const QUESTION_SUGGESTIONS = { cognitiveLevel: suggestCognitive, estimatedSeconds: suggestSeconds };

/** [q]'s value for [field]: the suggestion while it is one, else what the author chose. */
export const questionValue = (q, field) =>
  (isSuggested(q, field, 'question') ? QUESTION_SUGGESTIONS[field](q) : q[field]);

/**
 * [q] ready to save while the guide is on: suggested fields hold their
 * suggestion, and `chosen` is written so the marks survive a reload.
 */
export function withSuggestions(q) {
  const chosen = Array.isArray(q.chosen)
    ? q.chosen
    : Object.keys(SILENT_DEFAULTS.question).filter((f) => !isSuggested(q, f, 'question'));
  const out = { ...q, chosen };
  for (const f of Object.keys(QUESTION_SUGGESTIONS)) {
    if (!chosen.includes(f)) out[f] = QUESTION_SUGGESTIONS[f](q);
  }
  return out;
}

// What a student reads per minute in a study text, and what the rest costs.
const WORDS_PER_MINUTE = 100;
const MINUTES_PER = { IMAGE: 0.5, INTERACTIVE_IMAGE: 1, GIF: 0.5, TABLE: 1, FORMULA: 0.5, EXAMPLE: 1, QUESTION: 0.75 };

const wordsIn = (content) => {
  const text = typeof content === 'string' ? content : content == null ? '' : JSON.stringify(content);
  return (text.replace(/<[^>]*>|[{}[\]":,]/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length;
};

/**
 * The minutes Nafeer suggests for a lesson, from its blocks: words read at
 * 100 a minute, plus a little for each picture, table, worked example and
 * checkpoint. At least 3.
 * @param {Array<{ type: string, content?: any }>} blocks  the lesson's blocks
 */
export function suggestMinutes(blocks) {
  let minutes = 0;
  for (const b of blocks) {
    minutes += wordsIn(b.content) / WORDS_PER_MINUTE + (MINUTES_PER[b.type] || 0);
  }
  return Math.max(3, Math.ceil(minutes));
}
