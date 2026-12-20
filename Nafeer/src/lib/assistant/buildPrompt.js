// ─── The prompt a contributor copies to their own chatbot ─────────────────────
// docs/authoring-guide.md «The assistant»; canvas «Authoring help», layer 4,
// board «the prompt, part by part». Four parts: the fixed core, the subject,
// what surrounds the place it was copied from, and what the author wants. The
// rules and the reply's shape come last, nearest the answer.
//
// It leaves Nafeer for a third-party chat, so it carries content and rules
// only: no names, emails, comments or review notes. Pure; nothing is fetched.

import { SECTION_KIND_CONFIG, BLOCK_TYPE_CONFIG, QUESTION_TYPE_CONFIG, COGNITIVE_LEVEL_CONFIG } from '@/shared/constants';
import { listRows } from '@/lib/listItems';
import { stepText } from '@/lib/exampleSteps';
import { CARD_CHARS, lessonLevels } from '@/lib/basheerRules';

/** The block types a chat can write: text and structure, no media, verses or widgets. */
export const REPLY_BLOCK_TYPES = ['HEADING', 'TEXT', 'TIP', 'HIGHLIGHT_BOX', 'FORMULA', 'EXAMPLE', 'LIST', 'TABLE', 'QUOTE', 'DIVIDER'];
export const REPLY_QUESTION_TYPES = ['MCQ', 'TRUE_FALSE', 'FILL_BLANK', 'ORDER', 'MATCH'];
export const REPLY_CARD_TYPES = ['DEFINITION', 'RULE', 'FACT', 'DATE', 'FORMULA', 'TIP', 'MINI_QUIZ', 'FLASH_CARD'];

// How much of the less useful context goes in; a section's own text is never cut.
const MAX_OTHER_CONCEPTS = 30;
const MAX_EXISTING = 30;

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const lines = (...parts) => parts.flat().filter((l) => l !== null && l !== undefined && l !== false).join('\n');
const byOrder = (a, b) => (a.partIndex ?? 0) - (b.partIndex ?? 0) || a.order - b.order;

/** A block as plain words, for the context. */
export function blockText(block) {
  const content = String(block?.content ?? '');
  if (block.type === 'DIVIDER' || block.type === 'QUESTION') return '';
  if (['IMAGE', 'GIF', 'INTERACTIVE_IMAGE'].includes(block.type)) return block.caption ? `[صورة: ${clean(block.caption)}]` : '[صورة]';
  if (block.type === 'WIDGET') return '[تجربة تفاعلية]';
  if (block.type === 'LIST') return listRows(content, block.metadata).map((r) => `- ${r.text}`).join('\n');
  if (block.type === 'TABLE') {
    try {
      const t = JSON.parse(content);
      return [t.headers, ...(t.rows || [])].filter(Boolean).map((r) => r.join(' | ')).join('\n');
    } catch { return ''; }
  }
  if (block.type === 'EXAMPLE' && block.metadata?.interactive) {
    return (block.metadata.steps || []).map((s, i) => `${i + 1}. ${stepText(s)}`).join('\n');
  }
  return content.trim();
}

const sectionText = (section, blocks) => blocks
  .filter((b) => b.sectionId === section.id)
  .sort((a, b) => a.order - b.order)
  .map(blockText).filter(Boolean).join('\n');

function core() {
  return lines(
    'أنت تساعد مساهماً متطوعاً في «نفير» يكتب محتوى لـ«بشير»: تطبيق مذاكرة لطلاب الشهادة السودانية، يذاكر عليه الطالب من هاتفه في جلسات قصيرة. ما تكتبه يراجعه المساهم ثم قائد المادة قبل أن يصل إلى الطلاب.',
    'بشير يبني كل شيء على المفاهيم: يراجع مع الطالب كل مفهوم في وقته، ويختار له الأسئلة على قدر ما ثبت عنده.',
  );
}

function subjectPart({ subject, guide }) {
  const checklist = (guide?.checklist || []).filter(Boolean);
  return lines(
    '## المادة',
    `المادة: ${subject?.nameAr || 'غير محددة'}${subject?.track ? ` · المسار: ${subject.track}` : ''}`,
    subject?.arabicNotation && 'الصيغ تُكتب بالترميز العربي: من اليمين إلى اليسار وبرموز عربية، كما في الكتاب المدرسي.',
    checklist.length > 0 && ['ما يتأكد منه المراجع قبل الموافقة:', ...checklist.map((c) => `- ${clean(c)}`)],
    clean(guide?.assistantNotes) && `ملاحظات القائد للمساعد: ${clean(guide.assistantNotes)}`,
  );
}

function lessonPart({ unit, lesson, lessons }) {
  const siblings = lessons.filter((l) => l.unitId === lesson.unitId && !l.parentLesson).sort((a, b) => a.order - b.order);
  const i = siblings.findIndex((l) => l.id === lesson.id);
  const near = [
    siblings[i - 1] && `قبله: ${siblings[i - 1].title}`,
    siblings[i + 1] && `بعده: ${siblings[i + 1].title}. لا تكتب شيئاً من الدرس التالي.`,
  ].filter(Boolean).join(' · ');
  return lines(
    '## الدرس',
    `الوحدة: ${unit?.title || ''} · الدرس${i >= 0 ? ` ${i + 1} من ${siblings.length}` : ''}: ${lesson.title}`,
    near || null,
  );
}

const conceptLine = (c) => `- ${c.titleAr}${clean(c.definition) ? `: ${clean(c.definition)}` : ''}`;

function conceptsPart({ concepts, focusIds, lessonIds }) {
  const focus = concepts.filter((c) => focusIds.has(c.id));
  const others = concepts.filter((c) => !focusIds.has(c.id))
    .sort((a, b) => Number(lessonIds.has(b.id)) - Number(lessonIds.has(a.id)))
    .slice(0, MAX_OTHER_CONCEPTS);
  return lines(
    focus.length > 0 && ['مفاهيم المطلوب:', ...focus.map(conceptLine)],
    others.length > 0 && `مفاهيم أخرى موجودة، استعمل الاسم كما هو: ${others.map((c) => c.titleAr).join(' · ')}`,
  );
}

/** Two approved questions of the subject, for their style. */
function examplesPart(questions, types) {
  const picked = questions
    .filter((q) => q.atlasStatus === 'approved' && types.includes(q.type) && clean(q.textAr))
    .slice(0, 2);
  if (!picked.length) return null;
  return lines('مثالان معتمدان من المادة، للأسلوب فقط، لا تنسخهما:', ...picked.map((q) => {
    const answer = q.type === 'TRUE_FALSE' ? (q.correctAnswer === 'true' ? 'صح' : 'خطأ') : q.type === 'MCQ' ? q.correctAnswer : null;
    return `- ${clean(q.textAr)}${answer ? ` ← ${clean(answer)}` : ''}`;
  }));
}

/** What the lesson's questions lack, so the reply starts there. */
function gapsPart(asked, focusConcepts) {
  if (!asked.length) return 'لا أسئلة في الدرس بعد.';
  const count = (level) => asked.filter((q) => q.cognitiveLevel === level).length;
  return lines(
    'ما ينقص الدرس، فابدأ به:',
    `- أسئلة الدرس ${asked.length}: ${Object.entries(COGNITIVE_LEVEL_CONFIG).map(([k, c]) => `${c.label} ${count(k)}`).join('، ')}.`,
    ...focusConcepts
      .map((c) => [c, asked.filter((q) => q.conceptIds?.includes(c.id)).length])
      .filter(([, n]) => n < 2)
      .map(([c, n]) => `- «${c.titleAr}» ${n ? 'له سؤال واحد فقط' : 'بلا أي سؤال'}.`),
  );
}

const SHAPES = {
  questions: `{"nafeer": "questions/1",
 "questions": [
  {"type": "MCQ", "text": "…",
   "choices": [{"text": "…", "correct": true}, {"text": "…", "note": "…"}],
   "explanation": "…", "concepts": [{"name": "…"}], "level": "APPLY", "difficulty": 3},
  {"type": "TRUE_FALSE", "text": "…", "answer": true, "explanation": "…", "concepts": [{"name": "…"}], "level": "RECALL", "difficulty": 1},
  {"type": "FILL_BLANK", "text": "… ____ …", "answer": "…", "wrongWords": ["…", "…"], "explanation": "…", "concepts": [{"name": "…"}], "level": "RECALL", "difficulty": 2},
  {"type": "ORDER", "text": "…", "items": ["الأول", "الثاني"], "explanation": "…", "concepts": [{"name": "…"}], "level": "UNDERSTAND", "difficulty": 3},
  {"type": "MATCH", "text": "…", "pairs": [{"term": "…", "match": "…"}, {"term": "…", "match": "…"}], "explanation": "…", "concepts": [{"name": "…"}], "level": "UNDERSTAND", "difficulty": 2}
 ],
 "skipped": ["…"]
}`,
  feed: `{"nafeer": "feed/1",
 "cards": [
  {"type": "DEFINITION", "text": "…", "concept": {"name": "…"}},
  {"type": "FLASH_CARD", "text": "وجه البطاقة", "back": "ظهرها", "concept": {"name": "…"}},
  {"type": "MINI_QUIZ", "text": "…", "interaction": "SWIPE_TF", "answer": true, "explanation": "…", "concept": {"name": "…"}},
  {"type": "MINI_QUIZ", "text": "…", "interaction": "MCQ", "choices": ["…", "…", "…"], "answer": "…", "explanation": "…", "concept": {"name": "…"}}
 ],
 "skipped": ["…"]
}`,
  block: `{"nafeer": "block/1",
 "block": {"type": "TEXT", "text": "…"},
 "skipped": ["…"]
}`,
  section: `{"nafeer": "section/1",
 "section": {"title": "…", "kind": "CONCEPT", "concepts": [{"name": "…"}],
  "blocks": [{"type": "TEXT", "text": "…"}, {"type": "LIST", "style": "BULLET", "items": ["…", "…"]}]},
 "skipped": ["…"]
}`,
};

const BLOCK_SHAPES = [
  '- TEXT و TIP و QUOTE: {"type", "text"}، ولـ QUOTE أيضاً "caption" للمصدر.',
  '- HEADING: {"type", "text", "level": 2}',
  '- HIGHLIGHT_BOX: {"type", "text", "style": "DEFINITION" أو "WARNING" أو "NOTE" أو "TIP"}',
  '- FORMULA: {"type", "text": "LaTeX بلا $", "caption": "اسم القانون"}',
  '- LIST: {"type", "style": "BULLET" أو "NUMBERED", "items": ["…"]}',
  '- TABLE: {"type", "caption", "headers": ["…"], "rows": [["…"]]}',
  '- EXAMPLE محلول خطوة بخطوة: {"type", "caption": "عنوان المثال", "steps": ["…", "…"]}، أو بنص واحد {"type", "caption", "text"}',
  '- DIVIDER: {"type"}',
];

const HONESTY = [
  '- لا تنسب شيئاً لامتحان وزارة ولا لسنة. ولا آيات ولا أحاديث ولا أبيات من الذاكرة: انقلها من نص الدرس فقط.',
  '- ما لم تتأكد منه، أو لم تستطع كتابته، لا تخترعه: اذكره في "skipped".',
  '- اكتب بالعربية الفصحى كما في الكتاب المدرسي.',
];

function rulesPart(place) {
  const rules = {
    questions: [
      `- "level": ${Object.entries(COGNITIVE_LEVEL_CONFIG).map(([k, c]) => `${k} ${c.label}`).join('، ')}. اختره بحسب ما يفعله الطالب.`,
      '- كل سؤال يرتبط بمفهوم واحد على الأقل، بالاسم كما ورد أعلاه. بدونه لا يرجع للطالب في المراجعة.',
      '- لكل خيار خاطئ "note": جملة لمن اختاره تقول أين أخطأ. و"explanation" يقرؤه الطالب بعد أن يجيب، صح أو خطأ.',
      '- فكرة واحدة في السؤال، وإجابة صحيحة واحدة. الخيارات الخاطئة من أخطاء يقع فيها الطلاب فعلاً، ولا «كل ما سبق» ولا «لا شيء مما سبق».',
      '- "difficulty" من 1 إلى 5.',
    ],
    feed: [
      `- البطاقة تُقرأ في ثوانٍ: أقل من ${CARD_CHARS} حرفاً.`,
      '- كل بطاقة لمفهوم واحد، بالاسم كما ورد أعلاه، وتُفهم وحدها دون الدرس.',
    ],
    block: ['- عنصر واحد فقط، يناسب ما قبله وما بعده، دون تكرارهما.', ...BLOCK_SHAPES],
    section: [
      `- "kind": ${Object.entries(SECTION_KIND_CONFIG).map(([k, c]) => `${k} ${c.label}`).join('، ')}.`,
      '- فكرة واحدة للقسم، بفقرات قصيرة تُقرأ على الهاتف.',
      '- أنواع العناصر:', ...BLOCK_SHAPES,
    ],
  }[place];
  return lines(
    '## قواعد بشير',
    ...rules,
    ...HONESTY,
    '',
    'أعد كتلة JSON واحدة فقط داخل ```json، بلا كلام قبلها أو بعدها، بهذا الشكل:',
    '```json',
    SHAPES[place],
    '```',
  );
}

/**
 * The whole prompt for one place.
 * @param {object} p
 * @param {'questions'|'feed'|'block'|'section'} p.place
 * @param {{ text?: string, count?: number, types?: string[], blockType?: string, title?: string, conceptId?: string }} p.ask
 * @param {{ sectionId?: string, blockId?: string, partIndex?: number }} [p.target]
 *   the rest are the editor's stores: subject, unit, lesson, lessons, sections,
 *   blocks, questions, concepts, feedItems, guide
 */
export function buildPrompt(p) {
  const { place, ask = {}, target = {}, lesson, concepts = [] } = p;
  const sections = (p.sections || []).filter((s) => s.lessonId === lesson.id).sort(byOrder);
  const ids = new Set(sections.map((s) => s.id));
  const blocks = (p.blocks || []).filter((b) => ids.has(b.sectionId));
  const asked = (p.questions || []).filter((q) => q.lessonId === lesson.id);
  const cards = (p.feedItems || []).filter((f) => f.lessonId === lesson.id);
  const lessonIds = new Set(sections.flatMap((s) => s.conceptIds || []));
  const section = sections.find((s) => s.id === target.sectionId);
  const focusIds = new Set(place === 'feed' && ask.conceptId ? [ask.conceptId] : section?.conceptIds?.length ? section.conceptIds : lessonIds);
  const focus = concepts.filter((c) => focusIds.has(c.id));

  const whole = () => sections.map((s) => lines(`### ${s.title}`, sectionText(s, blocks) || '(فارغ)')).join('\n\n');
  let context;
  let wanted;

  if (place === 'questions') {
    const types = ask.types?.length ? ask.types : ['MCQ', 'TRUE_FALSE'];
    context = [
      'نص الدرس:', whole() || '(لا محتوى بعد)',
      asked.length > 0 && ['أسئلة الدرس الحالية، لا تكررها:', ...asked.slice(-MAX_EXISTING).map((q) => `- ${clean(q.textAr)}`)],
      gapsPart(asked, focus),
      examplesPart(p.questions || [], types),
    ];
    wanted = [`المطلوب: ${ask.count || 5} أسئلة · الأنواع: ${types.map((t) => `${t} (${QUESTION_TYPE_CONFIG[t]?.label || t})`).join('، ')}.`];
  } else if (place === 'feed') {
    context = [
      'نص الدرس:', whole() || '(لا محتوى بعد)',
      cards.length > 0 && ['بطاقات الدرس الحالية، لا تكررها:', ...cards.slice(-MAX_EXISTING).map((c) => `- ${clean(c.contentAr)}`)],
    ];
    wanted = [`المطلوب: ${ask.count || 3} بطاقات · الأنواع: ${(ask.types?.length ? ask.types : ['DEFINITION', 'MINI_QUIZ']).join('، ')}.`];
  } else if (place === 'block') {
    const own = blocks.filter((b) => b.sectionId === target.sectionId).sort((a, b) => a.order - b.order);
    const found = target.blockId ? own.findIndex((b) => b.id === target.blockId) : -1;
    const i = found >= 0 ? found : own.length;
    const before = own.slice(0, i).map(blockText).filter(Boolean).join('\n');
    const after = own.slice(i + 1).map(blockText).filter(Boolean).join('\n');
    context = [
      `القسم: ${section?.title || ''}`,
      before && ['ما قبل المكان:', before],
      found >= 0 && ['العنصر المطلوب إعادة كتابته:', blockText(own[found])],
      after && ['ما بعده:', after],
    ];
    wanted = [ask.blockType
      ? `المطلوب: عنصر من نوع ${ask.blockType} (${BLOCK_TYPE_CONFIG[ask.blockType]?.label || ask.blockType}).`
      : 'المطلوب: عنصر واحد، واختر أنسب نوع.'];
  } else {
    context = [
      'أقسام الدرس الحالية:', whole() || '(لا أقسام بعد)',
      `القسم المطلوب يأتي في الجزء ${(target.partIndex ?? 0) + 1}، بعد ما فيه.`,
    ];
    wanted = [`المطلوب: قسم واحد جديد${clean(ask.title) ? ` بعنوان «${clean(ask.title)}»` : ''}.`];
  }

  // What the readiness rules say the student won't see, where it helps the writer aim.
  const unseen = place === 'section' || place === 'questions'
    ? lessonLevels(lesson, { sections, blocks, questions: asked, feedItems: cards, concepts }).unseen.map((r) => r.label)
    : [];

  return lines(
    core(), '',
    subjectPart(p), '',
    lessonPart({ ...p, lessons: p.lessons || [] }),
    conceptsPart({ concepts, focusIds, lessonIds }),
    '',
    ...context,
    unseen.length > 0 && ['ملاحظات نفير على الدرس:', ...unseen.map((l) => `- ${l}`)],
    '',
    '## الطلب',
    ...wanted,
    clean(ask.text) && `ما يريده المساهم: «${String(ask.text).trim()}»`,
    'إن أرفقتُ صورة من الكتاب فاعتمد عليها.',
    '',
    rulesPart(place),
  );
}
