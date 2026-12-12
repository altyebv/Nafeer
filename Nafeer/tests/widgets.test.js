import { describe, it, expect, vi, beforeEach } from 'vitest';
import catalogue from '../widget-kit/catalogue.json';
import {
  checkWidgetBlock, checkWidgetFiles, widgetHoldBack, setParam, suggestKey, entryFromDraft, stillUrl, stillFor,
} from '@/shared/widgets';
import { draftTemplate } from '@/shared/widgetTemplate';
import { zip } from '@/shared/zip';
import { blockMetadataForApp } from '@/lib/appExport';

// ─── Widgets (docs/widgets.md §6, docs/together.md C5) ───────────────────────
// The block's checks against the real catalogue, publish's hold-back, the
// checks on a widget's files written in Nafeer, and the need → code → review
// flow on the server.

const W = catalogue.widgets;
const block = (metadata, extra = {}) => ({ type: 'WIDGET', content: 'جرّب.', metadata, ...extra });
const codes = (b, entry, opts) => checkWidgetBlock(b, entry, opts).map((i) => i.code);

describe('a widget block against the catalogue', () => {
  it('every widget\'s own example passes, with its line and task', () => {
    for (const [name, e] of Object.entries(W)) {
      if (!e.example) continue;
      const b = block({ widget: name, params: e.example, task: { text: 'حاول.' } }, { conceptRef: 'c' });
      expect(checkWidgetBlock(b, e, { minVersionCode: 99 }).filter((i) => i.level === 'error'), name).toEqual([]);
    }
  });

  it('a block with no widget is an error, a request says so', () => {
    expect(codes(block({}), null)).toEqual(['none']);
    expect(checkWidgetBlock(block({ request: { does: 'x' } }), null)[0].text).toMatch('طُلبت');
  });

  it('a widget not in the catalogue, or a bad name, is an error', () => {
    expect(codes(block({ widget: 'nope' }), null)).toEqual(['unknown']);
    expect(codes(block({ widget: 'Bad Name' }), null)).toEqual(['name']);
  });

  it('an unknown key is caught with its likely meaning; a wrong type too', () => {
    const issues = checkWidgetBlock(block({ widget: 'free-fall', params: { Height: 10 } }), W['free-fall']);
    expect(issues[0]).toMatchObject({ code: 'key' });
    expect(issues[0].text).toMatch('height');
    expect(suggestKey('heigt', W['free-fall'].params)).toBe('height');
    expect(codes(block({ widget: 'free-fall', params: { height: 'tall' } }), W['free-fall'])).toContain('type');
    expect(codes(block({ widget: 'ohm', params: { circuit: 'diagonal' } }), W.ohm)).toContain('type');
  });

  it('a challenge must exist, report a value the widget gives, and have a task', () => {
    const ff = W['free-fall'];
    expect(codes(block({ widget: 'free-fall', params: { goal: 'together' } }), ff)).toEqual(['task']);
    expect(codes(block({ widget: 'free-fall', params: { goal: 'nope' }, task: { text: 'x' } }), ff)).toEqual(['goal']);
    expect(codes(block({ widget: 'free-fall', params: { goal: true }, task: { text: 'x' } }), ff)).toEqual(['goal']);
    expect(codes(block({ widget: 'gears', params: { goal: { is: 'zz', equals: 1 } }, task: { text: 'x' } }), W.gears)).toEqual(['goal']);
    expect(codes(block({ widget: 'gears', params: { goal: { is: 'n2', equals: 60, within: 0 } }, task: { text: 'x' } }), W.gears)).toEqual([]);
  });

  it('warns on a long «done», a decide widget with no concept, and a later build', () => {
    const long = 'ا'.repeat(201);
    expect(codes(block({ widget: 'free-fall', task: { done: long } }), W['free-fall'])).toEqual(['done']);
    expect(codes(block({ widget: 'cycle' }), W.cycle)).toEqual(['concept']);
    expect(codes(block({ widget: 'free-fall' }), W['free-fall'], { minVersionCode: 7 })).toEqual(['build']);
    expect(codes(block({ widget: 'free-fall' }), W['free-fall'], { minVersionCode: null })).toEqual([]);
  });

  it('a param set to its default is dropped, so the app keeps its own', () => {
    const spec = W['free-fall'].params.height;
    expect(setParam({}, 'height', spec.default, spec)).toEqual({});
    expect(setParam({ height: 3 }, 'height', undefined, spec)).toEqual({});
    expect(setParam({}, 'height', spec.default + 1, spec)).toEqual({ height: spec.default + 1 });
  });

  it('serves stills from the copied kit, and nothing else', () => {
    expect(stillUrl(stillFor('lens'))).toBe('/assets/widgets/lens/still.svg');
    expect(stillUrl('https://evil.example/x.svg')).toBeNull();
    expect(stillUrl('file:///android_asset/widgets/../x/still.svg')).toBeNull();
  });
});

describe('publish holds a widget block back', () => {
  it('when it names no widget, one not in the catalogue, or one past minVersionCode', () => {
    expect(widgetHoldBack(block({}), catalogue, 8)).toMatch('لا يسمّي');
    expect(widgetHoldBack(block({ widget: 'mine' }), catalogue, 8)).toMatch('ليست في الفهرس');
    expect(widgetHoldBack(block({ widget: 'lens' }), catalogue, 7)).toMatch('الإصدار 8');
    expect(widgetHoldBack(block({ widget: 'lens' }), catalogue, 8)).toBeNull();
  });

  it('treats an absent minVersionCode as 0', () => {
    expect(widgetHoldBack(block({ widget: 'lens' }), catalogue, undefined)).toMatch('الإصدار 8');
  });

  it('never sends the request to the app', () => {
    const out = JSON.parse(blockMetadataForApp('WIDGET', { widget: 'lens', request: { needId: 'n' } }));
    expect(out).toEqual({ widget: 'lens' });
    expect(blockMetadataForApp('WIDGET', '{"widget":"lens"}')).toBe('{"widget":"lens"}');
  });
});

describe('a widget\'s files written in Nafeer', () => {
  const opts = { catalogue: new Set(Object.keys(W)), taken: new Set(['taken-one']) };
  const tpl = draftTemplate('scale-map', 'مقياس الرسم');

  it('the starting template passes its own checks', () => {
    expect(checkWidgetFiles('scale-map', tpl, opts).filter((i) => i.level === 'error')).toEqual([]);
    expect(entryFromDraft('scale-map', tpl.json)).toMatchObject({ draft: true, kind: 'tune' });
  });

  it('refuses a name in the catalogue, taken, or not a folder name', () => {
    const errs = (n) => checkWidgetFiles(n, tpl, opts).filter((i) => i.file === null).map((i) => i.text);
    expect(errs('lens').length).toBe(1);
    expect(errs('taken-one').length).toBe(1);
    expect(errs('Scale Map').length).toBe(1);
  });

  it('refuses the network, modules and written colours in the code', () => {
    const bad = (js) => checkWidgetFiles('x', { ...tpl, js }, opts).filter((i) => i.level === 'error' && i.file === 'widget.js');
    expect(bad(`${tpl.js}\nfetch('/x');`).length).toBeGreaterThan(0);
    expect(bad(`${tpl.js}\nnew WebSocket('ws://x');`).length).toBeGreaterThan(0);
    expect(bad(`import x from 'y';\n${tpl.js}`).length).toBeGreaterThan(0);
    expect(bad(`${tpl.js}\nconst c = '#ff0000';`)[0].line).toBeGreaterThan(1);
    const html = checkWidgetFiles('x', { ...tpl, html: tpl.html.replace('</head>', '<script src="https://cdn.example/a.js"></script></head>') }, opts);
    expect(html.some((i) => i.file === 'index.html' && i.level === 'error')).toBe(true);
  });

  it('refuses a widget.json the app could not read, and a still with script', () => {
    const json = checkWidgetFiles('x', { ...tpl, json: '{ nope' }, opts);
    expect(json.some((i) => i.file === 'widget.json' && i.level === 'error')).toBe(true);
    const svg = checkWidgetFiles('x', { ...tpl, svg: '<svg><script>alert(1)</script></svg>' }, opts);
    expect(svg.some((i) => i.file === 'still.svg' && i.level === 'error')).toBe(true);
  });
});

describe('the zip the owner downloads', () => {
  it('is a stored zip with every file and its folder', () => {
    const bytes = zip([{ path: 'a/widget.js', text: 'hello' }, { path: 'a/still.svg', text: 'سلام' }]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(0x3610a686);  // crc32("hello")
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(new TextDecoder().decode(bytes)).toContain('a/still.svg');
  });
});

// ── The server: a widget need's code ──────────────────────────────────────────

const db = vi.hoisted(() => ({ need: null, lesson: null, code: null, taken: [], writes: [], audits: [] }));
const q = (v) => ({ select: () => q(v), lean: async () => v, sort: () => q(v), limit: () => q(v) });
vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/FirebaseAdmin', () => ({ getManifest: vi.fn(async () => ({ minVersionCode: 8 })) }));
vi.mock('@/lib/audit', () => ({ recordAudit: vi.fn(async (a, e) => { db.audits.push(e); }) }));
vi.mock('@/lib/models/Need', () => ({ Need: { findById: () => q(db.need), find: () => q([]) } }));
vi.mock('@/lib/models/Lesson', () => ({ Lesson: { findOne: () => q(db.lesson), find: () => q([]) } }));
vi.mock('@/lib/models/Section', () => ({ Section: { find: () => q([]) } }));
vi.mock('@/lib/models/Block', () => ({ Block: { find: () => q([]) } }));
vi.mock('@/lib/models/WidgetCode', () => ({
  WidgetCode: {
    findOne: () => q(db.code),
    find: () => q(db.taken.map((name) => ({ name }))),
    updateOne: vi.fn(async (f, u, o) => { db.writes.push({ f, u, o }); return { modifiedCount: 1 }; }),
    findOneAndUpdate: vi.fn((f, u) => { db.writes.push({ f, u }); return q(db.code?.status === 'accepted' ? db.code : null); }),
  },
}));

const { saveCode, submitCode, codeDecided, readCode, markAdded, heldWidgets, minVersionCode } = await import('@/lib/widgets');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const N = 'c'.repeat(24);
const dev = { id: B, name: 'لينا', role: 'contributor' };
const poster = { id: A, name: 'منى', subject: 'GEOGRAPHY', role: 'contributor' };
const files = draftTemplate('scale-map', 'مقياس');

beforeEach(() => Object.assign(db, {
  need: { _id: N, kind: 'widget', status: 'taken', takenBy: B, takenName: 'لينا', postedBy: A, postedName: 'منى', subjectId: 'GEOGRAPHY', lessonId: 'G1', blockId: 'blk', text: 'x' },
  lesson: { contentId: 'G1', title: 'الخرائط', subjectId: 'GEOGRAPHY', createdBy: A, ownerId: null },
  code: null, taken: [], writes: [], audits: [],
}));

describe('a widget need\'s code', () => {
  it('its developer saves while the need is theirs; nobody else', async () => {
    expect(await saveCode(dev, N, { name: 'scale-map', files })).toEqual({ ok: true });
    expect(db.writes[0].u.$set).toMatchObject({ name: 'scale-map', status: 'draft' });
    expect(db.writes[0].o).toEqual({ upsert: true });
    expect((await saveCode(poster, N, { name: 'scale-map', files })).status).toBe(409);
    db.need.status = 'delivered';
    expect((await saveCode(dev, N, { name: 'scale-map', files })).status).toBe(409);
  });

  it('refuses a name already in the catalogue or used by another widget', async () => {
    expect((await saveCode(dev, N, { name: 'lens', files })).ok).toBe(false);
    db.taken = ['scale-map'];
    expect((await saveCode(dev, N, { name: 'scale-map', files })).ok).toBe(false);
  });

  it('is sent only once saved and passing, and keeps the round', async () => {
    expect((await submitCode(dev, db.need)).ok).toBe(false);
    db.code = { _id: 'k', by: B, name: 'scale-map', files: { ...files, js: `${files.js}\nfetch('/api')` }, submissions: [] };
    expect((await submitCode(dev, db.need)).error).toMatch('widget.js');
    db.code.files = files;
    expect(await submitCode(dev, db.need)).toMatchObject({ ok: true, name: 'scale-map' });
    expect(db.writes.at(-1).u.$set.status).toBe('submitted');
    expect(db.writes.at(-1).u.$set.submissions).toHaveLength(1);
  });

  it('follows the review: accepted, or back to a draft', async () => {
    await codeDecided(N, 'accept');
    expect(db.writes.at(-1).u.$set.status).toBe('accepted');
    await codeDecided(N, 'return');
    expect(db.writes.at(-1).u.$set).toEqual({ status: 'draft' });
  });

  it('is read by its developer, the poster, the lead and the owner; edited only by its developer', async () => {
    db.code = { name: 'scale-map', status: 'draft', files, submissions: [] };
    expect((await readCode(dev, N)).can).toEqual({ edit: true, decide: false });
    expect((await readCode(poster, N)).can).toEqual({ edit: false, decide: false });
    const stranger = { id: 'd'.repeat(24), role: 'contributor', subject: 'PHYSICS' };
    expect((await readCode(stranger, N)).status).toBe(403);
    db.need.status = 'delivered';
    const lead = { id: 'e'.repeat(24), role: 'contributor', subject: 'GEOGRAPHY', lead: { active: true, subject: 'GEOGRAPHY', canReview: true } };
    expect((await readCode(lead, N)).can).toEqual({ edit: false, decide: true });
    expect((await readCode(dev, 'not-an-id')).status).toBe(404);
  });

  it('the owner marks an accepted widget added, audited', async () => {
    expect((await markAdded(dev, N)).status).toBe(403);
    db.code = { name: 'scale-map', status: 'accepted', subjectId: 'GEOGRAPHY', lessonId: 'G1', byName: 'لينا' };
    expect(await markAdded({ id: 'admin', role: 'admin', name: 'المشرف' }, N)).toEqual({ ok: true });
    expect(db.audits[0]).toMatchObject({ action: 'widget.added', meta: { name: 'scale-map' } });
  });

  it('publish names the blocks it holds back; minVersionCode comes from the manifest', async () => {
    const held = heldWidgets([
      { type: 'TEXT', contentId: 't' },
      { type: 'WIDGET', contentId: 'w1', metadata: { widget: 'lens' } },
      { type: 'WIDGET', contentId: 'w2', metadata: { widget: 'scale-map' } },
    ], 8);
    expect(held.map((h) => h.block.contentId)).toEqual(['w2']);
    expect(await minVersionCode({ fresh: true })).toBe(8);
  });
});
