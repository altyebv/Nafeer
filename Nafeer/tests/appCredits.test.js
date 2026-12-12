import { describe, it, expect, vi } from 'vitest';

// ─── Who made a lesson, as the app names them (lib/credits.js) ────────────────

const { q, lessons, people } = vi.hoisted(() => {
  const q = (v) => ({ select: () => q(v), lean: async () => v });
  return { q, lessons: [], people: [] };
});

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/SeedActor', () => ({ REAL_PEOPLE: {} }));
vi.mock('@/lib/models/Lesson', () => ({
  Lesson: { find: vi.fn((f) => q(lessons.filter((l) => f.contentId.$in.includes(l.contentId)))) },
}));
vi.mock('@/lib/models/Contributor', () => ({
  // Real people only: the seed actor is never found.
  Contributor: { find: vi.fn((f) => q(people.filter((p) => f._id.$in.includes(p._id)))) },
}));

const { creditsForApp, appCredits } = await import('@/lib/credits');
const { Lesson } = await import('@/lib/models/Lesson');

const at = (day) => new Date(`2026-12-0${day}T10:00:00Z`);
const names = { sara: 'سارة', ali: 'علي', mona: 'منى', khalid: 'خالد' };
const nameOf = (id) => names[id];

describe('creditsForApp', () => {
  it('lists authors, then editors, then reviewers, each in the order credited', () => {
    const lesson = {
      createdBy: 'sara',
      credits: [
        { contributorId: 'khalid', kind: 'reviewer', at: at(3) },
        { contributorId: 'mona', kind: 'editor', at: at(2) },
        { contributorId: 'ali', kind: 'editor', at: at(1) },
      ],
    };
    expect(creditsForApp(lesson, nameOf)).toEqual([
      { name: 'سارة', role: 'AUTHOR' },
      { name: 'علي', role: 'EDITOR' },
      { name: 'منى', role: 'EDITOR' },
      { name: 'خالد', role: 'REVIEWER' },
    ]);
  });

  it('lists a person once, in their first role', () => {
    const lesson = {
      createdBy: 'sara',
      credits: [{ contributorId: 'sara', kind: 'editor', at: at(1) }],
    };
    expect(creditsForApp(lesson, nameOf)).toEqual([{ name: 'سارة', role: 'AUTHOR' }]);
  });

  it('credits whoever claimed a scaffold, not the seed actor', () => {
    const lesson = {
      createdBy: 'seed',
      credits: [{ contributorId: 'ali', kind: 'author', at: at(1) }],
    };
    expect(creditsForApp(lesson, nameOf)).toEqual([{ name: 'علي', role: 'AUTHOR' }]);
  });

  it('is null when nobody it names is a person', () => {
    expect(creditsForApp({ createdBy: 'seed', credits: [] }, nameOf)).toBeNull();
    expect(creditsForApp({ createdBy: 'sara' }, () => '  ')).toBeNull();
    expect(creditsForApp(null, nameOf)).toBeNull();
  });
});

describe('appCredits', () => {
  it('reads the live lessons and names people as they are now, without their ids', async () => {
    lessons.push(
      {
        contentId: 'L1',
        createdBy: 'sara',
        credits: [{ contributorId: 'khalid', kind: 'reviewer', name: 'خالد القديم', at: at(1) }],
      },
      { contentId: 'L2', createdBy: 'seed', credits: [] },
    );
    people.push({ _id: 'sara', name: 'سارة' }, { _id: 'khalid', name: 'خالد' });

    const byLesson = await appCredits(['L1', 'L2', 'L1']);
    expect(byLesson.get('L1')).toEqual([
      { name: 'سارة', role: 'AUTHOR' },
      { name: 'خالد', role: 'REVIEWER' },
    ]);
    expect(byLesson.get('L2')).toBeNull();
    expect(Lesson.find).toHaveBeenCalledWith({ contentId: { $in: ['L1', 'L2'] } });
  });

  it('names someone who left as a friend «أحد أصدقاء بشير», and a named leaver by name', async () => {
    lessons.push({
      contentId: 'L3',
      createdBy: 'omar',
      credits: [{ contributorId: 'huda', kind: 'reviewer', at: at(1) }],
    });
    people.push(
      { _id: 'omar', name: 'عمر', status: 'left', left: { remembered: 'friend' } },
      { _id: 'huda', name: 'هدى', status: 'left', left: { remembered: 'named' } },
    );
    expect((await appCredits(['L3'])).get('L3')).toEqual([
      { name: 'أحد أصدقاء بشير', role: 'AUTHOR' },
      { name: 'هدى', role: 'REVIEWER' },
    ]);
  });

  it('asks nothing for no lessons', async () => {
    Lesson.find.mockClear();
    expect((await appCredits([])).size).toBe(0);
    expect(Lesson.find).not.toHaveBeenCalled();
  });
});
