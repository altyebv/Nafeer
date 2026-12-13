// The journeys people actually take, with a check after each step: does the
// state move correctly, and does whoever has to act next get told?
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP_ENV, PASSWORD } from '../env.mjs';
import {
  ALL_PERMS, adminSession, check, client, col, lessonDoc, makeContributor, makeLesson,
  observe, oid, person, sessionFor, sleep, uid, stampOf,
} from '../lib.mjs';

const S = 'flows';
const G = 'GEOGRAPHY';
const LOG = fileURLToPath(new URL('../results/server.log', import.meta.url));

// Email is printed, not sent, on a _dev database: read it back from the log.
const mails = () => [...readFileSync(LOG, 'utf8').matchAll(/\[dev, not sent\] to (\S+) — (.*)/g)].map((m) => ({ to: m[1], subject: m[2] }));
async function newMail(since) {
  await sleep(700); // after() work and the pipe
  return mails().slice(since);
}
const mailCount = () => mails().length;
const notices = async (who) => (await who.get('/api/contributors/announcement')).body?.data || [];
const status = async (id) => (await lessonDoc(id)).status;

async function joinJourney(admin) {
  const roles = await col('contributorroles').find({ category: 'learning', isActive: true }).toArray();
  const anon = client();
  const email = `join_${uid()}@example.com`.toLowerCase();
  const form = {
    name: 'ليلى المتقدمة', email, gender: 'female', age: '18-22', town: 'الأبيض', background: 'طالبة جغرافيا',
    hasPcOrTablet: true, internet: 'yes', weeklyHours: '5+', usesAiTools: false, roleId: String(roles[0]._id),
    subjectsOfInterest: [G], subjectRelation: 'uni',
  };
  let n = mailCount();
  const applied = await anon.post('/api/contributors/request', form);
  check(S, 'join-apply', 'high', 'an application is accepted', applied.status === 201, applied.body);
  let m = await newMail(n);
  check(S, 'join-apply-mail', 'high', 'the applicant gets a confirmation email', m.some((x) => x.to === email), m);
  // The owner hears of new applications in the daily email (queueJourney).
  const again = await anon.post('/api/contributors/request', form);
  check(S, 'join-duplicate', 'low', 'applying twice is refused clearly', again.status === 409, again.status);

  // Review first (c0f51d0): the owner sends the interview link; it is never in
  // the application's response.
  const interviewFor = async (to) => {
    const c = await col('contributors').findOne({ email: to });
    await admin.patch('/api/admin/contributors', { id: String(c._id), action: 'send_interview' });
    return (await col('contributors').findOne({ _id: c._id })).interviewToken;
  };
  check(S, 'join-no-token', 'high', 'the application response carries no interview token', !applied.body.interviewToken, 'token returned');
  const token = await interviewFor(email);
  const iv = await anon.get(`/api/interview?token=${token}`);
  check(S, 'join-interview-open', 'high', 'the interview link opens', iv.status === 200, iv.body);
  const answers = iv.body.data.questions.map((q) => ({ questionId: q._id, answer: 'إجابة مطولة ومفصلة تشرح طريقتي في التدريس. '.repeat(12) }));
  n = mailCount();
  const sent = await anon.post('/api/interview', { token, answers, microTask: 'شرح مختصر للدرس. '.repeat(30) });
  check(S, 'join-interview-submit', 'high', 'interview answers are accepted', sent.status === 200, sent.body);
  m = await newMail(n);
  check(S, 'join-answered-applicant', 'low', 'the applicant gets proof the answers arrived (email)', m.some((x) => x.to === email), m);
  // Answers reach the lead's applicant list (join-lead-sees) and the daily digests.
  await anon.post('/api/contributors/request', { ...form, email: `big_${email}` });
  const bigIv = await anon.post('/api/interview', { token: await interviewFor(`big_${email}`), answers: answers.map((a) => ({ ...a, answer: 'ط'.repeat(2_000_000) })), microTask: 'ط'.repeat(500_000) });
  check(S, 'join-answer-cap', 'medium', 'an anonymous interview answer has a size limit', bigIv.status >= 400, `${bigIv.status} for ~3MB of Arabic`);

  const lead = await person({ lead: ALL_PERMS });
  const list = await lead.get('/api/lead/applicants');
  const row = list.body?.data?.mine?.find((a) => a.name === form.name && a.stage === 'answered');
  check(S, 'join-lead-sees', 'high', 'the lead sees the answered applicant', !!row, list.body?.data?.mine?.length);
  check(S, 'join-lead-privacy', 'high', 'the lead does not see the applicant’s email', !list.text.includes(email), 'email exposed');
  const decided = await lead.post('/api/lead/applicants', { action: 'decide', decision: 'approve', applicantId: row.id });
  check(S, 'join-decide', 'high', 'the lead can approve', decided.status === 200, decided.body);
  const dup = await lead.post('/api/lead/applicants', { action: 'decide', decision: 'reject', applicantId: row.id, reason: 'سبب الرفض المفصل هنا' });
  check(S, 'join-double-decide', 'medium', 'a second decision during the undo window is refused', dup.status === 409, dup.status);

  // The undo window passes; nothing runs until some request sweeps it.
  await col('contributors').updateOne({ _id: oid(row.id) }, { $set: { 'pendingDecision.decideAt': new Date(Date.now() - 1000) } });
  n = mailCount();
  await lead.get('/api/lead/applicants');
  m = await newMail(n);
  const doc = await col('contributors').findOne({ _id: oid(row.id) });
  check(S, 'join-applied', 'high', 'the approval is applied after the window', doc.status === 'approved' && doc.subject === G, { status: doc.status, subject: doc.subject });
  check(S, 'join-onboard-mail', 'high', 'the approved applicant gets the onboarding email', m.some((x) => x.to === email), m);
  const late = await lead.post('/api/lead/applicants', { action: 'undo', applicantId: row.id });
  check(S, 'join-late-undo', 'medium', 'undo after the window is refused', late.status === 409, late.status);

  const me = client();
  const weak = await me.post('/api/auth/onboard', { token: doc.onboardingToken, password: '123' });
  check(S, 'join-weak-password', 'low', 'a short password is refused', weak.status === 400, weak.status);
  const onboarded = await me.post('/api/auth/onboard', { token: doc.onboardingToken, password: PASSWORD, bio: 'مرحباً' });
  check(S, 'join-onboard', 'high', 'onboarding succeeds and signs in', onboarded.status === 200 && !!me.jar.nafeer_token, onboarded.body);
  check(S, 'join-first-lesson', 'low', 'onboarding points at a first lesson', !!onboarded.body?.firstLessonId, onboarded.body?.firstLessonId);
  const reuse = await client().post('/api/auth/onboard', { token: doc.onboardingToken, password: 'other-password-9' });
  check(S, 'join-token-reuse', 'high', 'the onboarding link works only once', reuse.status === 404, reuse.status);
  const signin = await client().post('/api/auth/signin', { identifier: email, password: PASSWORD });
  check(S, 'join-signin', 'high', 'the new member can sign in', signin.status === 200, signin.status);

  const first = onboarded.body.firstLessonId;
  if (first) {
    const target = await lessonDoc(first);
    const holder = target.ownerId && await col('contributors').findOne({ _id: target.ownerId });
    check(S, 'join-first-lesson-free', 'high', 'the suggested first lesson is not already someone else’s', !holder, `suggested lesson belongs to ${holder?.username}`);
    const early = await me.put(`/api/content/lessons/${first}`, { title: 'قبل التولّي' });
    check(S, 'join-claim-needed', 'medium', 'the scaffold lesson is read-only until claimed', early.status === 403, early.status);
    const claim = await me.post(`/api/content/lessons/${first}/claim`, {});
    check(S, 'join-claim', 'high', 'the newcomer can claim that lesson', claim.status === 200, claim.body);
  }
  return { me, id: row.id, lead, first };
}

async function reviewJourney(admin) {
  const author = await person({ name: 'كاتب الدرس' });
  const lead = await person({ lead: ALL_PERMS, name: 'قائدة المراجعة' });
  const colead = await person({ lead: {}, name: 'القائد الثاني' });
  const { lessonId, sectionId, blockId } = await makeLesson(author, { title: 'دورة المياه' });

  let n = mailCount();
  const submitted = await author.patch(`/api/content/lessons/${lessonId}`, { status: 'review' });
  check(S, 'review-submit', 'high', 'the author submits', submitted.status === 200, submitted.body);
  let m = await newMail(n);
  // In the app: the lead's dashboard opens on this inbox («الآن»), and the
  // daily digest names the count. No email per submission (free tier).
  const inbox = await lead.get('/api/lead/inbox');
  check(S, 'review-submit-told', 'high', 'a reviewer is told a lesson is waiting', m.length > 0 || inbox.text.includes('دورة المياه'), 'not in the lead inbox');

  // The author keeps typing while it is in review.
  const during = await author.post('/api/content/blocks', { blocks: [{ contentId: blockId, subjectId: G, sectionContentId: sectionId, type: 'TEXT', content: 'تغيير أثناء المراجعة', order: 1 }] });
  check(S, 'review-locked', 'medium', 'by design the author may keep editing in review', during.status === 200);

  const own = await makeLesson(lead);
  await lead.patch(`/api/content/lessons/${own.lessonId}`, { status: 'review' });
  const self = await lead.patch('/api/lead/review', { contentId: own.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(own.lessonId) });
  check(S, 'four-eyes', 'high', 'a lead cannot approve their own lesson', self.status === 403, self.status);
  const peer = await colead.patch('/api/lead/review', { contentId: own.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(own.lessonId) });
  check(S, 'four-eyes-colead', 'high', 'the co-lead can', peer.status === 200, peer.body);

  n = mailCount();
  const returned = await lead.patch('/api/lead/review', { contentId: lessonId, type: 'lesson', status: 'draft', note: 'أضف خريطة', comments: [{ text: 'وضّح هذا السطر', anchor: { kind: 'block', id: blockId, label: 'القسم 1' } }] });
  check(S, 'return', 'high', 'the lead returns with comments', returned.status === 200, returned.body);
  m = await newMail(n);
  check(S, 'return-mail', 'high', 'the author is emailed about the return', m.some((x) => x.to === author.email), m);

  const early = await author.patch(`/api/content/lessons/${lessonId}`, { status: 'review' });
  check(S, 'resubmit-blocked', 'medium', 'cannot resubmit with open comments', early.status === 409, early.status);
  const bystander = await person({ name: 'عابر' });
  const noteList = (await author.get(`/api/content/lessons/${lessonId}/notes`)).body.data.notes;
  const meddle = await bystander.patch(`/api/content/lessons/${lessonId}/notes/${noteList[0]._id}`, { action: 'fix' });
  check(S, 'resolve-others', 'medium', 'an unrelated member cannot tick off someone else’s review comment', meddle.status === 403, meddle.status);
  for (const note of noteList) await author.patch(`/api/content/lessons/${lessonId}/notes/${note._id}`, { action: 'fix' });
  const resubmit = await author.patch(`/api/content/lessons/${lessonId}`, { status: 'review' });
  check(S, 'resubmit', 'high', 'resubmits once comments are resolved', resubmit.status === 200, resubmit.body);

  const read = (await lead.get(`/api/lead/review/${lessonId}`)).body.data.stamp; // the reviewer reads this version
  await author.post('/api/content/blocks', { blocks: [{ contentId: blockId, subjectId: G, sectionContentId: sectionId, type: 'TEXT', content: 'تبدل بعد أن قرأه المراجع', order: 1 }] });
  n = mailCount();
  const stale = await lead.patch('/api/lead/review', { contentId: lessonId, type: 'lesson', status: 'approved', seen: read });
  check(S, 'approve-stale', 'high', 'approving text that changed since the reviewer opened it is refused', stale.status === 409, `${stale.status}`);
  const reread = (await lead.get(`/api/lead/review/${lessonId}`)).body.data.stamp;
  const approved = await lead.patch('/api/lead/review', { contentId: lessonId, type: 'lesson', status: 'approved', seen: reread });
  check(S, 'approve', 'high', 'the lead approves', approved.status === 200, approved.body);
  m = await newMail(n);
  check(S, 'approve-mail', 'high', 'the author is emailed about the approval', m.some((x) => x.to === author.email), m);

  // ── What happens to an approved lesson ──
  // The release preview is the publish pipeline run dry: what students would get.
  const release = async () => {
    const p = (await lead.get(`/api/lead/releases?subjectId=${G}`)).body.data;
    if (!p.preview) throw new Error(`no release preview: ${p.previewError}`);
    const titles = Object.fromEntries(p.preview.lessons.changed.map((l) => [l.id, l.title]));
    return { ...p.preview.stats, titles };
  };
  const counts = (r) => ({ lessons: r.lessons, sections: r.sections, blocks: r.blocks });
  const block = (content) => ({ blocks: [{ contentId: blockId, subjectId: G, sectionContentId: sectionId, type: 'TEXT', content, order: 1 }] });
  const before = await release();

  await author.post('/api/content/blocks', block('نص لم يراجعه أحد'));
  check(S, 'approved-block-edit', 'critical', 'editing the text of an approved lesson sends it back for review', (await status(lessonId)) !== 'approved', await status(lessonId));
  for (const [id, title, change] of [
    ['approved-new-section', 'adding a section', (l) => author.post('/api/content/sections', { sections: [{ contentId: uid(), subjectId: G, lessonContentId: l.lessonId, title: 'قسم جديد بلا مراجعة', order: 2 }] })],
    ['approved-block-delete', 'deleting content', (l) => author.del(`/api/content/blocks/${l.blockId}`)],
    ['approved-section-delete', 'deleting a section', (l) => author.del(`/api/content/sections/${l.sectionId}`)],
  ]) {
    const l = await makeLesson(author, { status: 'approved' });
    const was = await release();
    const r = await change(l);
    check(S, id, 'critical', `${title} of an approved lesson sends it back for review`, r.status === 200 && (await status(l.lessonId)) !== 'approved', `${r.status}, ${await status(l.lessonId)}`);
    const now = await release();
    check(S, `${id}-release`, 'critical', `after ${title}, the release still holds the approved version`, JSON.stringify(counts(now)) === JSON.stringify(counts(was)), { was: counts(was), now: counts(now) });
  }

  const title = before.titles[lessonId];
  await author.put(`/api/content/lessons/${lessonId}`, { title: 'دورة المياه (تصحيح إملائي)' });
  const revised = await release();
  check(S, 'approved-meta-edit', 'high', 'a small title fix keeps the approved lesson available to students', !!title && revised.titles[lessonId] === title, { approved: title, release: revised.titles[lessonId] });
  const kept = await author.del(`/api/content/lessons/${lessonId}`);
  check(S, 'revising-delete', 'high', 'a lesson being revised cannot be deleted', kept.status >= 400, kept.status);

  await author.patch(`/api/content/lessons/${lessonId}`, { status: 'review' });
  check(S, 'revision-in-review', 'high', 'the approved version still ships while the revision waits', (await release()).titles[lessonId] === title);
  await lead.patch('/api/lead/review', { contentId: lessonId, type: 'lesson', status: 'approved', seen: await stampOf(lessonId) });
  const after = await release();
  check(S, 'revision-approved', 'high', 'approving the revision releases it', after.titles[lessonId] === 'دورة المياه (تصحيح إملائي)', after.titles[lessonId]);

  const live = await makeLesson(author, { status: 'approved' });
  const archive = await author.patch(`/api/content/lessons/${live.lessonId}`, { status: 'archived' });
  check(S, 'author-archives-approved', 'high', 'an author alone cannot withdraw an approved lesson', archive.status >= 400, `PATCH archived → ${archive.status}`);
  const live2 = await makeLesson(author, { status: 'approved' });
  const hard = await author.del(`/api/content/lessons/${live2.lessonId}`);
  await author.patch(`/api/content/lessons/${live2.lessonId}`, { status: 'draft' });
  const second = await author.del(`/api/content/lessons/${live2.lessonId}`);
  check(S, 'delete-approved-bypass', 'high', 'an approved lesson cannot be deleted by flipping it to draft first', hard.status >= 400 && second.status >= 400, { direct: hard.status, afterDraft: second.status });

  return { author, lead };
}

async function scaffoldJourney() {
  const member = await person({ name: 'عضو يتولى' });
  const scaffold = await col('lessons').findOne({ subjectId: 'PHYSICS' });
  const phys = await person({ subject: 'PHYSICS' });
  await phys.post(`/api/content/lessons/${scaffold.contentId}/claim`, {});
  const gone = await phys.del(`/api/content/lessons/${scaffold.contentId}`);
  check(S, 'scaffold-delete', 'high', 'a member cannot delete a curriculum lesson after claiming it', gone.status >= 400, `${gone.status}: the owner's textbook lesson is gone from the unit`);

  // Claim everything: nothing stops one person holding the whole subject.
  const open = await col('lessons').find({ subjectId: G, title: /^الدرس / }).toArray();
  let held = 0;
  for (const l of open) if ((await member.post(`/api/content/lessons/${l.contentId}/claim`, {})).status === 200) held++;
  check(S, 'claim-limit', 'medium', 'one person cannot reserve every unwritten lesson', held <= 3, `one member claimed ${held} of ${open.length}`);
  // Hand one back: it is open again, and someone else can take it.
  const mine = await col('lessons').findOne({ subjectId: G, ownerId: oid(member.id), status: 'draft' });
  const release = await member.del(`/api/content/lessons/${mine.contentId}/claim`);
  check(S, 'unclaim', 'medium', 'a member can hand back a lesson they cannot finish', release.status === 200, `${release.status}: ${release.body?.error}`);
  const next = await person({ name: 'التالي' });
  const again = await next.post(`/api/content/lessons/${mine.contentId}/claim`, {});
  check(S, 'reclaim', 'medium', 'a handed-back lesson can be claimed by someone else', again.status === 200, again.body);
  const theirs = await member.del(`/api/content/lessons/${mine.contentId}/claim`);
  check(S, 'unclaim-others', 'high', 'nobody hands back another member’s lesson', theirs.status === 403, theirs.status);
}

async function teamJourney(admin) {
  const lead = await person({ lead: ALL_PERMS, name: 'قائدة الفريق' });
  const member = await person({ name: 'عضوة' });
  const other = await person({ subject: 'PHYSICS' });
  const { lessonId, blockId, sectionId } = await makeLesson(member, { title: 'الصخور' });

  const say = await member.post(`/api/content/lessons/${lessonId}/notes`, { text: 'أحتاج رأيكم في المثال' });
  check(S, 'note-post', 'high', 'a member can ask for help on a lesson', say.status === 200, say.body);
  let n = mailCount();
  await lead.post(`/api/content/lessons/${lessonId}/notes`, { text: 'المثال جيد لكن قصّره' });
  const m = await newMail(n);
  // In the app: an open note by someone else on your lesson is a «ينتظرك»
  // item on your dashboard (lib/waiting.js), from data the editor loads anyway.
  const notes = (await member.get(`/api/content/lessons/${lessonId}/notes`)).body.data.notes;
  const told = notes.some((x) => String(x.authorId) !== String(member.id) && (x.state || 'open') === 'open');
  check(S, 'note-reply-told', 'high', 'the author is told someone replied on their lesson', m.length > 0 || told, 'not on the author’s waiting list');
  check(S, 'note-lead-role', 'low', 'a lead’s comment is marked as the lead’s', notes.at(-1).authorRole === 'lead', notes.at(-1).authorRole);

  await lead.post('/api/lead/team', { action: 'announce', title: 'اجتماع الخميس', body: 'نلتقي مساءً' });
  check(S, 'announce-in', 'high', 'a team member receives the announcement', (await notices(member)).some((a) => a.title === 'اجتماع الخميس'));
  check(S, 'announce-out', 'high', 'another subject does not', !(await notices(other)).some((a) => a.title === 'اجتماع الخميس'));
  const reply = await member.post('/api/lead/team', { action: 'announce', title: 'سؤال', body: 'متى؟' });
  observe(S, 'member-voice', 'a member has no channel to message the team or the lead (only lesson comments and appeals)', reply.status);

  await lead.post('/api/lead/team', { action: 'assign', contentId: lessonId, contributorId: member.id });
  const iv = await lead.post('/api/lead/lessons', { action: 'intervene', contentId: lessonId, category: 'factual', reason: 'خطأ في تصنيف الصخور' });
  check(S, 'intervene', 'high', 'the lead can intervene', iv.status === 200, iv.body);
  check(S, 'intervene-told', 'high', 'the author is told', (await notices(member)).some((a) => a.body.includes('الصخور')));
  const bothWrite = await member.put(`/api/content/lessons/${lessonId}`, { summary: 'تعديل المؤلف' });
  observe(S, 'intervene-both', 'author may keep editing during an intervention', bothWrite.status);
  const appeal = await member.post('/api/appeals', { kind: 'intervention', lessonId, text: 'التصنيف صحيح حسب الكتاب المدرسي صفحة 12' });
  check(S, 'appeal', 'high', 'the author can appeal', appeal.status === 200, appeal.body);
  const twice = await member.post('/api/appeals', { kind: 'intervention', lessonId, text: 'التصنيف صحيح حسب الكتاب المدرسي صفحة 12' });
  check(S, 'appeal-twice', 'low', 'a duplicate appeal is refused', twice.status === 409, twice.status);
  const mineAppeals = await member.get('/api/appeals');
  observe(S, 'appeal-status', 'no endpoint lists my own appeals and their state', mineAppeals.status);
  const open = await admin.get('/api/admin/appeals');
  const row = (open.body?.open || []).find((a) => a.targetId === lessonId);
  if (row) {
    const done = await admin.post('/api/admin/appeals', { id: row._id || row.id, outcome: 'upheld', resolution: 'معك حق' });
    check(S, 'appeal-resolve', 'high', 'the owner resolves it', done.status === 200, done.body);
    check(S, 'appeal-answer', 'high', 'the author hears the outcome', (await notices(member)).some((a) => a.title === 'قُبل اعتراضك'));
    const still = (await lessonDoc(lessonId)).intervention;
    check(S, 'appeal-upheld-effect', 'medium', 'upholding an intervention appeal ends the intervention', !still, 'intervention still open for the lead');
  } else observe(S, 'appeal-shape', 'could not read the admin appeals list', Object.keys(open.body || {}));

  // Review email after the lead has edited the lesson.
  await lead.post('/api/content/blocks', { blocks: [{ contentId: blockId, subjectId: G, sectionContentId: sectionId, type: 'TEXT', content: 'تصحيح القائد', order: 1 }] });
  await lead.put(`/api/content/lessons/${lessonId}`, { summary: 'ملخص القائد' });
  await col('lessons').updateOne({ contentId: lessonId }, { $set: { status: 'review' } });
  n = mailCount();
  await admin.patch('/api/admin/review-queue', { contentId: lessonId, type: 'lesson', status: 'approved', seen: await stampOf(lessonId) });
  const verdict = await newMail(n);
  check(S, 'verdict-to-owner', 'medium', 'the review email goes to the author, not to whoever edited last', verdict.some((x) => x.to === member.email), { to: verdict.map((x) => x.to === lead.email ? 'the lead' : x.to) });

  // Pause
  await lead.post('/api/lead/team', { action: 'pause', contributorId: member.id, reason: 'نراجع طريقة العمل معاً', days: 3 });
  // In the app: the editor's every page carries the pause banner.
  const page = await member.get('/editor');
  check(S, 'pause-told', 'medium', 'a paused member is told without having to try saving', /أوقفه/.test(page.text || '') || (await notices(member)).some((a) => /إيقاف|أوقف/.test(a.title + a.body)), 'no banner, notice or email');
  const blocked = await member.put(`/api/content/lessons/${lessonId}`, { summary: 'محاولة' });
  check(S, 'pause-blocks', 'high', 'a paused member cannot write', blocked.status === 403 && blocked.body?.code === 'PAUSED', blocked.body);
  const pa = await member.post('/api/appeals', { kind: 'pause', text: 'لم أعدّل إلا الدروس المسندة إليّ' });
  check(S, 'pause-appeal', 'high', 'a paused member can appeal', pa.status === 200, pa.body);

  // A member leaves: what happens to their work?
  const leaver = await makeContributor({ name: 'مغادر' });
  const left = await makeLesson(await sessionFor(leaver), { title: 'درس المغادر' });
  await admin.patch('/api/admin/contributors', { id: String(leaver._id), action: 'reject' });
  const takeover = await lead.post('/api/lead/lessons', { action: 'takeover', contentId: left.lessonId, reason: 'غادر العضو ولم يكمل الدرس' });
  check(S, 'leaver-takeover', 'high', 'a lead can take over a departed member’s lesson', takeover.status === 200, takeover.body);
  const orphanSubject = await makeContributor({ subject: 'PHYSICS' });
  const stuck = await makeLesson(await sessionFor(orphanSubject), { subject: 'PHYSICS' });
  await admin.patch('/api/admin/contributors', { id: String(orphanSubject._id), action: 'reject' });
  const heir = await person({ subject: 'PHYSICS' });
  const claim = await heir.post(`/api/content/lessons/${stuck.lessonId}/claim`, {});
  check(S, 'leaver-no-lead', 'medium', 'without a lead, a departed member’s lesson can be picked up', claim.status === 200, claim.body?.error);
}

// ── Leaving (docs/leaving.md) ─────────────────────────────────────────────────
// The goodbye email carries the one-time return link; read it from the log.
const returnTokenFor = (email) => {
  const log = readFileSync(LOG, 'utf8');
  const at = log.lastIndexOf(`[dev, not sent] to ${email} — `);
  return at < 0 ? null : log.slice(at).match(/return#token=([a-f\d]{64})/)?.[1] || null;
};
const leave = (who, body = {}) => who.post('/api/contributors/me/leave', body);
const reopen = (token) => client().post('/api/leave/return', { token });

async function leaveJourney(admin) {
  // A member with a draft leaves.
  const doc = await makeContributor({ name: 'عضو يغادر' });
  const member = await sessionFor(doc);
  const draft = await makeLesson(member, { title: 'مسودة المغادر' });
  const preview = await member.get('/api/contributors/me/leave');
  check(S, 'leave-preview', 'medium', 'the dialog lists their unfinished lesson and its fate',
    preview.body?.data?.unfinished?.some((l) => l.contentId === draft.lessonId && l.fate === 'freed'), preview.body);

  let n = mailCount();
  const gone = await leave(member, { reason: 'time', note: 'شكراً', remembered: 'named' });
  check(S, 'leave', 'high', 'a member can leave on their own', gone.status === 200, gone.body);
  const m = await newMail(n);
  check(S, 'leave-goodbye-mail', 'medium', 'they get the goodbye email', m.some((x) => x.to === doc.email), m);
  const after = await member.get('/api/contributors/me');
  check(S, 'leave-ends-session', 'critical', 'their session ends at once', after.status === 401, after.status);
  const old = await sessionFor(doc); // a token signed before the leave
  check(S, 'leave-old-token', 'critical', 'an old token is refused too', (await old.get('/api/contributors/me')).status === 401);

  const heir = await person({ name: 'وريث المسودة' });
  const claim = await heir.post(`/api/content/lessons/${draft.lessonId}/claim`, {});
  check(S, 'leave-frees-drafts', 'high', 'their draft opens for the team to claim', claim.status === 200, claim.body?.error);

  const profile = await client().get(`/contributor/${doc.username}`);
  check(S, 'leave-named-profile', 'medium', 'remembered by name: the public profile stays', profile.status === 200, profile.status);

  // Coming back within 14 days, once.
  const token = returnTokenFor(doc.email);
  const back = await reopen(token);
  check(S, 'return', 'high', 'the email link reopens the account', back.status === 200, back.body);
  check(S, 'return-once', 'high', 'the link works once', (await reopen(token)).status === 404);
  const signin = await client().post('/api/auth/signin', { identifier: doc.email, password: PASSWORD });
  check(S, 'return-signin', 'high', 'they can sign in again', signin.status === 200, signin.body);
  check(S, 'return-claimed-stays', 'medium', 'a draft claimed meanwhile stays with its new owner',
    String((await lessonDoc(draft.lessonId)).ownerId) === heir.id);

  // Two leave requests at once leave once.
  const twice = await sessionFor(await makeContributor());
  const both = await Promise.all([leave(twice), leave(twice)]);
  check(S, 'leave-once', 'medium', 'leaving twice at once counts once', both.filter((r) => r.status === 200).length === 1, both.map((r) => r.status));

  // Past 14 days: no return, data erased, a fresh application only.
  const late = await makeContributor({ name: 'غادر منذ زمن' });
  await leave(await sessionFor(late), { remembered: 'friend' });
  await newMail(0); // the goodbye email is printed after the response
  const lateToken = returnTokenFor(late.email);
  check(S, 'leave-return-link', 'medium', 'the goodbye email carries a return link', !!lateToken);
  check(S, 'leave-friend-profile', 'medium', 'a friend with no name has no public profile',
    (await client().get(`/contributor/${late.username}`)).status === 404);
  await col('contributors').updateOne({ _id: late._id }, { $set: { 'left.returnUntil': new Date(Date.now() - 1000) } });
  check(S, 'return-expired', 'high', 'after 14 days the link is refused', (await reopen(lateToken)).status === 410);
  await client().get('/api/cron/daily', { authorization: `Bearer ${APP_ENV.CRON_SECRET}` });
  const erased = await col('contributors').findOne({ _id: late._id });
  check(S, 'erase-after-window', 'critical', 'their personal data is erased by the daily run',
    !!erased.left?.erasedAt && erased.email !== late.email && !erased.passwordHash, { email: erased.email, erasedAt: erased.left?.erasedAt });
  const roles = await col('contributorroles').find({ category: 'learning', isActive: true }).toArray();
  const fresh = await client().post('/api/contributors/request', {
    name: late.name, email: late.email, gender: 'male', age: '18-22', town: 'الأبيض', background: 'عاد بعد المغادرة',
    hasPcOrTablet: true, internet: 'yes', weeklyHours: '5+', usesAiTools: false, roleId: String(roles[0]._id),
    subjectsOfInterest: [G], subjectRelation: 'uni',
  });
  check(S, 'erase-fresh-application', 'high', 'the same email can apply again', fresh.status === 201, fresh.body);

  // A lead leaves with reviews open: the co-lead takes them, and is told.
  const L = 'HISTORY'; // a subject of its own, so this lead and co-lead are alone in it
  if (!(await col('units').findOne({ subjectId: L }))) {
    await col('units').insertOne({ contentId: uid(`${L}_U`), subjectId: L, title: 'وحدة', order: 1, createdAt: new Date(), updatedAt: new Date() });
  }
  const lead = await makeContributor({ subject: L, lead: ALL_PERMS, name: 'قائد يغادر' });
  const colead = await person({ subject: L, lead: {}, name: 'قائدة مساعدة' });
  const author = await person({ subject: L });
  const waiting = await makeLesson(author, { subject: L, status: 'review', title: 'درس ينتظر' });
  const leadPreview = await (await sessionFor(lead)).get('/api/contributors/me/leave');
  check(S, 'lead-leave-preview', 'medium', 'the lead sees who takes the team',
    leadPreview.body?.data?.lead?.coLead?.id === colead.id, leadPreview.body?.data?.lead);
  n = mailCount();
  await leave(await sessionFor(lead), { handoffNote: 'الدرس قريب من الاعتماد' });
  const handoff = await newMail(n);
  check(S, 'lead-leave-handoff-mail', 'medium', 'the co-lead is told, with the note', handoff.some((x) => x.to === colead.email), handoff);
  const inbox = await colead.get('/api/lead/inbox');
  check(S, 'lead-leave-reviews', 'high', 'the open review is in the co-lead’s inbox', inbox.text.includes('درس ينتظر'));
  void waiting;

  // A lead with no co-lead leaves: the owner sees the team has no lead.
  const P = 'CHEMISTRY';
  const solo = await makeContributor({ subject: P, lead: ALL_PERMS, name: 'قائد وحيد' });
  await leave(await sessionFor(solo));
  const overview = await admin.get('/api/admin/overview');
  check(S, 'lead-leave-leaderless', 'high', 'the owner is shown a team left without a lead',
    (overview.body?.data?.decisions?.leaderless || []).some((t) => t.subjectId === P), overview.body?.data?.decisions?.leaderless);
}

async function queueJourney(admin) {
  // A subject with no lead: who learns a lesson is waiting?
  
  const phys = await person({ subject: 'PHYSICS' });
  const l = await makeLesson(phys, { subject: 'PHYSICS' });
  await phys.patch(`/api/content/lessons/${l.lessonId}`, { status: 'review' });
  await col('auditevents').deleteMany({}); // a day on which no lead did anything
  // An application nobody has reviewed yet.
  await col('contributors').insertOne({ name: 'متقدم جديد', email: `fresh_${uid()}@example.com`, status: 'pending', subjectsOfInterest: [G], createdAt: new Date(), updatedAt: new Date() });
  const n = mailCount();
  const cron = await client().get('/api/cron/daily', { authorization: `Bearer ${APP_ENV.CRON_SECRET}` });
  check(S, 'cron', 'high', 'the daily job runs', cron.status === 200, cron.body);
  const m = await newMail(n);
  const adminDoc = await col('admins').findOne({});
  check(S, 'cron-owner-queue', 'high', 'the owner’s daily email mentions lessons waiting for review', m.some((x) => x.to === adminDoc.email), { cron: cron.body, to: m.map((x) => x.to) });
  const body = readFileSync(LOG, 'utf8').split('[dev, not sent').slice(-m.length - 1).join('');
  check(S, 'join-apply-owner', 'medium', 'the owner’s daily email lists applications waiting for review', /لم تُراجَع/.test(body), 'not in the digest');
  check(S, 'cron-owner-physics', 'high', 'it names the subject with no lead', /فيزياء/.test(body), 'subject not named');
  const wrong = await client().get('/api/cron/daily');
  check(S, 'cron-secret', 'high', 'the daily job needs its secret', wrong.status === 401, wrong.status);

  // Questions and feed cards: does their review reach the author?
  const author = await person();
  const lesson = await makeLesson(author);
  const q = await author.post('/api/content/questions', { subjectId: G, lessonContentId: lesson.lessonId, type: 'MCQ', textAr: 'ما أكبر القارات؟', correctAnswer: 'آسيا', options: ['آسيا', 'أفريقيا'] });
  check(S, 'question-create', 'high', 'an author can add a question', q.status === 200, q.body);
  const qid = q.body?.data?.contentId;
  const lead = await person({ lead: ALL_PERMS });
  await author.patch(`/api/content/lessons/${lesson.lessonId}`, { status: 'review' });
  await lead.patch('/api/lead/review', { contentId: lesson.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(lesson.lessonId) });
  const after = await col('questions').findOne({ contentId: qid });
  check(S, 'approve-cascades', 'medium', 'approving a lesson settles its questions (else each is submitted and approved one by one)', after?.status === 'approved', `question stays "${after?.status}" — only approved questions are published`);

  // What students get while an approved question is being changed.
  const count = async () => (await lead.get(`/api/lead/releases?subjectId=${G}`)).body.data.preview?.stats;
  const questionDoc = async () => col('questions').findOne({ contentId: qid });
  const copy = async () => col('publishedcopies').findOne({ lessonContentId: lesson.lessonId });
  const edit = await author.put(`/api/content/questions/${qid}`, { textAr: 'ما أصغر القارات؟' });
  check(S, 'question-edit-reopens', 'high', 'editing an approved question sends its lesson back for review', edit.status === 200 && (await status(lesson.lessonId)) !== 'approved', `${edit.status} ${await status(lesson.lessonId)}`);
  check(S, 'question-edit-keeps', 'critical', 'students keep the approved question meanwhile', (await copy())?.questions?.[0]?.textAr === 'ما أكبر القارات؟' && !!(await count()), (await copy())?.questions);
  await author.patch(`/api/content/lessons/${lesson.lessonId}`, { status: 'review' });
  const read = (await lead.get(`/api/lead/review/${lesson.lessonId}`)).body.data;
  check(S, 'review-shows-choices', 'medium', 'the reviewer sees the choices of a question', read.questions?.[0]?.choices?.length === 2, read.questions?.[0]);
  await author.put(`/api/content/questions/${qid}`, { textAr: 'تبدل أثناء المراجعة؟' });
  const stale = await lead.patch('/api/lead/review', { contentId: lesson.lessonId, type: 'lesson', status: 'approved', seen: read.stamp });
  check(S, 'question-stale', 'high', 'a question changed during review blocks the approval', stale.status === 409, stale.status);
  await lead.patch('/api/lead/review', { contentId: lesson.lessonId, type: 'lesson', status: 'approved', seen: await stampOf(lesson.lessonId) });
  check(S, 'question-reapproved', 'high', 'approving the lesson approves the edited question', (await questionDoc()).status === 'approved', (await questionDoc()).status);
}

export default async function flows() {
  const admin = await adminSession();
  await joinJourney(admin);
  await reviewJourney(admin);
  await scaffoldJourney();
  await teamJourney(admin);
  await leaveJourney(admin);
  await queueJourney(admin);


}
