import { describe, expect, test } from 'vitest';
import {
  WHY, SURFACES, choose, feedSwitchable, firstFix, isSuggested, questionSurfaces, questionValue,
  suggestCognitive, suggestMinutes, suggestSeconds, withSuggestions, blockTag, cardLength, lessonLevels,
} from '@/lib/basheerRules';

// A practice MCQ that reaches every place a practice question can.
const mcq = (extra = {}) => ({
  id: 'q1', type: 'MCQ', textAr: 'سؤال؟', options: ['أ', 'ب'], correctAnswer: 'أ',
  lessonId: 'l1', isCheckpoint: false, sectionId: null,
  feedEligible: true, conceptIds: ['c1'], source: 'ORIGINAL', ...extra,
});

const where = (q, ctx) => Object.fromEntries(questionSurfaces(q, ctx).map((s) => [s.id, s]));
const onAt = (q, ctx) => questionSurfaces(q, ctx).filter((s) => s.on).map((s) => s.id);

describe('where a question appears in Basheer (guideline §4.6)', () => {
  test('the five places, in the order the editor shows them', () => {
    expect(SURFACES.map((s) => s.id)).toEqual(['practice', 'exams', 'inline', 'bridge', 'feed']);
  });

  test('a practice MCQ with a concept: practice and the feed', () => {
    expect(onAt(mcq())).toEqual(['practice', 'feed']);
  });

  test('exams: only once an exam holds it', () => {
    expect(where(mcq()).exams).toMatchObject({ on: false, fix: false });
    expect(where(mcq(), { exams: [{ questionIds: ['q1'] }] }).exams.on).toBe(true);
  });

  test('the feed needs a concept: without one it is a fix, not a choice', () => {
    expect(where(mcq({ conceptIds: [] })).feed).toMatchObject({ on: false, fix: true, reason: 'بلا مفهوم' });
  });

  test('the feed switched off is the author’s choice', () => {
    expect(where(mcq({ feedEligible: false })).feed).toMatchObject({ on: false, fix: false });
  });

  test('the feed and the bridge ask only MCQ and true/false', () => {
    const q = mcq({ type: 'COMPARE', source: 'MINISTRY_FINAL' });
    expect(where(q).feed).toMatchObject({ on: false, fix: false });
    expect(where(q).bridge).toMatchObject({ on: false, fix: false });
    expect(feedSwitchable(q)).toBe(false);
    expect(feedSwitchable(mcq({ type: 'TRUE_FALSE' }))).toBe(true);
  });

  test('the bridge: a ministry question of the lesson, not a checkpoint', () => {
    expect(where(mcq({ source: 'MINISTRY_FINAL' })).bridge.on).toBe(true);
    expect(where(mcq({ source: 'MINISTRY_SEMIFINAL' })).bridge.on).toBe(true);
    expect(where(mcq({ source: 'SCHOOL_EXAM' })).bridge).toMatchObject({ on: false, fix: false });
    expect(where(mcq({ source: 'MINISTRY_FINAL', lessonId: null })).bridge).toMatchObject({ on: false, fix: true });
  });

  test('inside the lesson: a checkpoint the app can ask', () => {
    const cp = mcq({ isCheckpoint: true, sectionId: 's1' });
    expect(where(cp).inline.on).toBe(true);
    expect(where(cp).bridge).toMatchObject({ on: false, fix: false });
    expect(where(mcq()).inline).toMatchObject({ on: false, fix: false });
  });

  test('a checkpoint that cannot be asked says why, as a fix', () => {
    const noKey = mcq({ isCheckpoint: true, sectionId: 's1', correctAnswer: '' });
    expect(where(noKey).inline).toMatchObject({ on: false, fix: true, reason: 'حدّد الخيار الصحيح' });
    const noSection = mcq({ isCheckpoint: true, sectionId: null });
    expect(where(noSection).inline).toMatchObject({ on: false, fix: true });
  });

  test('firstFix names the first place a question misses for something it lacks', () => {
    expect(firstFix(questionSurfaces(mcq()))).toBe(null);
    expect(firstFix(questionSurfaces(mcq({ conceptIds: [] })))).toBe('المراجعة السريعة: بلا مفهوم');
  });
});

describe('the «ليه؟» lines', () => {
  test('one line each, with Western digits', () => {
    for (const [key, line] of Object.entries(WHY)) {
      expect(line.trim(), key).toBe(line);
      expect(line, key).not.toMatch(/\n/);
      expect(line, key).not.toMatch(/[٠-٩]/);
    }
  });
});

describe('suggested values (G2)', () => {
  test('an item without `chosen`: only the old silent default is a suggestion', () => {
    expect(isSuggested({ cognitiveLevel: 'RECALL' }, 'cognitiveLevel', 'question')).toBe(true);
    expect(isSuggested({ cognitiveLevel: 'APPLY' }, 'cognitiveLevel', 'question')).toBe(false);
    expect(isSuggested({ estimatedMinutes: 15 }, 'estimatedMinutes', 'lesson')).toBe(true);
    expect(isSuggested({ estimatedMinutes: 20 }, 'estimatedMinutes', 'lesson')).toBe(false);
  });

  test('with `chosen`, the list decides whatever the value', () => {
    expect(isSuggested({ chosen: [], cognitiveLevel: 'APPLY' }, 'cognitiveLevel', 'question')).toBe(true);
    expect(isSuggested({ chosen: ['cognitiveLevel'], cognitiveLevel: 'RECALL' }, 'cognitiveLevel', 'question')).toBe(false);
  });

  test('choosing one field on an older question keeps the others it had set', () => {
    expect(choose({ cognitiveLevel: 'RECALL', estimatedSeconds: 90 }, 'cognitiveLevel', 'question'))
      .toEqual(['estimatedSeconds', 'cognitiveLevel']);
    expect(choose({ chosen: ['cognitiveLevel'] }, 'cognitiveLevel', 'question')).toEqual(['cognitiveLevel']);
  });

  test('thinking level follows difficulty, a step up for written answers', () => {
    expect(suggestCognitive({ type: 'MCQ', difficulty: 2 })).toBe('RECALL');
    expect(suggestCognitive({ type: 'MCQ', difficulty: 3 })).toBe('UNDERSTAND');
    expect(suggestCognitive({ type: 'MCQ', difficulty: 4 })).toBe('APPLY');
    expect(suggestCognitive({ type: 'EXPLAIN', difficulty: 2 })).toBe('UNDERSTAND');
    expect(suggestCognitive({ type: 'COMPARE', difficulty: 4 })).toBe('ANALYZE');
  });

  test('seconds by type, half again when hard', () => {
    expect(suggestSeconds({ type: 'TRUE_FALSE', difficulty: 2 })).toBe(20);
    expect(suggestSeconds({ type: 'MCQ', difficulty: 4 })).toBe(45);
    expect(suggestSeconds({ type: 'EXPLAIN', difficulty: 3 })).toBe(120);
  });

  test('saving fills suggestions and writes `chosen`', () => {
    const q = withSuggestions({ type: 'MCQ', difficulty: 3, cognitiveLevel: 'RECALL', estimatedSeconds: 90 });
    expect(q).toMatchObject({ cognitiveLevel: 'UNDERSTAND', estimatedSeconds: 90, chosen: ['estimatedSeconds'] });
    const kept = withSuggestions({ ...q, difficulty: 4 });
    expect(kept).toMatchObject({ cognitiveLevel: 'APPLY', estimatedSeconds: 90 });
    expect(questionValue({ type: 'TRUE_FALSE', difficulty: 2, chosen: [] }, 'estimatedSeconds')).toBe(20);
  });

  test('minutes from the lesson: 100 words a minute, plus pictures and checkpoints', () => {
    expect(suggestMinutes([])).toBe(3);
    const words = (n) => Array.from({ length: n }, () => 'كلمة').join(' ');
    expect(suggestMinutes([{ type: 'TEXT', content: words(950) }])).toBe(10);
    expect(suggestMinutes([
      { type: 'TEXT', content: `<p>${words(400)}</p>` },
      { type: 'IMAGE', content: null }, { type: 'QUESTION', content: null },
    ])).toBe(6);
  });
});

describe('readiness on Basheer’s levels (G3)', () => {
  const lesson = { id: 'l1', title: 'الدرس', metadata: { hook: 'كيف؟', orientation: ['أ'], forwardPull: 'ب' } };
  const sections = [
    { id: 's1', lessonId: 'l1', title: 'الفكرة', order: 1, partIndex: 0, conceptIds: ['c1'] },
    { id: 's2', lessonId: 'l1', title: 'تطبيق', order: 2, partIndex: 1, conceptIds: [] },
  ];
  const concepts = [{ id: 'c1' }];
  const rows = (list) => list.map((r) => r.id);

  test('unseen: a section, a question and a card with no concept', () => {
    const { unseen, broken } = lessonLevels(lesson, {
      sections, concepts, questions: [mcq({ conceptIds: ['gone'] })],
      feedItems: [{ id: 'f1', lessonId: 'l1', type: 'DEFINITION' }],
    });
    expect(rows(unseen)).toEqual(['concept:s2', 'questions:concept', 'feed:f1']);
    expect(broken).toEqual([]);
  });

  test('unseen: a checkpoint the app cannot ask is one row, at its block', () => {
    const q = mcq({ id: 'cp', isCheckpoint: true, sectionId: 's1', type: 'FILL_BLANK', options: ['كلمة'], correctAnswer: 'كلمة' });
    const { unseen } = lessonLevels(lesson, {
      sections: [sections[0]], concepts, questions: [q], blocks: [{ id: 'b1', sectionId: 's1', type: 'QUESTION', content: 'cp' }],
    });
    expect(unseen).toHaveLength(1);
    expect(unseen[0]).toMatchObject({ label: 'نقطة تحقق لن تُسأل: كلمات الفراغ ناقصة', target: 'b1', sectionId: 's1' });
  });

  test('smarter: the hook’s answer and a ministry question per part', () => {
    const bridge = mcq({ source: 'MINISTRY_FINAL' });
    const { smarter } = lessonLevels(lesson, { sections, concepts, questions: [bridge] });
    expect(rows(smarter)).toEqual(['hookAnswer', 'bridge']);
    expect(smarter[1].label).toBe('سؤال وزارة للجزء الثاني');
  });

  test('smarter: every question left on suggested values, but not just one', () => {
    const plain = (id) => mcq({ id, chosen: [] });
    const has = (questions) => rows(lessonLevels(lesson, { sections: [], questions }).smarter).includes('defaults');
    expect(has([plain('a')])).toBe(false);
    expect(has([plain('a'), plain('b')])).toBe(true);
    expect(has([plain('a'), { ...plain('b'), difficulty: 3 }])).toBe(false);
  });

  test('block tags: only on what will not be asked or reviewed', () => {
    const q = mcq({ id: 'cp', isCheckpoint: true, sectionId: 's1' });
    expect(blockTag({ type: 'QUESTION', content: 'cp' }, [q], 's1')).toBeNull();
    expect(blockTag({ type: 'QUESTION', content: 'gone' }, [q], 's1')).toBe('لن تُسأل: بلا سؤال');
    expect(blockTag({ type: 'VERSE', content: 'بيت' }, [], 's1')).toBe('لن تُراجَع: بلا قطعة حفظ');
    expect(blockTag({ type: 'VERSE', content: 'بيت', metadata: JSON.stringify({ pieceId: 'p' }) }, [], 's1')).toBeNull();
  });

  test('a card past 320 characters is split, unless it has markup', () => {
    expect(cardLength('أ'.repeat(287)).label).toBe('287 / 320');
    expect(cardLength('أ'.repeat(321)).label).toBe('صفحتان');
    expect(cardLength(`**${'أ'.repeat(400)}**`).over).toBe(false);
  });
});
