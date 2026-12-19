import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { SUBJECT_IDS } from '@/shared/curriculum';
import { isValidUsername } from '@/shared/username';

// ─── Stats subdocument ────────────────────────────────────────────────────────
const StatsSchema = new mongoose.Schema(
  {
    lessonsCreated:   { type: Number, default: 0 },
    questionsAdded:   { type: Number, default: 0 },
    feedItemsCreated: { type: Number, default: 0 },
    blocksAdded:      { type: Number, default: 0 },
    examsCreated:     { type: Number, default: 0 },
    publishedLessons: { type: Number, default: 0 },

    // Peer quality-control notes left on lessons (src/lib/api/lessons.js addLessonNote).
    // 'flag' notes mark something needing attention — the closest thing this
    // platform has to a contributor-submitted review, so they're credited here.
    reviewsSubmitted: { type: Number, default: 0 },
    commentsPosted:   { type: Number, default: 0 },

    editsMade:        { type: Number, default: 0 },

    totalTimeMs:      { type: Number, default: 0 },
    lastActiveAt:     { type: Date,   default: null },
  },
  { _id: false }
);

// ─── Contributor schema ───────────────────────────────────────────────────────

const ContributorSchema = new mongoose.Schema(
  {
    name:   { type: String, required: true, trim: true },
    gender: { type: String, enum: ['male', 'female', ''], default: '' },
    email:  { type: String, required: true, unique: true, lowercase: true, trim: true },

    username: {
      type: String, unique: true, sparse: true, trim: true,
      validate: {
        validator: isValidUsername,
        message: 'اسم المستخدم يجب أن يكون 3-20 حرفاً ويحتوي على أحرف أو أرقام أو _ . -',
      },
    },

    subject: { type: String, enum: [...SUBJECT_IDS, ''], default: '' },
    // What they can do for any team (shared/skills.js, docs/together.md C4).
    // Approved with no subject: a specialist, who works from the board.
    skills: { type: [String], default: [] },

    // The buddy (docs/together.md C6). `welcomes`: they volunteer to guide
    // newcomers from other subjects («أرحّب بالجدد»). `whatsapp`: digits only,
    // shown to their buddy or newcomer alone, never on the profile. `hello`:
    // the line a newcomer reads under their name.
    buddy: {
      welcomes: { type: Boolean, default: false },
      whatsapp: { type: String, default: '', trim: true },
      hello:    { type: String, default: '', trim: true, maxlength: 140 },
      // When they answered «تحب ترحّب بالجدد؟» (yes or not now): asked once.
      askedAt:  { type: Date, default: null },
    },

    // ── Application / demographic fields ─────────────────────────────────────
    background:         { type: String, default: '', trim: true },
    fieldOfStudy:       { type: String, default: '', trim: true },
    subjectsOfInterest: { type: [String], default: [] },
    portfolioUrl:       { type: String, default: '', trim: true },

    // Demographics — collected at join stage
    age:  { type: String, default: '' },  // stored as range string e.g. "18-22"
    town: { type: String, default: '', trim: true },

    // Readiness — device + connectivity access
    hasPcOrTablet:    { type: Boolean, default: null },
    hasStableInternet:{ type: Boolean, default: null },

    // How they relate to the subject (uni | grad | teacher | student | other)
    // and roughly how many hours a week — asked on the join form since Oct 2026.
    subjectRelation: { type: String, default: '' },
    weeklyHours:     { type: String, default: '' },

    // AI familiarity
    usesAiTools: { type: Boolean, default: null },
    aiToolsList: { type: [String], default: [] }, // e.g. ['chatgpt', 'gemini', 'notebooklm']

    // ── Auth ──────────────────────────────────────────────────────────────────
    passwordHash: { type: String, select: false },
    sessionVersion: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    avatarUrl:    { type: String, default: null },
    avatarPath:   { type: String, select: false, default: null },
    bio:          { type: String, default: '', trim: true, maxlength: 280 },

    // ── Role assignment ───────────────────────────────────────────────────────
    roleId: { type: mongoose.Schema.Types.ObjectId, ref: 'ContributorRole', default: null },

    // ── Application status link ───────────────────────────────────────────────
    // /join/status?token=… — the applicant's one lasting link (lib/applicationLinks.js).
    statusToken: { type: String, select: false, index: true },

    // ── Friends of Basheer («أصدقاء بشير») ─────────────────────────────────────
    // A rejected applicant who opted in from their status page and agreed to
    // their name being listed among the initiative's friends. null = not a friend.
    friendSince: { type: Date, default: null },

    // ── Talent pool («مجموعة المواهب») ────────────────────────────────────────
    // Qualified but no room in this cohort. Still status 'rejected' (no account,
    // no access); the owner invites (invitedAt), the applicant consents from
    // their status page (joinedAt) to being kept on file and contacted.
    // Independent of friendSince. note/tags are the admin's, never shown to them.
    talentPool: {
      invitedAt: { type: Date,     default: null },
      joinedAt:  { type: Date,     default: null },
      by:        { type: String,   default: '' },
      note:      { type: String,   default: '', trim: true, maxlength: 2000 },
      tags:      { type: [String], default: [] },
    },

    // ── Interview ─────────────────────────────────────────────────────────────
    interviewToken:     { type: String, select: false, default: null },
    interviewExpiresAt: { type: Date,   default: null },
    // The interview clock (lib/linkClock.js): the window counts from when
    // the email carrying the link was delivered, and a reminder is scheduled
    // at Resend for 48h in. Ids are Resend's; null on the dev database.
    interviewEmailId:     { type: String, default: null, index: true, sparse: true },
    interviewDeliveredAt: { type: Date,   default: null },
    interviewReminderId:  { type: String, default: null },
    // The questions as they were when the invite went out (lib/interview.js),
    // so a lead editing their subject's questions never changes an interview
    // already in someone's hands.
    interviewSnapshot:  { type: mongoose.Schema.Types.Mixed, default: null },

    // ── A lead's decision, waiting out its undo window (L3) ──────────────────
    // Applied by lib/applicants.js applyDueDecisions once `decideAt` passes.
    pendingDecision: {
      type: new mongoose.Schema(
        {
          action:   { type: String, enum: ['approve', 'reject'], required: true },
          reason:   { type: String, default: '' },
          subject:  { type: String, default: '' },   // approve: the subject they join
          byId:     { type: String, default: '' },
          byName:   { type: String, default: '' },
          at:       { type: Date,   default: Date.now },
          decideAt: { type: Date,   required: true },
        },
        { _id: false }
      ),
      default: null,
    },

    // Legacy fixed answers
    interviewAnswers: {
      motivation:        { type: String, default: '' },
      educationCritique: { type: String, default: '' },
      teachingMoment:    { type: String, default: '' },
      weeklyCommitment:  { type: String, default: '' },
      microTask:         { type: String, default: '' },
      submittedAt:       { type: Date,   default: null },
    },

    // Dynamic answers (role-based)
    dynamicAnswers: {
      type: [
        new mongoose.Schema(
          {
            questionId: { type: mongoose.Schema.Types.ObjectId, default: null },
            question:   { type: String, default: '' },
            answer:     { type: String, default: '' },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    dynamicAnswersSubmittedAt: { type: Date,   default: null },
    dynamicMicroTask:          { type: String, default: '' },

    // ── Onboarding ────────────────────────────────────────────────────────────
    onboarded:           { type: Boolean, default: false },
    // When they finished onboarding: «انضم 3 أعضاء» in «المسيرة» (docs/together.md C1).
    onboardedAt:         { type: Date,    default: null },

    // ── The inbox (docs/notifications.md) ────────────────────────────────────
    // When they last opened it: notifications newer than this are unread.
    notifSeenAt:         { type: Date,    default: null },
    // The newest notification's time (lib/notify.js), so the editor's dot is
    // a comparison of two fields it already reads, not a query.
    notifAt:             { type: Date,    default: null },
    // Kinds they switched off on «ملفي» (shared/inbox.js MUTE_GROUPS): neither
    // inbox nor phone. Only the mutable kinds are ever stored.
    notifMute:           { type: [String], default: [] },
    // Phones and browsers they turned push on for (lib/push.js), newest first,
    // at most 3. A device the browser dropped is removed on the next send.
    push: {
      type: [{
        _id:      false,
        endpoint: { type: String, required: true },
        keys:     { p256dh: String, auth: String },
        ua:       { type: String, default: '' },
        at:       { type: Date, default: Date.now },
      }],
      default: [],
      select: false,
    },

    // ── The public profile (docs/together.md C2) ─────────────────────────────
    // Each part can be hidden by its owner; all show by default.
    profileHidden: {
      stats:        { type: Boolean, default: false },
      thanks:       { type: Boolean, default: false },
      honours:      { type: Boolean, default: false },
      testimonials: { type: Boolean, default: false },
    },
    // The verifiable certificate's link (/certificate/<token>); null when
    // none was made or it was revoked.
    certificateToken: { type: String, default: null, index: { unique: true, sparse: true } },
    onboardingToken:     { type: String,  select: false, default: null },
    onboardingExpiresAt: { type: Date,    default: null },
    // Counted from delivery, like the interview (lib/linkClock.js).
    onboardingEmailId:     { type: String, default: null, index: true, sparse: true },
    onboardingDeliveredAt: { type: Date,   default: null },

    // 'left': they left on their own (docs/leaving.md). Everything that asks
    // for 'approved' already treats them as gone.
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'left'], default: 'pending' },

    // ── Leaving (docs/leaving.md) ─────────────────────────────────────────────
    // Kept 14 days so the goodbye email's link can reopen the account
    // (`returnUntil`); then lib/leaving.js eraseLeft clears personal data.
    // `remembered`: 'named' keeps the public profile, 'friend' hides it and
    // credits their lessons to «أحد أصدقاء بشير».
    left: {
      type: new mongoose.Schema(
        {
          at:              { type: Date,   required: true },
          reason:          { type: String, default: '' },
          note:            { type: String, default: '', maxlength: 1000 },
          remembered:      { type: String, enum: ['named', 'friend'], default: 'named' },
          returnTokenHash: { type: String, select: false, default: null },
          returnUntil:     { type: Date,   default: null },
          erasedAt:        { type: Date,   default: null },
          leadOf:          { type: String, default: '' },
          handoffNote:     { type: String, default: '', maxlength: 1000 },
          nomineeId:       { type: String, default: '' },
        },
        { _id: false }
      ),
      default: null,
    },
    role:   { type: String, enum: ['contributor', 'admin'], default: 'contributor' },

    // ── Team lead (docs/team-leads.md) ────────────────────────────────────────
    // A lead of `subject`. Lives here, not on Team, so the guard's existing
    // read of this document is the whole permission check. The risky
    // permissions start off; the owner turns them on per lead (lib/leads.js).
    lead: {
      active:              { type: Boolean, default: false },
      // The subject they were appointed to. Moving the contributor to
      // another subject does not carry the lead over: the guard only honours
      // the lead while this still equals `subject`.
      subject:             { type: String,  default: '' },
      canReview:          { type: Boolean, default: true },
      canManageTeam:       { type: Boolean, default: true },
      canDecideApplicants: { type: Boolean, default: false },
      canEditInterview:    { type: Boolean, default: false },
      canIntervene:        { type: Boolean, default: false },
      canPublish:          { type: Boolean, default: false },
      since:               { type: Date,    default: null },
      appointedBy:         { type: String,  default: '' },
      // Away mode, set by the lead themself: their reviews fall to the
      // co-lead and the owner until this date (lib/leads.js isLeadAvailable).
      awayUntil:           { type: Date,    default: null },
      // Subjects this lead reviews for when none of their own leads can,
      // set by the founder (lib/leads.js canCover). Empty: covers nothing.
      covers:              { type: [String], default: [] },
    },

    // ── Paused by a lead (docs/team-leads.md L2) ─────────────────────────────
    // While paused the contributor can read but not write (guard.js `write`).
    // `until` null with `active` set means until a lead lifts it.
    paused: {
      active: { type: Boolean, default: false },
      until:  { type: Date,    default: null },
      reason: { type: String,  default: '', trim: true, maxlength: 500 },
      byId:   { type: String,  default: '' },
      byName: { type: String,  default: '' },
      at:     { type: Date,    default: null },
    },

    lastSignedInAt: { type: Date, default: null },
    stats: { type: StatsSchema, default: () => ({}) },
  },
  { timestamps: true }
);

// Only applicants with a decision waiting carry the field; the sweep reads
// just those (lib/applicants.js applyDueDecisions).
ContributorSchema.index({ 'pendingDecision.decideAt': 1 }, { sparse: true });
ContributorSchema.index({ passwordResetTokenHash: 1 }, { sparse: true });
ContributorSchema.index({ 'left.returnTokenHash': 1 }, { sparse: true });

ContributorSchema.methods.comparePassword = async function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

ContributorSchema.statics.hashPassword = async function (plain) {
  return bcrypt.hash(plain, 12);
};

export const Contributor =
  mongoose.models.Contributor ||
  mongoose.model('Contributor', ContributorSchema);