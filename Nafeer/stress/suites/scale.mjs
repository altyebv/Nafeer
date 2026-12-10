// A few months in: 40 contributors and a whole textbook written. Are the
// payloads still deliverable, and can a lead still see who is stuck?
import {
  ALL_PERMS, DAY, adminSession, check, col, makeContributor, observe, person, sessionFor, uid,
} from '../lib.mjs';

const S = 'scale';
const SUBJECT = 'ARABIC';
const UNITS = 10;
const LESSONS_PER_UNIT = 10;
const SECTIONS = 5;
const BLOCKS = 8;
const TEXT = 'يتناول هذا المقطع الفكرة الأساسية للدرس بلغة مبسطة مع مثال من حياة الطالب اليومية. '.repeat(5);
const VERCEL_LIMIT = 4.5 * 1024 * 1024;
const mb = (s) => Math.round((Buffer.byteLength(s) / 1024 / 1024) * 100) / 100;

export default async function scale() {
  const writers = [];
  for (let i = 0; i < 40; i++) writers.push(await makeContributor({ subject: SUBJECT }));
  const lead = await person({ subject: SUBJECT, lead: ALL_PERMS });
  const seedActor = (await col('lessons').findOne({ subjectId: 'GEOGRAPHY' })).createdBy;
  const template = await col('subjects').findOne({ subjectId: 'GEOGRAPHY' });
  const { _id, ...subjectDoc } = template;
  await col('subjects').updateOne({ subjectId: SUBJECT }, { $set: { ...subjectDoc, subjectId: SUBJECT, nameAr: 'العربية' } }, { upsert: true });

  const units = [], lessons = [], sections = [], blocks = [];
  const old = new Date(Date.now() - 40 * DAY);
  for (let u = 1; u <= UNITS; u++) {
    const unitId = `${SUBJECT}_U${u}`;
    units.push({ contentId: unitId, subjectId: SUBJECT, title: `الوحدة ${u}`, order: u, createdBy: seedActor, version: 1, status: 'approved', createdAt: old, updatedAt: old });
    for (let l = 1; l <= LESSONS_PER_UNIT; l++) {
      const lessonId = `${unitId}_L${l}`;
      const owner = writers[(u * l) % writers.length]._id;
      const base = { subjectId: SUBJECT, createdBy: owner, version: 3, status: 'approved', createdAt: old, updatedAt: old, changelog: [] };
      lessons.push({ ...base, contentId: lessonId, unitContentId: unitId, title: `درس ${u}-${l}`, order: l, ownerId: owner, notes: [], notesCount: 0, summary: TEXT.slice(0, 200) });
      for (let s = 1; s <= SECTIONS; s++) {
        const sectionId = `${lessonId}_S${s}`;
        sections.push({ ...base, contentId: sectionId, lessonContentId: lessonId, title: `قسم ${s}`, order: s, learningType: 'UNDERSTANDING', kind: 'GENERAL' });
        for (let b = 1; b <= BLOCKS; b++) blocks.push({ ...base, contentId: `${sectionId}_B${b}`, sectionContentId: sectionId, type: 'TEXT', content: TEXT, order: b });
      }
    }
  }
  await col('units').insertMany(units);
  await col('lessons').insertMany(lessons);
  await col('sections').insertMany(sections);
  await col('blocks').insertMany(blocks);

  const writer = await sessionFor(writers[0]);
  const admin = await adminSession();
  const sizes = {};
  for (const [name, who, url] of [
    ['editor first load (subject tree)', writer, `/api/content/subject?subjectId=${SUBJECT}`],
    ['export', writer, `/api/export?subjectId=${SUBJECT}`],
    ['one lesson', writer, `/api/content/lessons/${SUBJECT}_U1_L1`],
    ['lead team', lead, '/api/lead/team'],
    ['lead inbox', lead, '/api/lead/inbox'],
    ['admin overview', admin, '/api/admin/overview'],
    ['admin contributors', admin, '/api/admin/contributors'],
    ['admin curriculum', admin, '/api/admin/curriculum'],
    ['public coverage', writer, '/api/coverage'],
  ]) {
    const r = await who.get(url);
    sizes[name] = { status: r.status, MB: mb(r.text), ms: Math.round(r.ms) };
    check(S, `size:${name}`, 'high', `"${name}" fits Vercel’s 4.5MB response limit`, Buffer.byteLength(r.text) < VERCEL_LIMIT, sizes[name]);
  }
  observe(S, 'content', 'seeded', { lessons: lessons.length, blocks: blocks.length });
  observe(S, 'sizes', 'response sizes with a full subject', sizes);

  // ── Storage cost of ordinary editing ──
  const mine = lessons[0];
  const author = await sessionFor(writers.find((w) => String(w._id) === String(mine.ownerId)));
  const histBefore = await col('lessonhistories').countDocuments();
  const blockId = `${mine.contentId}_S1_B1`;
  for (let i = 0; i < 20; i++) {
    await author.post('/api/content/blocks', { blocks: [{ contentId: blockId, subjectId: SUBJECT, sectionContentId: `${mine.contentId}_S1`, type: 'TEXT', content: `${TEXT}${i}`, order: 1 }] });
  }
  const rows = await col('lessonhistories').find({ lessonContentId: mine.contentId }).toArray();
  const stats = await col('lessonhistories').aggregate([{ $group: { _id: null, bytes: { $avg: { $bsonSize: '$$ROOT' } } } }]).toArray();
  const ttl = (await col('lessonhistories').indexes()).find((i) => i.expireAfterSeconds != null);
  observe(S, 'history', 'history written by 20 saves of one block', { rows: rows.length, added: (await col('lessonhistories').countDocuments()) - histBefore, avgBytes: Math.round(stats[0]?.bytes || 0), expires: ttl ? `${ttl.expireAfterSeconds}s` : 'never' });

  // ── Can the lead find the person who is actually stuck? ──
  const sleeper = await makeContributor({ subject: SUBJECT, name: 'عضو متعثر', extra: { stats: { lastActiveAt: new Date(Date.now() - 30 * DAY) } } });
  const scaffold = Array.from({ length: 120 }, (_, i) => ({
    contentId: `${SUBJECT}_EMPTY_${i}`, subjectId: SUBJECT, unitContentId: `${SUBJECT}_U1`, title: `فارغ ${i}`, order: 100 + i,
    createdBy: seedActor, status: 'draft', version: 1, createdAt: old, updatedAt: old, notes: [], changelog: [],
  }));
  await col('lessons').insertMany(scaffold);
  const stuckId = uid(`${SUBJECT}_STUCK`);
  const twentyDays = new Date(Date.now() - 20 * DAY);
  await col('lessons').insertOne({
    contentId: stuckId, subjectId: SUBJECT, unitContentId: `${SUBJECT}_U1`, title: 'مسودة متعثرة', order: 500,
    createdBy: sleeper._id, ownerId: sleeper._id, status: 'draft', version: 2, createdAt: twentyDays, updatedAt: twentyDays, notes: [], changelog: [],
  });
  const inbox = (await lead.get('/api/lead/inbox')).body.data;
  const real = inbox.stale.filter((d) => d.owner);
  check(S, 'stale-visible', 'high', 'a member’s abandoned draft shows among the lead’s stale lessons', inbox.stale.some((d) => d.contentId === stuckId), { listed: inbox.stale.length, withAnOwner: real.length, why: 'unwritten curriculum lessons fill the list (limit 100, oldest first)' });

  // Block edits do not touch the lesson, so a busy writer can look stale.
  const busy = await makeContributor({ subject: SUBJECT, name: 'عضو نشيط' });
  const busyId = uid(`${SUBJECT}_BUSY`);
  await col('lessons').deleteMany({ contentId: /_EMPTY_/ });
  await col('lessons').insertOne({
    contentId: busyId, subjectId: SUBJECT, unitContentId: `${SUBJECT}_U1`, title: 'درس يكتب الآن', order: 501,
    createdBy: busy._id, ownerId: busy._id, status: 'draft', version: 2, createdAt: twentyDays, updatedAt: twentyDays, notes: [], changelog: [],
  });
  const busySession = await sessionFor(busy);
  const sec = `${busyId}_S1`;
  await busySession.post('/api/content/sections', { sections: [{ contentId: sec, subjectId: SUBJECT, lessonContentId: busyId, title: 'كتبته اليوم', order: 1 }] });
  await busySession.post('/api/content/blocks', { blocks: [{ contentId: `${sec}_B1`, subjectId: SUBJECT, sectionContentId: sec, type: 'TEXT', content: TEXT, order: 1 }] });
  const again = (await lead.get('/api/lead/inbox')).body.data;
  check(S, 'stale-false', 'medium', 'a lesson being written today is not reported as stale', !again.stale.some((d) => d.contentId === busyId), 'written to today, still listed as stale for 20 days');

  const team = (await lead.get('/api/lead/team')).body.data;
  const row = team.members.find((m) => m.id === String(sleeper._id));
  observe(S, 'team-row', 'what the team page knows about an inactive member', { lastActiveAt: row?.lastActiveAt, lessons: row?.lessons });
}
