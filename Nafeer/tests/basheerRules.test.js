import { describe, expect, test } from 'vitest';
import { WHY, SURFACES, feedSwitchable, firstFix, questionSurfaces } from '@/lib/basheerRules';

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
