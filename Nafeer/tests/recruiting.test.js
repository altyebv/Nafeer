import { describe, it, expect } from 'vitest';
import { resolveQuestions, interviewSnapshot, questionsFor } from '@/lib/interview';
import { shapeForLead } from '@/lib/applicants';
import { buildDigest, buildOwnerWaiting, ownerDigest, uncoveredReviews } from '@/lib/digest';
import { navFor, activeNavId } from '@/components/editor/layout/nav';

// ─── Recruiting rules (docs/team-leads.md L3) — the pure parts ────────────────

const role = {
  name: 'كاتب محتوى',
  interviewQuestions: [{ _id: 'g2', text: 'عام ٢', order: 2 }, { _id: 'g1', text: 'عام ١', order: 1 }],
  microTask: { prompt: 'مهمة عامة', minChars: 100 },
  subjectQuestionMap: [
    { subjectId: 'PHYSICS', questions: [{ _id: 'p1', text: 'فيزياء ١', order: 0, minChars: 60 }], microTask: { prompt: 'مهمة فيزياء' } },
    { subjectId: 'MATH', questions: [], microTask: { prompt: '' } },
  ],
};

describe('which interview questions', () => {
  it('the first subject\'s entry wins, in order', () => {
    const r = resolveQuestions(role, ['PHYSICS', 'MATH']);
    expect(r.questions.map((q) => q._id)).toEqual(['p1']);
    expect(r.microTask.prompt).toBe('مهمة فيزياء');
    expect(r.isSubjectSpecific).toBe(true);
  });

  it('an empty subject entry, or a later subject, falls back to the generic set', () => {
    expect(resolveQuestions(role, ['MATH']).questions.map((q) => q._id)).toEqual(['g1', 'g2']);
    expect(resolveQuestions(role, ['GEOGRAPHY', 'PHYSICS']).isSubjectSpecific).toBe(false);
  });

  it('never reorders the role\'s own array', () => {
    resolveQuestions(role, []);
    expect(role.interviewQuestions[0]._id).toBe('g2');
  });
});

describe('the invite snapshot', () => {
  it('keeps the questions as they were, whatever the role becomes', () => {
    const applicant = { subjectsOfInterest: ['PHYSICS'], interviewSnapshot: interviewSnapshot(role, ['PHYSICS']) };
    const edited = { ...role, subjectQuestionMap: [{ subjectId: 'PHYSICS', questions: [{ _id: 'new', text: 'جديد' }] }] };
    const q = questionsFor(applicant, edited);
    expect(q.questions.map((x) => x._id)).toEqual(['p1']);
    expect(q.questions[0].minChars).toBe(60);
    expect(q.roleName).toBe('كاتب محتوى');
  });

  it('an invite from before snapshots still resolves from the role', () => {
    expect(questionsFor({ subjectsOfInterest: ['PHYSICS'] }, role).questions[0]._id).toBe('p1');
    expect(questionsFor({ subjectsOfInterest: [] }, null).questions).toEqual([]);
  });
});

describe('what a lead sees of an applicant', () => {
  const doc = {
    _id: 'x', name: 'منى', email: 'muna@example.com', age: '18-22', town: 'كسلا',
    subjectsOfInterest: ['PHYSICS', 'MATH'], status: 'pending',
    background: 'طالبة هندسة', usesAiTools: true, aiToolsList: ['chatgpt'],
    dynamicAnswersSubmittedAt: new Date('2026-10-10'),
    dynamicAnswers: [{ question: 'لماذا؟', answer: 'لأن…' }], dynamicMicroTask: 'شرح الحركة',
    interviewToken: 'secret-token', passwordHash: 'h',
    pendingDecision: { action: 'reject', reason: 'r', byName: 'سارة', decideAt: new Date('2026-10-19T12:30:00Z') },
  };
  const shaped = shapeForLead(doc, { subjectId: 'PHYSICS', roleName: 'كاتب', now: new Date('2026-10-19T12:00:00Z') });

  it('never carries email, age, town or any token', () => {
    const json = JSON.stringify(shaped);
    for (const secret of ['muna@example.com', '18-22', 'كسلا', 'secret-token']) expect(json).not.toContain(secret);
    for (const key of ['email', 'age', 'town', 'interviewToken', 'passwordHash']) expect(shaped).not.toHaveProperty(key);
  });

  it('carries what the decision needs', () => {
    expect(shaped).toMatchObject({
      primary: true, stage: 'answered', microTask: 'شرح الحركة', aiTools: ['chatgpt'],
      answers: [{ question: 'لماذا؟', answer: 'لأن…' }],
      pendingDecision: { action: 'reject', byName: 'سارة' },
    });
  });

  it('a decision past its window is no longer shown as pending', () => {
    expect(shapeForLead(doc, { subjectId: 'PHYSICS', now: new Date('2026-10-19T13:00:00Z') }).pendingDecision).toBeNull();
  });

  it('marks applicants who picked the subject second', () => {
    expect(shapeForLead(doc, { subjectId: 'MATH' }).primary).toBe(false);
  });
});

describe('the owner\'s digest', () => {
  it('nothing happened, nothing is sent', () => {
    expect(buildDigest([])).toBeNull();
  });

  it('the owner hears what waits for them, even on a day no lead acted', () => {
    const none = { toReview: 0, fresh: 0, answered: 0, review: [] };
    expect(buildOwnerWaiting(none)).toBeNull();
    expect(ownerDigest([], none)).toBeNull();
    const d = ownerDigest([], { toReview: 3, fresh: 1, answered: 2, review: [{ subjectId: 'PHYSICS', count: 4 }] });
    expect(d.subject).toMatch('ما ينتظرك');
    expect(d.message).toMatch('لم تُراجَع');
    expect(d.message).toMatch('في آخر 24 ساعة');
    expect(d.message).toMatch('أجاب أصحابها');
    expect(d.message).toMatch(/فيزياء/);
  });

  it('counts lessons no lead can review: no lead around, or only their own author', () => {
    const reviewers = { GEOGRAPHY: ['sara'], MATH: ['a', 'b'] };
    const waiting = [
      { subjectId: 'PHYSICS', owner: 'nader', count: 2 },  // no lead available
      { subjectId: 'GEOGRAPHY', owner: 'sara', count: 1 }, // the lead's own, co-lead away
      { subjectId: 'GEOGRAPHY', owner: 'mona', count: 3 }, // سارة can review these
      { subjectId: 'MATH', owner: 'a', count: 1 },         // the co-lead reviews it
    ];
    expect(uncoveredReviews(reviewers, waiting)).toEqual([
      { subjectId: 'PHYSICS', count: 2 },
      { subjectId: 'GEOGRAPHY', count: 1, own: true },
    ]);
    const lines = buildOwnerWaiting({ review: uncoveredReviews(reviewers, waiting) }).join('\n');
    expect(lines).toMatch('درسان بانتظار المراجعة في فيزياء، ولا قائد متاح للمادة.');
    expect(lines).toMatch('درس واحد لقائد جغرافيا بانتظار المراجعة، ولا قائد آخر متاح لمراجعته.');
  });

  it('lists what only the founder settles about the teams', () => {
    const lines = buildOwnerWaiting({ appeals: 2, requests: 1, escalated: 1, silent: [{ name: 'خالد', subjectId: 'GEOGRAPHY', days: 20 }] }).join('\n');
    expect(lines).toMatch('اعتراضان مفتوحان من الأعضاء');
    expect(lines).toMatch('طلب واحد من قادة الفرق بانتظار ردّك');
    expect(lines).toMatch('درس واحد فيها ملاحظة رفعها قائد');
    expect(lines).toMatch('لا نشاط لـخالد (قيادة جغرافيا) منذ 20 يوماً');
  });

  it('folds what leads did under what waits', () => {
    const d = ownerDigest([{ subjectId: 'PHYSICS', actorName: 'سارة', action: 'lesson.approve' }], { toReview: 1, fresh: 0, answered: 0, review: [] });
    expect(d.message.indexOf('ما ينتظرك')).toBeLessThan(d.message.indexOf('ما فعله قادة الفرق'));
  });

  it('groups by subject and spells out decisions about people', () => {
    const d = buildDigest([
      { subjectId: 'PHYSICS', actorName: 'سارة', action: 'lesson.approve' },
      { subjectId: 'PHYSICS', actorName: 'سارة', action: 'lesson.approve' },
      { subjectId: 'PHYSICS', actorName: 'سارة', action: 'applicant.reject', reason: 'إجابات قصيرة جداً', target: { label: 'عمر' } },
    ], new Date('2026-10-19'));
    expect(d.message).toContain('فيزياء — 3 إجراءات');
    expect(d.message).toContain('سارة: اعتمد ×2');
    expect(d.message).toContain('رفض متقدماً «عمر» — إجابات قصيرة جداً');
  });
});

describe('the lead nav', () => {
  const lead = (perms) => ({ lead: { active: true, canReview: false, canManageTeam: false, canDecideApplicants: false, canEditInterview: false, ...perms } });
  const ids = (c) => navFor(c).map((n) => n.id);

  it('shows each lead page only with one of its permissions', () => {
    expect(ids(lead({ canReview: true }))).toContain('lead');
    expect(ids(lead({ canReview: true }))).not.toContain('recruiting');
    expect(ids(lead({ canEditInterview: true }))).toContain('recruiting');
    expect(ids({ lead: null })).not.toContain('team');
  });

  it('highlights the lead sub-pages', () => {
    expect(activeNavId('/editor/lead')).toBe('lead');
    expect(activeNavId('/editor/lead/team')).toBe('team');
    expect(activeNavId('/editor/lead/recruiting')).toBe('recruiting');
  });
});
