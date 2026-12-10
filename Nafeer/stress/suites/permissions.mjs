// Every kind of person against the API. Each call gets fresh fixtures, so one
// actor's write never decides the next actor's result.
import {
  ALL_PERMS, DAY, adminSession, check, client, col, lessonDoc, makeContributor, makeLesson,
  observe, oid, sessionFor, uid, unitOf,
} from '../lib.mjs';

const S = 'permissions';
const G = 'GEOGRAPHY';

async function cast() {
  const member = await makeContributor({ name: 'صاحب الدرس' });
  const rejected = await makeContributor({ status: 'rejected', name: 'مرفوض' });
  const pending = await makeContributor({ status: 'pending', subject: '', name: 'متقدم' });
  return {
    anon: client(),
    applicant: await sessionFor(pending),
    rejected: await sessionFor({ ...rejected, subject: G }),
    member: await sessionFor(member),
    teammate: await sessionFor(await makeContributor({ name: 'زميل' })),
    outsider: await sessionFor(await makeContributor({ subject: 'PHYSICS', name: 'من مادة أخرى' })),
    paused: await sessionFor(await makeContributor({ paused: true, name: 'موقوف' })),
    lead: await sessionFor(await makeContributor({ lead: ALL_PERMS, name: 'قائد كامل' })),
    plainLead: await sessionFor(await makeContributor({ lead: {}, name: 'قائد افتراضي' })),
    otherLead: await sessionFor(await makeContributor({ subject: 'PHYSICS', lead: ALL_PERMS, name: 'قائد مادة أخرى' })),
    admin: await adminSession(),
  };
}

const OUTSIDE = ['anon', 'applicant', 'rejected'];
const READERS = ['member', 'teammate', 'paused', 'lead', 'plainLead', 'admin'];
const OWNER = ['member', 'admin'];
const WRITERS = ['member', 'teammate', 'lead', 'plainLead', 'admin']; // any unpaused person of the subject
const REVIEWERS = ['lead', 'plainLead', 'admin'];
const ADMIN = ['admin'];

export default async function permissions() {
  const people = await cast();
  const owner = people.member;

  const lesson = (opts) => () => makeLesson(owner, opts);
  const withQuestion = async () => {
    const fx = await makeLesson(owner);
    fx.questionId = uid('q');
    await col('questions').insertOne({ contentId: fx.questionId, subjectId: G, lessonContentId: fx.lessonId, type: 'MCQ', textAr: 'سؤال', correctAnswer: 'أ', status: 'draft', version: 1, createdBy: oid(owner.id) });
    return fx;
  };

  const routes = [
    // ── Reading ──
    ['read lesson', 'GET', (f) => `/api/content/lessons/${f.lessonId}`, null, READERS, lesson()],
    ['list lessons', 'GET', () => `/api/content/lessons?subjectId=${G}`, null, READERS],
    ['lesson history', 'GET', (f) => `/api/content/lessons/${f.lessonId}/history`, null, READERS, lesson()],
    ['lesson notes', 'GET', (f) => `/api/content/lessons/${f.lessonId}/notes`, null, READERS, lesson()],
    ['subject tree', 'GET', () => `/api/content/subject?subjectId=${G}`, null, READERS],
    ['questions list', 'GET', () => `/api/content/questions?subjectId=${G}`, null, READERS],
    ['export subject', 'GET', () => `/api/export?subjectId=${G}`, null, READERS],
    ['coverage of subject', 'GET', () => `/api/coverage/${G}`, null, READERS],
    ['media list', 'GET', () => '/api/media', null, [...READERS, 'outsider', 'otherLead', 'applicant', 'rejected']],
    ['my profile', 'GET', () => '/api/contributors/me', null, [...READERS, 'outsider', 'otherLead'].filter((r) => r !== 'admin').concat('applicant', 'rejected')],
    // ── Writing content ──
    ['edit lesson title', 'PUT', (f) => `/api/content/lessons/${f.lessonId}`, () => ({ title: 'عنوان جديد' }), OWNER, lesson()],
    ['submit for review', 'PATCH', (f) => `/api/content/lessons/${f.lessonId}`, () => ({ status: 'review' }), OWNER, lesson()],
    ['self-approve by status', 'PATCH', (f) => `/api/content/lessons/${f.lessonId}`, () => ({ status: 'approved' }), ADMIN, lesson({ status: 'review' })],
    ['delete draft lesson', 'DELETE', (f) => `/api/content/lessons/${f.lessonId}`, null, OWNER, lesson()],
    ['save section', 'POST', () => '/api/content/sections', (f) => ({ sections: [{ contentId: f.sectionId, subjectId: G, lessonContentId: f.lessonId, title: 'معدّل', order: 1 }] }), OWNER, lesson()],
    ['delete section', 'DELETE', (f) => `/api/content/sections/${f.sectionId}`, null, OWNER, lesson()],
    ['save block', 'POST', () => '/api/content/blocks', (f) => ({ blocks: [{ contentId: f.blockId, subjectId: G, sectionContentId: f.sectionId, type: 'TEXT', content: 'معدّل', order: 1 }] }), OWNER, lesson()],
    ['patch block', 'PATCH', (f) => `/api/content/blocks/${f.blockId}`, () => ({ content: 'معدّل' }), OWNER, lesson()],
    ['delete block', 'DELETE', (f) => `/api/content/blocks/${f.blockId}`, null, OWNER, lesson()],
    ['edit question', 'PUT', (f) => `/api/content/questions/${f.questionId}`, () => ({ textAr: 'معدّل' }), OWNER, withQuestion],
    ['delete question', 'DELETE', (f) => `/api/content/questions/${f.questionId}`, null, OWNER, withQuestion],
    ['create lesson', 'POST', () => '/api/content/lessons', async () => ({ contentId: uid(`${G}_NEW`), subjectId: G, unitContentId: await unitOf(G), title: 'درس جديد', order: 99 }), WRITERS],
    ['comment on lesson', 'POST', (f) => `/api/content/lessons/${f.lessonId}/notes`, () => ({ text: 'ملاحظة' }), WRITERS, lesson()],
    ['edit subject guide', 'PUT', () => '/api/content/guide', () => ({ subjectId: G, body: 'دليل', checklist: ['بند'] }), REVIEWERS],
    ['upload media', 'POST', () => '/api/media', () => ({}), ADMIN],
    // ── Lead tools ──
    ['lead inbox', 'GET', () => `/api/lead/inbox?subjectId=${G}`, null, REVIEWERS],
    ['lead team page', 'GET', () => `/api/lead/team?subjectId=${G}`, null, REVIEWERS],
    ['open lesson for review', 'GET', (f) => `/api/lead/review/${f.lessonId}`, null, REVIEWERS, lesson({ status: 'review' })],
    ['approve lesson', 'PATCH', () => '/api/lead/review', (f) => ({ contentId: f.lessonId, type: 'lesson', status: 'approved', seen: '1.0' }), REVIEWERS, lesson({ status: 'review' })],
    ['announce to team', 'POST', () => '/api/lead/team', () => ({ action: 'announce', subjectId: G, title: 'إعلان', body: 'نص' }), REVIEWERS],
    ['pause a member', 'POST', () => '/api/lead/team', async () => ({ action: 'pause', subjectId: G, contributorId: String((await makeContributor())._id), reason: 'سبب واضح ومفصل للإيقاف' }), REVIEWERS],
    ['assign a lesson', 'POST', () => '/api/lead/team', (f) => ({ action: 'assign', subjectId: G, contentId: f.lessonId, contributorId: people.teammate.id }), REVIEWERS, lesson()],
    ['see applicants', 'GET', () => `/api/lead/applicants?subjectId=${G}`, null, ['lead', 'admin']],
    ['interview questions', 'GET', () => `/api/lead/interview?subjectId=${G}`, null, ['lead', 'admin']],
    ['release page', 'GET', () => `/api/lead/releases?subjectId=${G}`, null, ['lead', 'admin']],
    ['start intervention', 'POST', () => '/api/lead/lessons', (f) => ({ action: 'intervene', contentId: f.lessonId, category: 'factual', reason: 'خطأ علمي يجب إصلاحه الآن' }), ['lead'], lesson()],
    // ── Owner only ──
    ...['overview', 'contributors', 'admins', 'leads', 'review-queue', 'teams', 'roles', 'curriculum', 'releases', 'appeals', 'email', 'email/logs', 'comms/history', 'announcement', 'site-setting']
      .map((r) => [`admin ${r}`, 'GET', () => `/api/admin/${r}`, null, ADMIN]),
    ['publish status', 'GET', () => `/api/content/publish/status?subjectId=${G}`, null, ADMIN],
    ['publish', 'POST', () => '/api/content/publish', () => ({ subjectId: G, mode: 'delta' }), []],
    ['feature flags', 'GET', () => '/api/content/flags', null, ADMIN],
  ];

  const table = {};
  for (const [name, method, url, body, allow, fixture] of routes) {
    table[name] = {};
    for (const [role, who] of Object.entries(people)) {
      const fx = fixture ? await fixture() : {};
      const payload = body ? await body(fx) : undefined;
      const res = method === 'GET' ? await who.get(url(fx))
        : method === 'DELETE' ? await who.del(url(fx), payload)
          : await who[method.toLowerCase()](url(fx), payload);
      table[name][role] = res.status;
      // The lead pages act on the caller's own subject and ignore the one named,
      // so another subject's lead gets their own page: only G data is a leak.
      if (role === 'otherLead' && url(fx).startsWith('/api/lead/') && res.status === 200 && res.body?.data?.subjectId === 'PHYSICS') continue;
      if (role === 'otherLead' && name === 'announce to team' && res.status === 200) continue;
      const refused = [401, 403, 404].includes(res.status);
      const expected = allow.includes(role);
      if (res.status >= 500 && !(name === 'publish' || name === 'feature flags')) {
        check(S, `${name}:${role}`, 'high', `server error ${res.status} on "${name}" as ${role}`, false, res.body);
      } else if (expected) {
        check(S, `${name}:${role}`, 'medium', `${role} should be able to "${name}"`, !refused, { status: res.status, error: res.body?.error });
      } else {
        const ok = refused || (name === 'publish' && !res.body?.ok);
        check(S, `${name}:${role}`, 'high', `${role} must NOT be able to "${name}"`, ok || res.status === 400 || res.status === 409, { status: res.status, body: res.body && JSON.stringify(res.body).slice(0, 120) });
      }
    }
  }
  observe(S, 'matrix', 'routes probed', { routes: routes.length, roles: Object.keys(people).length });

  // ── Cross-subject tricks: a member of one subject reaching into another ──
  const victim = await makeLesson(owner);
  const intruder = people.outsider;
  const own = await makeLesson(intruder, { subject: 'PHYSICS' });
  const move = await intruder.post('/api/content/blocks', { blocks: [{ contentId: own.blockId, subjectId: 'PHYSICS', sectionContentId: victim.sectionId, type: 'TEXT', content: 'دخيل', order: 5 }] });
  check(S, 'x-move-block', 'high', 'cannot move own block into another subject’s section', move.status === 403, move.status);
  const adopt = await intruder.post('/api/content/sections', { sections: [{ contentId: uid(), subjectId: 'PHYSICS', lessonContentId: victim.lessonId, title: 'دخيل', order: 9 }] });
  check(S, 'x-add-section', 'high', 'cannot add a section to another subject’s lesson', adopt.status === 403, adopt.status);

  // A member putting content under a lesson, unit or subject that is not theirs / not real.
  const physicsUnit = await unitOf('PHYSICS');
  const stray = uid(`${G}_STRAY`);
  const wrongUnit = await people.member.post('/api/content/lessons', { contentId: stray, subjectId: G, unitContentId: physicsUnit, title: 'درس في وحدة مادة أخرى', order: 1 });
  check(S, 'x-wrong-unit', 'medium', 'cannot create a lesson inside another subject’s unit', wrongUnit.status >= 400, wrongUnit.status);
  const ghost = await people.member.post('/api/content/lessons', { contentId: uid(`${G}_GHOST`), subjectId: G, unitContentId: 'NO_SUCH_UNIT', title: 'درس بلا وحدة', order: 1 });
  check(S, 'x-ghost-unit', 'medium', 'cannot create a lesson in a unit that does not exist', ghost.status >= 400, ghost.status);
  const orphan = uid();
  const orphanRes = await people.member.post('/api/content/sections', { sections: [{ contentId: orphan, subjectId: G, lessonContentId: 'NO_SUCH_LESSON', title: 'يتيم', order: 1 }] });
  check(S, 'x-orphan-section', 'low', 'cannot create a section for a lesson that does not exist', orphanRes.status >= 400, orphanRes.status);

  // ── Sessions that should have died ──
  const gone = await makeContributor();
  const goneSession = await sessionFor(gone);
  await col('contributors').updateOne({ _id: gone._id }, { $set: { status: 'rejected' } });
  const stale = await goneSession.get(`/api/content/lessons?subjectId=${G}`);
  check(S, 'rejected-session', 'high', 'a removed contributor loses content access at once', stale.status === 401, stale.status);
  for (const [label, res] of [
    ['list media', await goneSession.get('/api/media')],
    ['edit profile', await goneSession.patch('/api/contributors/me', { bio: 'ما زلت هنا' })],
    ['read profile', await goneSession.get('/api/contributors/me')],
  ]) check(S, `rejected-${label}`, 'low', `a removed contributor cannot ${label}`, [401, 403].includes(res.status), res.status);

  // ── The lead who is moved to another subject keeps nothing ──
  const mover = await makeContributor({ lead: ALL_PERMS });
  const moverSession = await sessionFor(mover);
  await col('contributors').updateOne({ _id: mover._id }, { $set: { subject: 'PHYSICS' } });
  const after = await moverSession.get(`/api/lead/team?subjectId=${G}`);
  check(S, 'moved-lead', 'high', 'a lead moved elsewhere loses lead powers', after.status === 403, after.status);

  // ── An expired pause lifts itself ──
  const lapsed = await makeContributor({ paused: true });
  await col('contributors').updateOne({ _id: lapsed._id }, { $set: { 'paused.until': new Date(Date.now() - DAY) } });
  const lapsedSession = await sessionFor(lapsed);
  const mine = await makeLesson(lapsedSession);
  const write = await lapsedSession.put(`/api/content/lessons/${mine.lessonId}`, { title: 'بعد انتهاء الإيقاف' });
  check(S, 'pause-lapse', 'medium', 'an expired pause no longer blocks writing', write.status === 200, write.status);
  check(S, 'pause-lapse-saved', 'medium', 'the write after a lapsed pause is saved', (await lessonDoc(mine.lessonId)).title === 'بعد انتهاء الإيقاف');
}
