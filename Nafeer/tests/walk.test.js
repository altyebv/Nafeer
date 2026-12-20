import { describe, expect, it } from 'vitest';
import { changedStepIds, clearWalk, loadWalk, previousNotes, reconcileWalk, saveWalk, walkComplete, walkFindings, walkKey, walkSteps } from '@/lib/walk';

// docs/review-conversation.md R3: the walk's screens, findings and drafts.

const lesson = (over = {}) => ({
  id: 'L1', title: 'درس', summary: 'ملخص', hook: 'سؤال؟',
  sections: [
    { id: 's1', title: 'الفكرة', blocks: [{ id: 'b1', type: 'TEXT', content: 'نص' }] },
    { id: 's2', title: 'مثال', blocks: [{ id: 'b2', type: 'IMAGE', content: '' }, { id: 'b3', type: 'TEXT', content: ' ' }] },
  ],
  questions: [{ id: 'q1', text: 'سؤال', type: 'MCQ' }],
  feed: [],
  checkpoints: [],
  draftConcepts: [],
  ...over,
});

function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

describe('walkSteps', () => {
  it('goes findings, each section, questions, then the decision; no feed screen without cards', () => {
    expect(walkSteps(lesson()).map((s) => s.id)).toEqual(['before', 'section:s1', 'section:s2', 'questions', 'checklist']);
  });

  it('anchors a section screen as the reader labels it', () => {
    expect(walkSteps(lesson())[2].anchor).toEqual({ kind: 'section', id: 's2', label: 'القسم 2: مثال' });
  });
});

describe('walkFindings', () => {
  it('finds what the phone hides, and marks an image not uploaded as blocking', () => {
    const f = walkFindings(lesson({ summary: '', checkpoints: [{ id: 'c1', type: 'SHORT_ANSWER', sectionId: 's1', textAr: 'اشرح' }] }));
    const ids = f.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['summary', 'image:b2', 'blank:b3', 'inline:c1']));
    expect(f.find((x) => x.id === 'image:b2').blocks).toBe(true);
    expect(f.find((x) => x.id === 'blank:b3').anchor).toEqual({ kind: 'block', id: 'b3', label: 'القسم 2 · العنصر 2' });
    expect(f.find((x) => x.id === 'inline:c1').anchor.id).toBe('s1');
  });

  it('leaves out checkpoints the app asks inside the lesson', () => {
    const f = walkFindings(lesson({ checkpoints: [{ id: 'c1', type: 'MCQ', sectionId: 's1' }] }));
    expect(f.some((x) => x.id === 'inline:c1')).toBe(false);
  });

  it('names draft concepts and held cards', () => {
    const f = walkFindings(lesson({ draftConcepts: ['التعرية'], feed: [{ id: 'f1', held: 'مفهومها مسودة' }] }));
    expect(f.map((x) => x.id)).toEqual(expect.arrayContaining(['concepts', 'held:f1']));
  });
});

describe('walkComplete', () => {
  const steps = walkSteps(lesson());
  it('needs a reaction on every screen before the decision', () => {
    expect(walkComplete(steps, { before: 'ok', 'section:s1': 'ok', 'section:s2': 'note' })).toBe(false);
    expect(walkComplete(steps, { before: 'ok', 'section:s1': 'ok', 'section:s2': 'note', questions: 'ok' })).toBe(true);
  });
  it('is complete when skipped on purpose', () => {
    expect(walkComplete(steps, {}, true)).toBe(true);
  });
});

describe('walk drafts', () => {
  it('saves and loads per lesson and stamp, and drops other stamps of the lesson', () => {
    const st = memoryStorage();
    st.setItem(walkKey('L2', 'x'), '{}');
    saveWalk(st, 'L1', 'old', { step: 1, reactions: {}, notes: [], skipped: false });
    saveWalk(st, 'L1', 'new', { step: 2, reactions: { before: 'ok' }, notes: [{ text: 'ن', anchor: { kind: 'lesson' } }], skipped: false });
    expect(st.getItem(walkKey('L1', 'old'))).toBeNull();
    expect(st.getItem(walkKey('L2', 'x'))).toBe('{}');
    const w = loadWalk(st, 'L1', 'new');
    expect(w.step).toBe(2);
    expect(w.notes).toHaveLength(1);
    // Another stamp of the same lesson: the walk is carried over, to be reconciled.
    expect(loadWalk(st, 'L1', 'other').carried).toEqual({ stamp: 'new', readAt: null });
    expect(loadWalk(st, 'L3', 'x')).toEqual({ step: 0, reactions: {}, notes: [], skipped: false });
  });

  it('survives broken storage and clears a lesson', () => {
    const st = memoryStorage();
    st.setItem(walkKey('L1', 's'), 'not json');
    expect(loadWalk(st, 'L1', 's').step).toBe(0);
    clearWalk(st, 'L1');
    expect(st.length).toBe(0);
    expect(loadWalk(null, 'L1', 's').notes).toEqual([]);
  });
});

describe('changes (R4)', () => {
  const edits = [
    { entity: 'block', id: 'b3', sectionId: 's2', action: 'edited', at: '2026-12-10T10:00:00Z' },
    { entity: 'lesson', id: 'L1', sectionId: null, action: 'edited', at: '2026-12-10T12:00:00Z' },
  ];
  const steps = walkSteps(lesson());

  it('maps edits to their screens, only after a time', () => {
    expect(changedStepIds(steps, edits).sort()).toEqual(['before', 'section:s2']);
    expect(changedStepIds(steps, edits, '2026-12-10T11:00:00Z')).toEqual(['before']);
  });

  it('a carried walk loses the reactions of changed screens and keeps its notes', () => {
    const walk = {
      step: 3, reactions: { before: 'ok', 'section:s1': 'ok', 'section:s2': 'note', questions: 'ok' },
      notes: [{ key: 'k', text: 'ن', anchor: { kind: 'lesson' } }], skipped: true,
      carried: { stamp: 'old', readAt: '2026-12-10T09:00:00Z' },
    };
    const r = reconcileWalk(walk, steps, edits.slice(0, 1), '2026-12-10T13:00:00Z');
    expect(r.reactions).toEqual({ before: 'ok', 'section:s1': 'ok', questions: 'ok' });
    expect(r.changed).toEqual(['section:s2']);
    expect(r.notes).toHaveLength(1);
    expect(r.skipped).toBe(false);
    expect(r.carried).toBeUndefined();
    expect(r.readAt).toBe('2026-12-10T13:00:00Z');
    expect(walkComplete(steps, r.reactions)).toBe(false);
  });

  it('a change the history cannot place marks every section', () => {
    const r = reconcileWalk({ step: 0, reactions: {}, notes: [], carried: { stamp: 'o', readAt: null } }, steps, [], 'now');
    expect(r.changed).toEqual(['before', 'section:s1', 'section:s2']);
  });

  it('round 2 walks only the sections changed since the return, with the earlier notes first', () => {
    const back = lesson({
      status: 'review', reviewState: { round: 1 }, edits: edits.slice(0, 1),
      review: [{ id: 'n1', round: 1, text: 'قديمة' }, { id: 'n0', round: 0, text: 'أقدم' }],
    });
    expect(previousNotes(back).map((n) => n.id)).toEqual(['n1']);
    expect(walkSteps(back, { changesOnly: true }).map((s) => s.id)).toEqual(['before', 'previous', 'section:s2', 'checklist']);
    expect(walkSteps(back).map((s) => s.id)).toEqual(['before', 'previous', 'section:s1', 'section:s2', 'questions', 'checklist']);
  });
});

describe('widgets in the walk (C5)', () => {
  const withWidgets = () => lesson({
    sections: [
      { id: 's1', title: 'الفكرة', blocks: [{ id: 'b1', type: 'TEXT', content: 'نص' }] },
      { id: 's2', title: 'جرّب', blocks: [
        { id: 'w1', type: 'WIDGET', metadata: { widget: 'lens', params: { f: 10 } } },
        { id: 'w2', type: 'WIDGET', metadata: JSON.stringify({ request: { does: 'x' } }) },
      ] },
    ],
  });

  it('adds «التجارب» after the sections when the lesson has a widget', () => {
    expect(walkSteps(withWidgets()).map((s) => s.id)).toEqual(['before', 'section:s1', 'section:s2', 'widgets', 'questions', 'checklist']);
    expect(walkSteps(lesson()).some((s) => s.kind === 'widgets')).toBe(false);
  });

  it('a changes-only walk has it only when a section with a widget changed', () => {
    const at = '2026-12-01T00:00:00Z';
    const l = { ...withWidgets(), status: 'review', reviewState: { round: 1 }, review: [] };
    expect(walkSteps({ ...l, edits: [{ sectionId: 's1', at }] }, { changesOnly: true }).some((s) => s.id === 'widgets')).toBe(false);
    expect(walkSteps({ ...l, edits: [{ sectionId: 's2', at }] }, { changesOnly: true }).some((s) => s.id === 'widgets')).toBe(true);
  });

  it('a widget block edit marks «التجارب» changed too', () => {
    const steps = walkSteps(withWidgets());
    expect(changedStepIds(steps, [{ sectionId: 's2', entity: 'block', label: 'WIDGET', at: '2026-12-01' }]).sort()).toEqual(['section:s2', 'widgets']);
  });

  it('a widget block that names no widget is a finding that blocks approval', () => {
    const f = walkFindings(withWidgets()).find((x) => x.id === 'widget:w2');
    expect(f.blocks).toBe(true);
    expect(walkFindings(withWidgets()).some((x) => x.id === 'widget:w1')).toBe(false);
  });
});
