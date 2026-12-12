// Many people doing the same thing at the same instant, and input nobody
// planned for. Each race is repeated, since one lucky run proves nothing.
import {
  ALL_PERMS, adminSession, check, client, col, lessonDoc, makeContributor, makeLesson,
  observe, person, uid, unitOf, stampOf,
} from '../lib.mjs';

const S = 'races';
const G = 'GEOGRAPHY';
const ROUNDS = 8;
const all = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

// Runs `round` ROUNDS times; each returns how many of the racers "won".
async function race(id, severity, title, round, allowed = 1) {
  const wins = [];
  for (let i = 0; i < ROUNDS; i++) wins.push(await round());
  check(S, id, severity, title, wins.every((w) => w <= allowed), { winnersPerRound: wins, allowed });
}
const okCount = (rs) => rs.filter((r) => r.status < 300 && r.body?.ok !== false).length;

async function races() {
  const crew = await all(6, () => person());
  const lead = await person({ lead: ALL_PERMS });
  const colead = await person({ lead: ALL_PERMS });
  const seed = (await col('lessons').findOne({ subjectId: G })).createdBy;

  await race('claim', 'high', 'only one person can claim a lesson', async () => {
    const l = await makeLesson(crew[0], { extra: { ownerId: null, createdBy: seed } });
    return okCount(await all(6, (i) => crew[i].post(`/api/content/lessons/${l.lessonId}/claim`, {})));
  });
  await race('save-block', 'high', 'two saves from the same base version: one wins, one is told', async () => {
    const l = await makeLesson(crew[0]);
    const rs = await all(5, (i) => crew[0].post('/api/content/blocks', { blocks: [{ contentId: l.blockId, subjectId: G, sectionContentId: l.sectionId, type: 'TEXT', content: `نسخة ${i}`, order: 1, baseVersion: 1 }] }));
    return rs.filter((r) => r.body?.data?.length).length;
  });
  await race('save-lesson', 'high', 'same for lesson details', async () => {
    const l = await makeLesson(crew[0]);
    return okCount(await all(5, (i) => crew[0].put(`/api/content/lessons/${l.lessonId}`, { title: `عنوان ${i}`, baseVersion: 1 })));
  });
  await race('verdict', 'high', 'two reviewers cannot both decide one lesson', async () => {
    const l = await makeLesson(crew[0], { status: 'review' });
    return okCount(await Promise.all([
      lead.patch('/api/lead/review', { contentId: l.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(l.lessonId) }),
      colead.patch('/api/lead/review', { contentId: l.lessonId, type: 'lesson', status: 'draft', note: 'أعده' }),
    ]));
  });
  await race('intervene', 'medium', 'only one intervention at a time', async () => {
    const l = await makeLesson(crew[0]);
    return okCount(await Promise.all([lead, colead].map((x) => x.post('/api/lead/lessons', { action: 'intervene', contentId: l.lessonId, category: 'factual', reason: 'خطأ يجب إصلاحه الآن' }))));
  });
  await race('appeal', 'low', 'one open appeal per thing', async () => {
    const m = await person();
    const l = await makeLesson(m, { extra: { reviewState: { returned: true, round: 1, returnedByName: 'x' } } });
    return okCount(await all(4, () => m.post('/api/appeals', { kind: 'return', lessonId: l.lessonId, text: 'اعتراض مفصل على قرار الإعادة' })));
  });

  const l = await makeLesson(crew[0]);
  await all(30, (i) => crew[i % 6].post(`/api/content/lessons/${l.lessonId}/notes`, { text: `تعليق ${i}` }));
  const doc = await lessonDoc(l.lessonId);
  check(S, 'comment-storm', 'medium', '30 comments at once are all kept', doc.notes.length === 30 && doc.notesCount === 30, { kept: doc.notes.length, count: doc.notesCount });
  await all(10, (i) => crew[0].patch(`/api/content/lessons/${l.lessonId}/notes/${doc.notes[i]._id}`, { action: 'fix' }));
  const resolved = (await lessonDoc(l.lessonId)).notes.filter((n) => n.state === 'fixed').length;
  check(S, 'resolve-storm', 'medium', 'ticking off comments quickly loses none', resolved === 10, { ticked: 10, stored: resolved });

  // Approve while the author submits a change to the lesson details.
  let lost = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const x = await makeLesson(crew[0], { status: 'review' });
    const [a, b] = await Promise.all([
      lead.patch('/api/lead/review', { contentId: x.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(x.lessonId) }),
      crew[0].put(`/api/content/lessons/${x.lessonId}`, { title: 'تعديل متزامن' }),
    ]);
    const d = await lessonDoc(x.lessonId);
    if (a.status === 200 && b.status === 200 && d.status === 'approved' && d.title === 'تعديل متزامن' && d.version < 3) lost++;
  }
  observe(S, 'approve-vs-edit', 'rounds where approval and edit landed on top of each other', lost);

  // Owner-side: lead seats and applications.
  const admin = await adminSession();
  await col('contributors').updateMany({ subject: 'PHYSICS' }, { $set: { 'lead.active': false } });
  await race('lead-seats', 'low', 'no more than two leads per subject', async () => {
    await col('contributors').updateMany({ subject: 'PHYSICS' }, { $set: { 'lead.active': false } });
    const cands = await all(5, () => makeContributor({ subject: 'PHYSICS' }));
    await all(5, (i) => admin.post('/api/admin/leads', { contributorId: String(cands[i]._id) }));
    return col('contributors').countDocuments({ subject: 'PHYSICS', 'lead.active': true });
  }, 2);
  const roles = await col('contributorroles').find({ category: 'learning', isActive: true }).toArray();
  await race('double-apply', 'low', 'a double-clicked application creates one record', async () => {
    const email = `dbl_${uid()}@example.com`.toLowerCase();
    await all(4, () => client().post('/api/contributors/request', {
      name: 'مكرر', email, gender: 'male', age: '18-22', town: 'x', background: 'y', hasPcOrTablet: true, internet: 'yes',
      weeklyHours: '5+', usesAiTools: false, roleId: String(roles[0]._id), subjectsOfInterest: [G], subjectRelation: 'uni',
    }));
    return col('contributors').countDocuments({ email });
  });
}

async function badInput() {
  const m = await person();
  const l = await makeLesson(m);
  const url = `/api/content/lessons/${l.lessonId}`;
  const blocks = (extra) => ({ blocks: [{ contentId: uid(), subjectId: G, sectionContentId: l.sectionId, type: 'TEXT', content: 'x', order: 2, ...extra }] });
  const unit = await unitOf(G);

  const probes = [
    ['malformed JSON on save', () => m.post('/api/content/blocks', '{"blocks": [')],
    ['malformed JSON on profile', () => m.patch('/api/contributors/me', '{oops')],
    ['unknown block type', () => m.post('/api/content/blocks', blocks({ type: 'MARQUEE' }))],
    ['block without order', () => m.post('/api/content/blocks', blocks({ order: undefined }))],
    ['block content as object', () => m.post('/api/content/blocks', blocks({ content: { a: 1 } }))],
    ['blocks as strings', () => m.post('/api/content/blocks', { blocks: ['a', 'b'] })],
    ['note text as number', () => m.post(`${url}/notes`, { text: 42 })],
    ['note edit with number', () => m.patch(`${url}/notes/000000000000000000000000`, { text: 7 })],
    ['empty title', () => m.put(url, { title: '' })],
    ['title as array', () => m.put(url, { title: ['a'] })],
    ['order as text', () => m.post('/api/content/lessons', { contentId: uid(), subjectId: G, unitContentId: unit, title: 't', order: 'first' })],
    ['17MB block', () => m.post('/api/content/blocks', blocks({ content: 'a'.repeat(17 * 1024 * 1024) }))],
  ];
  for (const [name, probe] of probes) {
    const r = await probe();
    check(S, `input:${name}`, 'low', `${name} gets a clear 4xx`, r.status < 500, { status: r.status, error: r.body?.error || r.text.slice(0, 80) });
  }

  for (const [name, probe, read] of [
    ['100k character title', () => m.put(url, { title: 'ع'.repeat(100_000) }), async () => (await lessonDoc(l.lessonId)).title.length > 1000],
    ['5MB text block', () => m.post('/api/content/blocks', blocks({ content: 'ع'.repeat(2_500_000) })), async () => !!(await col('blocks').findOne({ sectionContentId: l.sectionId, $expr: { $gt: [{ $strLenCP: '$content' }, 1_000_000] } }))],
  ]) {
    const r = await probe();
    check(S, `limit:${name}`, 'medium', `${name} is refused`, !(await read()), { status: r.status });
  }

  // Mixed-direction and invisible characters must survive a round trip.
  const odd = 'الماء H₂O ‏‎​ 🌍 "اقتباس" <script>alert(1)</script> $\\frac{a}{b}$ ‮عكس';
  const saved = await m.post('/api/content/blocks', { blocks: [{ contentId: l.blockId, subjectId: G, sectionContentId: l.sectionId, type: 'TEXT', content: odd, order: 1 }] });
  const back = (await m.get(url)).body.data.sections[0].blocks.find((b) => b.contentId === l.blockId);
  check(S, 'roundtrip', 'high', 'odd text comes back exactly as typed', saved.status === 200 && back.content === odd, back.content);

  // Unlimited comments live inside the lesson document (16MB hard ceiling).
  observe(S, 'notes-embedded', 'comments are stored inside the lesson document, no per-lesson cap', null);
}

export default async function run() {
  await races();
  await badInput();
}
