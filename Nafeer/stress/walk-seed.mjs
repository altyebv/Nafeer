// node stress/walk-seed.mjs — run after `node stress/run.mjs --serve` is up.
// Adds a month of human comms on top of the dev seed, through the real API
// where it can, and prints one sign-in cookie per persona for the browser.
import { writeFileSync } from 'node:fs';
import { DAY, col, connect, disconnect, sessionFor, adminSession, makeContributor, stampOf } from './lib.mjs';

await connect();
const by = async (u) => col('contributors').findOne({ username: u });
const s = {};
for (const u of ['dev_lead', 'dev_colead', 'dev_member', 'dev_member2', 'dev_paused', 'dev_physics_lead']) s[u] = await sessionFor(await by(u));
const now = Date.now();
const log = (label, r) => console.log(`${r.status < 300 ? 'ok ' : 'ERR'} ${r.status} ${label}${r.status >= 300 ? ' ' + r.text.slice(0, 160) : ''}`);

// The dev personas have been around for two months.
await col('contributors').updateMany({ username: /^dev_/ }, { $set: { createdAt: new Date(now - 60 * DAY), onboardedAt: new Date(now - 60 * DAY) } });

// A newcomer approved today, onboarded, nothing written yet.
const newcomer = await makeContributor({ name: 'ليلى الجديدة', extra: { createdAt: new Date(now - 2 * 3600e3) } });
await col('contributors').updateOne({ _id: newcomer._id }, { $set: { username: 'walk_newcomer' } });
s.walk_newcomer = await sessionFor({ ...newcomer, username: 'walk_newcomer' });
// A quiet member: approved 3 weeks ago, last seen 12 days ago, one untouched claim.
const quiet = await makeContributor({ name: 'أحمد الصامت', extra: { createdAt: new Date(now - 21 * DAY), stats: { lastActiveAt: new Date(now - 12 * DAY) } } });
await col('contributors').updateOne({ _id: quiet._id }, { $set: { username: 'walk_quiet' } });
s.walk_quiet = await sessionFor({ ...quiet, username: 'walk_quiet' });

const lessons = await col('lessons').find({ subjectId: 'GEOGRAPHY' }).sort({ unitContentId: 1, order: 1 }).limit(10).toArray();
const L = (t) => lessons.find((l) => l.title === t);
const review = L('الخريطة ومقياس الرسم'), approved = L('خطوط الطول ودوائر العرض'), returned = L('التضاريس الكبرى');

// منى's review has waited 5 days instead of 2.
await col('lessons').updateOne({ contentId: review.contentId }, { $set: { 'reviewState.submittedAt': new Date(now - 5 * DAY) } });

// The quiet member claims an empty lesson.
const spare = lessons[6];
log('quiet claims a lesson', await s.walk_quiet.post(`/api/content/lessons/${spare.contentId}/claim`, {}));
await col('lessons').updateOne({ contentId: spare.contentId }, { $set: { updatedAt: new Date(now - 12 * DAY) } });

// Thanks: lead thanks منى on a block of her approved lesson; عمر thanks too.
const sec = await col('sections').findOne({ lessonContentId: approved.contentId });
const blk = sec && await col('blocks').findOne({ sectionContentId: sec.contentId });
if (blk) {
  log('lead thanks منى', await s.dev_lead.post('/api/thanks', { kind: 'block', id: blk.contentId, text: 'شرح خطوط الطول بهذه البساطة سيوفّر على الطلاب كثيراً' }));
  log('عمر thanks منى', await s.dev_member2.post('/api/thanks', { kind: 'block', id: blk.contentId, text: 'تعلمت منه' }));
} else console.log('-- no block on approved lesson, thanks skipped');

// Board: عمر asks for help on his returned lesson (a map the lead asked for).
log('عمر posts a need', await s.dev_member2.post('/api/board', { action: 'need', lessonId: returned.contentId, kind: 'example', text: 'أحتاج خريطة بسيطة للهضاب في السودان، الملاحظة طلبتها' }));

// The co-lead returns سارة's own lesson with a comment, so a lead is on the receiving end.
const climate = L('المناخ وعناصره');
log('خالد returns سارة’s lesson', await s.dev_colead.patch('/api/lead/review', { contentId: climate.contentId, type: 'lesson', status: 'draft', note: 'القسم الثاني يحتاج مثالاً من السودان' }));

// An applicant joins publicly (comes in through /join).
const form = { name: 'سلمى المتقدمة', email: 'walk_applicant@example.com', subject: 'GEOGRAPHY', role: 'author', motivation: 'أدرّس الجغرافيا منذ ست سنوات وأريد أن أساعد طلاب الشهادة', experience: 'معلمة ثانوي' };
log('applicant joins', await (await adminSession()).get('/api/coverage')); // warm
const pub = (await import('./lib.mjs')).client();
log('applicant /api/contributors/request', await pub.post('/api/contributors/request', form));

// Cookies for the browser.
const out = { admin: (await adminSession()).jar };
for (const [k, v] of Object.entries(s)) out[k] = v.jar;
writeFileSync(new URL('./results/walk-cookies.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('cookies → stress/results/walk-cookies.json');
await disconnect();
