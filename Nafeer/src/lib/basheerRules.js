// ─── Basheer's rules, for the people who write for it ─────────────────────────
// What the app does with what a contributor writes, from Basheer's
// docs/guideline.md: the «ليه؟» line under a field, and where a question will
// appear. One file, so the editor's lines, its marks and (later) the readiness
// panel and the assistant's prompt cannot disagree. Shown only while the
// authoring guide is on (docs/authoring-guide.md); nothing here is stored.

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
