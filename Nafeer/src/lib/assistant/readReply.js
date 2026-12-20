// ─── A chatbot's reply, read into drafts ──────────────────────────────────────
// Only a reply that carries Nafeer's tag ("nafeer": "questions/1", …) is read,
// so any other paste stays a normal paste. Nothing here is saved: each draft
// says whether it is ready, needs a fix, or cannot be added, and the author
// decides. A claim of a ministry source is never taken from a chat.

import { QUESTION_SOURCES } from '@/shared/constants';
import { listContent } from '@/lib/listItems';
import { wordBank } from '@/lib/fillBlank';
import { emptyQuestion } from '@/lib/questionDraft';
import { suggestCognitive, suggestSeconds } from '@/lib/basheerRules';
import { REPLY_BLOCK_TYPES, REPLY_CARD_TYPES, REPLY_QUESTION_TYPES } from '@/lib/assistant/buildPrompt';

const TAG = /"nafeer"\s*:\s*"(questions|feed|block|section)\/1"/;

/** Whether [text] is a Nafeer reply at all. */
export const isReply = (text) => TAG.test(String(text ?? ''));

const clean = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const list = (v) => (Array.isArray(v) ? v : []);
const texts = (v) => list(v).map(clean).filter(Boolean);
const draftId = () => `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** The outermost {…} that holds the tag, parsed. Chats wrap it in prose or a code fence. */
function jsonIn(text) {
  const at = text.search(TAG);
  const start = text.lastIndexOf('{', at);
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const raw = text.slice(start, end + 1);
  for (const candidate of [raw, raw.replace(/,\s*([}\]])/g, '$1')]) {
    try { return JSON.parse(candidate); } catch { /* try the next */ }
  }
  return null;
}

/** An Arabic name without the differences a chat introduces: marks, hamza forms, ta marbuta. */
export const nameKey = (name) => clean(name)
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ').toLowerCase();

/** The concepts a draft names: ids of the known ones, names of the new ones. */
function conceptsOf(named, concepts) {
  const byName = new Map(concepts.map((c) => [nameKey(c.titleAr), c.id]));
  const conceptIds = [];
  const newConcepts = [];
  for (const item of list(named)) {
    const name = clean(typeof item === 'string' ? item : item?.name);
    // «…» is the shape's own placeholder.
    if (!name || name === '…') continue;
    const id = byName.get(nameKey(name));
    if (id) { if (!conceptIds.includes(id)) conceptIds.push(id); }
    else if (!newConcepts.includes(name)) newConcepts.push(name);
  }
  return { conceptIds, newConcepts };
}

const draft = (place, data, extra = {}) => ({ id: draftId(), place, data, status: 'ready', issue: null, note: null, conceptIds: [], newConcepts: [], ...extra });
const fix = (d, issue) => (d.status === 'ready' ? { ...d, status: 'fix', issue } : d);
const reject = (d, issue) => ({ ...d, status: 'no', issue });

const truth = (v) => {
  if (v === true || v === 'true' || v === 'صح') return 'true';
  if (v === false || v === 'false' || v === 'خطأ') return 'false';
  return '';
};

function questionDraft(raw, ctx) {
  const type = clean(raw?.type).toUpperCase();
  const text = clean(raw?.text);
  const linked = conceptsOf(raw?.concepts, ctx.concepts);
  const data = {
    ...emptyQuestion(), type, textAr: text, options: null, correctAnswer: '',
    explanation: clean(raw?.explanation) || null,
    difficulty: Math.min(5, Math.max(1, Math.round(Number(raw?.difficulty)) || 1)),
    conceptIds: linked.conceptIds, lessonId: ctx.lessonId, unitId: ctx.unitId,
  };
  const level = clean(raw?.level).toUpperCase();
  const given = ['RECALL', 'UNDERSTAND', 'APPLY', 'ANALYZE'].includes(level);
  data.cognitiveLevel = given ? level : suggestCognitive(data);
  data.estimatedSeconds = suggestSeconds(data);
  // The level counts as chosen only if the reply gave one; seconds stay a suggestion.
  data.chosen = given ? ['cognitiveLevel'] : [];
  let d = draft('questions', data, linked);
  if (!REPLY_QUESTION_TYPES.includes(type)) return reject(d, 'نوع لا يعرفه بشير');
  data.feedEligible = type === 'MCQ' || type === 'TRUE_FALSE';
  if (!text || text === '…') return reject(d, 'بلا نص');

  if (type === 'MCQ') {
    const choices = list(raw.choices)
      .map((c) => ({ text: clean(c?.text ?? c), correct: c?.correct === true, note: clean(c?.note) }))
      .filter((c) => c.text);
    const right = choices.filter((c) => c.correct);
    data.options = choices.map((c) => c.text);
    data.correctAnswer = right.length === 1 ? right[0].text : '';
    const notes = choices.map((c) => (c.correct ? '' : c.note));
    data.optionNotes = notes.some(Boolean) ? notes : [];
    if (choices.length < 2) d = fix(d, 'خياران على الأقل');
    else if (new Set(data.options).size !== data.options.length) d = fix(d, 'خياران متطابقان');
    else if (right.length !== 1) d = fix(d, 'لم يُحدَّد الصحيح');
  } else if (type === 'TRUE_FALSE') {
    data.correctAnswer = truth(raw.answer);
    if (!data.correctAnswer) d = fix(d, 'بلا إجابة');
  } else if (type === 'FILL_BLANK') {
    const answer = clean(raw.answer);
    const wrong = texts(raw.wrongWords).filter((w) => w !== answer);
    data.correctAnswer = answer;
    data.options = wordBank(answer, wrong);
    if (!answer) d = fix(d, 'بلا إجابة');
    else if (!wrong.length) d = fix(d, 'بلا كلمات خاطئة');
  } else if (type === 'ORDER') {
    data.options = texts(raw.items);
    data.correctAnswer = data.options.join(' | ');
    if (data.options.length < 2) d = fix(d, 'عنصران على الأقل');
  } else {
    data.options = list(raw.pairs).map((p) => ({ right: clean(p?.term), left: clean(p?.match) })).filter((p) => p.right || p.left);
    data.correctAnswer = 'MATCH_PAIRS';
    if (data.options.length < 2 || data.options.some((p) => !p.right || !p.left)) d = fix(d, 'الأزواج ناقصة');
  }

  if (ctx.existing.has(nameKey(text))) d = fix(d, 'مكرر: في الدرس سؤال بهذا النص');
  if (raw.source && clean(raw.source).toUpperCase() !== QUESTION_SOURCES.ORIGINAL) d = { ...d, note: 'المصدر صار «من تأليفك»' };
  data.source = 'ORIGINAL';
  return d;
}

function cardDraft(raw, ctx) {
  const type = clean(raw?.type).toUpperCase();
  const linked = conceptsOf(raw?.concept ? [raw.concept] : raw?.concepts, ctx.concepts);
  const data = {
    type, contentAr: clean(raw?.text), back: clean(raw?.back) || null,
    conceptId: linked.conceptIds[0] || null, lessonId: ctx.lessonId, unitId: ctx.unitId,
    interactionType: null, correctAnswer: null, options: null, explanation: clean(raw?.explanation) || null, priority: 1,
  };
  let d = draft('feed', data, linked);
  if (!REPLY_CARD_TYPES.includes(type)) return reject(d, 'نوع لا يعرفه بشير');
  if (!data.contentAr || data.contentAr === '…') return reject(d, 'بلا نص');
  if (type === 'FLASH_CARD' && !data.back) d = fix(d, 'بلا ظهر');
  if (type === 'MINI_QUIZ') {
    data.interactionType = clean(raw.interaction).toUpperCase() === 'MCQ' ? 'MCQ' : 'SWIPE_TF';
    if (data.interactionType === 'MCQ') {
      const choices = texts(raw.choices);
      data.options = choices.join('\n');
      data.correctAnswer = clean(raw.answer);
      if (!choices.includes(data.correctAnswer)) d = fix(d, 'لم يُحدَّد الصحيح');
    } else {
      data.correctAnswer = truth(raw.answer);
      if (!data.correctAnswer) d = fix(d, 'بلا إجابة');
    }
  }
  if (!linked.conceptIds.length && !linked.newConcepts.length) d = fix(d, 'بلا مفهوم');
  return d;
}

/** A block of the reply as the editor stores one; null for a type a chat may not write or an empty one. */
export function blockFrom(raw) {
  const type = clean(raw?.type).toUpperCase();
  if (!REPLY_BLOCK_TYPES.includes(type)) return null;
  const text = clean(raw.text) === '…' ? '' : clean(raw.text);
  const block = { type, content: text, caption: clean(raw.caption) || null, metadata: null };
  if (type === 'DIVIDER') return { ...block, content: '' };
  if (type === 'HEADING') block.metadata = { level: [1, 2, 3].includes(raw.level) ? raw.level : 2 };
  if (type === 'HIGHLIGHT_BOX') {
    const style = clean(raw.style).toUpperCase();
    block.metadata = { style: ['DEFINITION', 'WARNING', 'NOTE', 'TIP'].includes(style) ? style : 'NOTE' };
  }
  if (type === 'LIST') {
    const items = texts(raw.items).length ? texts(raw.items) : text.split('\n');
    block.content = listContent(items.filter((t) => t !== '…').map((t) => ({ text: t, level: 0 }))).content;
    block.metadata = { style: clean(raw.style).toUpperCase() === 'NUMBERED' ? 'NUMBERED' : 'BULLET' };
  }
  if (type === 'TABLE') {
    const headers = list(raw.headers).map(clean);
    const rows = list(raw.rows).map((r) => list(r).map(clean));
    block.content = headers.length || rows.length ? JSON.stringify({ headers, rows }) : '';
  }
  if (type === 'EXAMPLE') {
    const steps = texts(raw.steps);
    block.metadata = steps.length ? { interactive: true, steps } : { interactive: false, steps: [] };
    if (steps.length) return block;
  }
  return block.content ? block : null;
}

function blockDraft(raw) {
  const block = blockFrom(raw);
  const type = clean(raw?.type).toUpperCase();
  const d = draft('block', block || { type, content: clean(raw?.text) });
  return block ? d : reject(d, REPLY_BLOCK_TYPES.includes(type) ? 'العنصر فارغ' : 'نوع لا يعرفه بشير');
}

function sectionDraft(raw, ctx) {
  const linked = conceptsOf(raw?.concepts, ctx.concepts);
  const blocks = list(raw?.blocks).map(blockFrom);
  const kind = clean(raw?.kind).toUpperCase();
  const data = {
    title: clean(raw?.title), kind: ['CONCEPT', 'MODEL', 'EXAMPLE'].includes(kind) ? kind : 'GENERAL',
    conceptIds: linked.conceptIds, blocks: blocks.filter(Boolean),
  };
  const dropped = blocks.length - data.blocks.length;
  let d = draft('section', data, { ...linked, note: dropped ? `لم تُقرأ ${dropped} من العناصر` : null });
  if (!data.blocks.length) return reject(d, 'القسم بلا عناصر');
  if (!data.title || data.title === '…') d = fix(d, 'بلا عنوان');
  return d;
}

/**
 * @param {string} text  what was pasted
 * @param {{ concepts: object[], questions?: object[], lessonId: string, unitId: string|null }} ctx
 * @returns {null | { place: string, drafts: object[], skipped: string[], error: string|null }}
 *   null when [text] is not a Nafeer reply.
 */
export function readReply(text, ctx) {
  const value = String(text ?? '');
  const tag = value.match(TAG);
  if (!tag) return null;
  const place = tag[1];
  const json = jsonIn(value);
  if (!json) return { place, drafts: [], skipped: [], error: 'الرد مقطوع أو غير مكتمل. اطلب من المساعد أن يعيده كاملاً.' };

  const full = {
    ...ctx,
    existing: new Set((ctx.questions || []).filter((q) => q.lessonId === ctx.lessonId).map((q) => nameKey(q.textAr))),
  };
  const all = place === 'questions' ? list(json.questions).map((q) => questionDraft(q, full))
    : place === 'feed' ? list(json.cards).map((c) => cardDraft(c, full))
      : place === 'block' ? (json.block ? [blockDraft(json.block)] : [])
        : json.section ? [sectionDraft(json.section, full)] : [];
  // The shape's own placeholders («…»): the prompt itself pasted back.
  const drafts = all.filter((d) => !(d.status === 'no' && ['بلا نص', 'العنصر فارغ', 'القسم بلا عناصر'].includes(d.issue) && value.includes('"…"')));
  const skipped = texts(json.skipped).filter((s) => s !== '…');
  return { place, drafts, skipped, error: drafts.length || skipped.length ? null : 'الرد لا يحمل شيئاً يُضاف.' };
}
