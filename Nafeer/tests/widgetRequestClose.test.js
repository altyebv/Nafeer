import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── A widget request goes with its block (docs/together.md C5) ──────────────
// Deleting the block, its section or its lesson closes a widget need nobody
// has taken; one a developer took or delivered stays for the board.

const db = vi.hoisted(() => ({ block: null, blocks: [], closes: [] }));
const q = (v) => ({ select: () => q(v), lean: async () => v });

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/authoredStats', () => ({ recountAuthoredLater: vi.fn() }));
vi.mock('@/lib/api/contentHistory', () => ({ writeItemHistory: vi.fn(async () => {}) }));
vi.mock('@/lib/models/Question', () => ({ Question: { deleteOne: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({})) } }));
vi.mock('@/lib/models/Block', () => ({
  Block: {
    findOne: () => q(db.block),
    find: () => q(db.blocks),
    deleteOne: vi.fn(async () => ({ deletedCount: db.block ? 1 : 0 })),
    deleteMany: vi.fn(async () => ({ deletedCount: db.blocks.length })),
  },
}));
vi.mock('@/lib/models/Section', () => ({
  Section: {
    findOne: () => q({ contentId: 'sec', lessonContentId: 'L' }),
    find: () => q([{ contentId: 'sec' }]),
    deleteOne: vi.fn(async () => ({ deletedCount: 1 })),
    deleteMany: vi.fn(async () => ({ deletedCount: 1 })),
  },
}));
vi.mock('@/lib/models/Need', () => ({
  Need: { updateMany: vi.fn(async (f, u) => { db.closes.push({ f, u }); return { modifiedCount: 1 }; }) },
}));

const { deleteBlock, deleteSection, deleteLessonContent } = await import('@/lib/api/content');

beforeEach(() => Object.assign(db, { block: null, blocks: [], closes: [] }));

describe('closing a widget request with its block', () => {
  it('deleting a widget block closes its request while still open', async () => {
    db.block = { contentId: 'w1', type: 'WIDGET', sectionContentId: 'sec' };
    await deleteBlock('w1');
    expect(db.closes).toHaveLength(1);
    expect(db.closes[0].f).toEqual({ kind: 'widget', status: 'open', blockId: { $in: ['w1'] } });
    expect(db.closes[0].u.$set.status).toBe('closed');
  });

  it('any other block leaves the board alone', async () => {
    db.block = { contentId: 't1', type: 'TEXT', sectionContentId: 'sec' };
    await deleteBlock('t1');
    expect(db.closes).toEqual([]);
  });

  it('deleting a section closes the requests of its widget blocks only', async () => {
    db.blocks = [{ contentId: 't1', type: 'TEXT' }, { contentId: 'w1', type: 'WIDGET' }, { contentId: 'w2', type: 'WIDGET' }];
    await deleteSection('sec');
    expect(db.closes[0].f.blockId).toEqual({ $in: ['w1', 'w2'] });
  });

  it('deleting a lesson closes its open widget requests', async () => {
    await deleteLessonContent('L');
    expect(db.closes[0].f).toEqual({ kind: 'widget', status: 'open', lessonId: 'L' });
  });
});
