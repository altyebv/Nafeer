import { describe, expect, test } from 'vitest';
import { buildPrompt } from '@/lib/assistant/buildPrompt';
import { blockFrom, isReply, readReply } from '@/lib/assistant/readReply';

const lesson = { id: 'l1', unitId: 'u1', title: 'مقياس الرسم', order: 1, owner: 'person_1', ownerName: 'اسم المساهم' };
const concepts = [{ id: 'c1', titleAr: 'مقياس الرسم', definition: 'نسبة ثابتة' }];
const stores = {
  subject: { nameAr: 'الجغرافيا', track: 'أدبي' },
  unit: { id: 'u1', title: 'الخريطة' },
  lesson,
  lessons: [lesson, { id: 'l2', unitId: 'u1', title: 'الاتجاهات', order: 2 }],
  sections: [{ id: 's1', lessonId: 'l1', title: 'الفكرة', order: 1, conceptIds: ['c1'] }],
  blocks: [{ id: 'b1', sectionId: 's1', type: 'TEXT', content: 'يكتب المقياس نسبة', order: 1 }],
  questions: [], concepts, feedItems: [],
  guide: { checklist: ['الأرقام كما في الكتاب'], assistantNotes: 'اكتب المقياس 1 : 50,000' },
};
const ctx = { concepts, questions: [{ id: 'q0', lessonId: 'l1', textAr: 'سؤالٌ قديم' }], lessonId: 'l1', unitId: 'u1' };
const reply = (body) => `هذه الأسئلة:\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\``;

describe('the prompt', () => {
  test('carries the lesson, its text, the guide and the shape, and no one’s name', () => {
    for (const place of ['questions', 'feed', 'block', 'section']) {
      const prompt = buildPrompt({ ...stores, place, ask: { text: 'ركز على الأصفار' }, target: { sectionId: 's1' } });
      expect(prompt).toContain('مقياس الرسم');
      expect(prompt).toContain('يكتب المقياس نسبة');
      expect(prompt).toContain('الأرقام كما في الكتاب');
      expect(prompt).toContain('اكتب المقياس 1 : 50,000');
      expect(prompt).toContain('ركز على الأصفار');
      expect(prompt).toContain(`"nafeer": "${place}/1"`);
      expect(prompt).not.toContain('اسم المساهم');
      expect(prompt).not.toContain('person_1');
    }
  });

  test('the prompt pasted back by mistake yields nothing to add', () => {
    for (const place of ['questions', 'feed', 'block', 'section']) {
      const prompt = buildPrompt({ ...stores, place, ask: {}, target: { sectionId: 's1' } });
      const read = readReply(prompt, ctx);
      expect(read.drafts.filter((d) => d.status === 'ready')).toEqual([]);
    }
  });
});

describe('the reply', () => {
  test('any other paste is not a reply', () => {
    expect(isReply('{"questions": []}')).toBe(false);
    expect(readReply('نص عادي', ctx)).toBeNull();
  });

  test('a good question is ready, linked to the known concept despite spelling', () => {
    const { drafts, skipped } = readReply(reply({
      nafeer: 'questions/1',
      questions: [{ type: 'MCQ', text: 'سؤال', choices: [{ text: 'أ', correct: true }, { text: 'ب', note: 'لا' }], concepts: [{ name: 'مِقياس الرسم' }], level: 'APPLY' }],
      skipped: ['سؤال يحتاج رسماً'],
    }), ctx);
    expect(drafts[0]).toMatchObject({ status: 'ready', conceptIds: ['c1'], newConcepts: [] });
    expect(drafts[0].data).toMatchObject({ correctAnswer: 'أ', cognitiveLevel: 'APPLY', optionNotes: ['', 'لا'], source: 'ORIGINAL', lessonId: 'l1', chosen: ['cognitiveLevel'] });
    expect(skipped).toEqual(['سؤال يحتاج رسماً']);
  });

  test('what needs a fix or cannot be added says why', () => {
    const { drafts } = readReply(reply({
      nafeer: 'questions/1',
      questions: [
        { type: 'MCQ', text: 'سؤال', choices: [{ text: 'أ' }, { text: 'ب' }] },
        { type: 'ESSAY', text: 'اشرح' },
        { type: 'TRUE_FALSE', text: 'سؤال قديم', answer: false, source: 'MINISTRY_FINAL', concepts: ['مفهوم جديد'] },
      ],
    }), ctx);
    expect(drafts.map((d) => [d.status, d.issue])).toEqual([
      ['fix', 'لم يُحدَّد الصحيح'], ['no', 'نوع لا يعرفه بشير'], ['fix', 'مكرر: في الدرس سؤال بهذا النص'],
    ]);
    expect(drafts[2]).toMatchObject({ note: 'المصدر صار «من تأليفك»', newConcepts: ['مفهوم جديد'] });
    expect(drafts[2].data.source).toBe('ORIGINAL');
  });

  test('a cut-off reply says so', () => {
    expect(readReply('{"nafeer": "feed/1", "cards": [{"type": "FA', ctx).error).toBeTruthy();
  });

  test('blocks are stored the way the editor writes them', () => {
    expect(blockFrom({ type: 'TABLE', headers: ['أ'], rows: [['1']] }).content).toBe('{"headers":["أ"],"rows":[["1"]]}');
    expect(blockFrom({ type: 'LIST', items: ['أ', 'ب'], style: 'numbered' })).toMatchObject({ content: 'أ\nب', metadata: { style: 'NUMBERED' } });
    expect(blockFrom({ type: 'EXAMPLE', steps: ['أ'] }).metadata).toEqual({ interactive: true, steps: ['أ'] });
    expect(blockFrom({ type: 'IMAGE', text: 'x' })).toBeNull();
    expect(blockFrom({ type: 'TEXT', text: '' })).toBeNull();
  });
});
