import { connectDB } from '@/lib/db';
import { Lesson } from '@/lib/models/Lesson';
import { Contributor } from '@/lib/models/Contributor';
import { LessonHistory } from '@/lib/models/LessonHistory';
import { writeHistory } from '@/lib/api/contentHistory';
import { Section } from '@/lib/models/Section';
import { Block } from '@/lib/models/Block';
import { applyVersionBump, initialChangelog } from '@/lib/models/versioning';
import { VersionConflict, updateAtVersion, hasBaseVersion } from '@/lib/api/versionCheck';
import { savePublishedCopy, dropPublishedCopy } from '@/lib/publishedCopy';
import { trackStat } from '@/lib/trackStat';
import { assertCanSubmit, ReviewError, noteActionError, noteActionChanges, validateReply, validateQuestion, cleanAnchor, awaitsOwner } from '@/lib/review';
import { hasMissingImage, MISSING_IMAGE } from '@/lib/imageRequests';
import { unreadyWidget } from '@/lib/widgets';
import { approveLessonItems } from '@/lib/lessonItems';
import { markCommunityStale } from '@/lib/community';
import { buddyAfterApprovalLater } from '@/lib/buddy';
import { lessonOwnerId } from '@/lib/credits';
import { notifyConversation, notifyEscalated, notifyEscalationSettled } from '@/lib/reviewNotify';

export { writeHistory };

// ─── getLessonsForSubject ─────────────────────────────────────────────────────
export async function getLessonsForSubject(subjectId, options = {}) {
  await connectDB();

  const query = { subjectId };
  if (options.unitContentId) query.unitContentId = options.unitContentId;
  if (options.status)        query.status        = options.status;

  return Lesson.find(query).sort({ order: 1 }).lean();
}

// ─── getLesson ────────────────────────────────────────────────────────────────
export async function getLesson(contentId) {
  await connectDB();
  return Lesson.findOne({ contentId }).lean();
}

// ─── getLessonWithContent ─────────────────────────────────────────────────────
// Returns lesson + sections + blocks for the editor.
// Populates contributor names for the AttributionBar.
export async function getLessonWithContent(contentId) {
  await connectDB();

  const lesson = await Lesson.findOne({ contentId }).lean();
  if (!lesson) return null;

  // Populate contributor names (denormalized at read time, no ref overhead)
  const rawIds = [lesson.createdBy, lesson.updatedBy, lesson.reviewedBy, lesson.ownerId].filter(Boolean);
  let nameMap = {};
  if (rawIds.length) {
    const contributors = await Contributor.find({ _id: { $in: rawIds } })
      .select('_id name avatarUrl')
      .lean();
    nameMap = Object.fromEntries(
      contributors.map((c) => [
        c._id.toString(),
        { name: c.name, avatarUrl: c.avatarUrl || null },
      ])
    );
  }
  const resolve = (id) => (id ? (nameMap[id.toString()] ?? null) : null);

  const sections = await Section.find({ lessonContentId: contentId })
    .sort({ order: 1 })
    .lean();

  const sectionIds = sections.map((s) => s.contentId);
  const blocks = sectionIds.length
    ? await Block.find({ sectionContentId: { $in: sectionIds } })
        .sort({ order: 1 })
        .lean()
    : [];

  const blocksBySection = blocks.reduce((acc, b) => {
    if (!acc[b.sectionContentId]) acc[b.sectionContentId] = [];
    acc[b.sectionContentId].push(b);
    return acc;
  }, {});

  return {
    ...lesson,
    attribution: {
      createdBy:  resolve(lesson.createdBy),
      updatedBy:  resolve(lesson.updatedBy),
      reviewedBy: resolve(lesson.reviewedBy),
      // Who it belongs to now: the assignee or taker-over, else the author.
      owner:      resolve(lesson.ownerId || lesson.createdBy),
    },
    sections: sections.map((s) => ({
      ...s,
      blocks: blocksBySection[s.contentId] || [],
    })),
  };
}

// ─── updateLesson ─────────────────────────────────────────────────────────────
// Updates lesson with versioning + writes a LessonHistory record with diff.
// Pass skipRedraft=true when the actor is an admin so approved test lessons
// don't silently reset to draft on every admin edit.
// Pass baseVersion (the version the editor loaded) to refuse the write with a
// VersionConflict if someone else saved the lesson in between.
export async function updateLesson(
  contentId, updates, contributorId, note = '', versionLabel = '', contributorName = '', skipRedraft = false,
  baseVersion = null
) {
  await connectDB();

  const current = await Lesson.findOne({ contentId });
  if (!current) {
    if (baseVersion) throw new VersionConflict(contentId, null);
    return null;
  }

  const { updates: bumpedUpdates, diff } = applyVersionBump(
    { ...updates },
    current,
    contributorId,
    'edited',
    note,
    versionLabel,
    skipRedraft
  );

  // Redrafting an approved lesson keeps what students have (lib/publishedCopy.js).
  // Not for a stale save, which is about to be refused.
  const stale = hasBaseVersion(baseVersion) && Number(baseVersion) !== (current.version || 1);
  if (current.status === 'approved' && bumpedUpdates.status === 'draft' && !stale) {
    await savePublishedCopy(current.toObject ? current.toObject() : current);
    bumpedUpdates.revising = true;
  }

  const updated = await updateAtVersion(
    Lesson, contentId, baseVersion, current, { $set: bumpedUpdates }, { runValidators: true }
  );

  await writeHistory(contentId, {
    version:      bumpedUpdates.version,
    action:       'edited',
    versionLabel,
    byId:         contributorId,
    byName:       contributorName,
    note,
    diff,
  });

  return updated;
}

// ─── updateLessonStatus ───────────────────────────────────────────────────────
// Status transitions: submit for review, approve, archive.
export async function updateLessonStatus(
  contentId, newStatus, contributorId, note = '', versionLabel = '', contributorName = ''
) {
  await connectDB();

  const current = await Lesson.findOne({ contentId });
  if (!current) return null;

  // A lesson returned with comments goes back to review only once every
  // comment of that round is resolved (lib/review.js). Throws ReviewError.
  if (newStatus === 'review') assertCanSubmit(current);
  // The owner approving from the editor meets the same bar as a reviewer.
  if (newStatus === 'approved' && await hasMissingImage(contentId)) {
    throw new ReviewError(MISSING_IMAGE, 'MISSING_IMAGE');
  }
  // A widget block that names no widget the app has, or whose settings break its rules (C5).
  const widgetIssue = newStatus === 'approved' ? await unreadyWidget(contentId) : null;
  if (widgetIssue) throw new ReviewError(widgetIssue, 'MISSING_WIDGET');

  const action =
    newStatus === 'approved' ? 'approved' :
    newStatus === 'review'   ? 'reviewed' :
    newStatus === 'archived' ? 'archived' : 'edited';

  const newVersion = (current.version || 1) + 1;

  const entry = {
    version:      newVersion,
    action,
    by:           contributorId,
    note,
    versionLabel: versionLabel || '',
    timestamp:    new Date(),
  };

  const existing = current.changelog || [];

  const setPayload = {
    status:     newStatus,
    version:    newVersion,
    updatedBy:  contributorId,
    changelog:  [...existing.slice(-4), entry],
    reviewedBy: newStatus === 'approved' ? contributorId : current.reviewedBy,
  };

  // Withdrawing an approved lesson to rework it keeps its approved version in
  // the app; approving ends the revision; archiving retires both.
  if (current.status === 'approved' && (newStatus === 'draft' || newStatus === 'review')) {
    await savePublishedCopy(current.toObject ? current.toObject() : current);
    setPayload.revising = true;
  }
  if (newStatus === 'approved' || newStatus === 'archived') {
    setPayload.revising = false;
    await dropPublishedCopy(contentId);
  }

  if (newStatus === 'approved') {
    // «المسيرة» is rebuilt by its next reader (docs/together.md C1).
    await markCommunityStale();
    // A newcomer's first approved lesson ends their buddy pairing (C6).
    buddyAfterApprovalLater(current.ownerId || current.createdBy, contentId);
    setPayload.reviewedAt = new Date();
    setPayload['reviewState.returned'] = false;
  }
  if (newStatus === 'review') {
    setPayload['reviewState.returned']    = false;
    setPayload['reviewState.submittedAt'] = new Date();
  }

  const updated = await Lesson.findOneAndUpdate(
    { contentId },
    { $set: setPayload },
    { new: true }
  ).lean();

  await writeHistory(contentId, {
    version:      newVersion,
    action,
    versionLabel,
    byId:         contributorId,
    byName:       contributorName,
    note,
    diff:         null,
  });

  // Its questions and cards go with it (lib/lessonItems.js).
  if (newStatus === 'approved') await approveLessonItems(contentId, contributorId);

  // Credit the original author of the lesson, not whoever approved it.
  if (newStatus === 'approved') {
    trackStat(current.createdBy, 'publishedLessons');
  }

  return updated;
}

// ─── getLessonHistory ─────────────────────────────────────────────────────────
// Returns the full history for a lesson, newest first.
// Limit defaults to 50 — more than enough for any lesson's lifetime.
export async function getLessonHistory(contentId, limit = 50) {
  await connectDB();
  return LessonHistory.find({ lessonContentId: contentId })
    .sort({ timestamp: -1 })
    .limit(limit)
    .lean();
}

// ─── Note helpers ─────────────────────────────────────────────────────────────

export async function addLessonNote(contentId, { text, authorId, authorName, authorRole, noteType, anchor = null, round = null }) {
  await connectDB();

  const note = {
    text,
    authorId:   authorId || null,
    authorName: authorName || '',
    authorRole: authorRole || 'contributor',
    noteType:   noteType || 'comment',
    state:      'open',
    ...(anchor && { anchor }),
    ...(round != null && { round }),
    createdAt:  new Date(),
  };

  const lesson = await Lesson.findOneAndUpdate(
    { contentId },
    {
      $push: { notes: note },
      $inc:  { notesCount: 1 },
    },
    { new: true }
  ).lean();

  if (!lesson) return null;
  return lesson.notes[lesson.notes.length - 1];
}

// «اسأله عنها» (docs/review-conversation.md R5): the reviewer asks the author
// about one part, at once, without returning the lesson. A message note of
// the current round; it never blocks the resend.
export async function askAboutLesson(contentId, { text, anchor, actor }) {
  await connectDB();
  const lesson = await Lesson.findOne({ contentId }).select('contentId title ownerId createdBy reviewState').lean();
  if (!lesson) return null;
  const question = validateQuestion(text);
  const note = await addLessonNote(contentId, {
    text: question, anchor: cleanAnchor(anchor), round: lesson.reviewState?.round || 0,
    authorId: actor.id, authorName: actor.name, authorRole: actor.role, noteType: 'message',
  });
  // The author hears of it in their inbox (docs/notifications.md). Never throws.
  if (note) await notifyConversation({ lesson, toId: lessonOwnerId(lesson), by: actor, text: question, asking: true });
  return note;
}

// Only the note's author edits its text.
export async function updateLessonNote(contentId, noteId, updates, requesterId) {
  await connectDB();

  const lesson = await Lesson.findOne({ contentId });
  if (!lesson) return null;

  const note = lesson.notes.id(noteId);
  if (!note) return null;

  const isOwn = note.authorId && note.authorId.toString() === requesterId;
  if ('text' in updates && !isOwn) throw new Error('FORBIDDEN');
  if ('text' in updates) note.text = updates.text.trim();

  await lesson.save();
  return note.toObject();
}

/**
 * Act on a note: fix, unfix, reply, drop, reopen or escalate
 * (docs/review-conversation.md R0). Whether the action is allowed for `side`
 * is decided by lib/review.js; the caller has already checked who `actor` is.
 *
 * @param side  'author' | 'reviewer' | 'owner'
 * @param actor { id, name, role: 'contributor'|'lead'|'admin' }
 * Returns the note, or null when the lesson or note does not exist.
 * Throws ReviewError ('NOT_ALLOWED' or 'INVALID').
 */
export async function actOnLessonNote(contentId, noteId, action, { side, actor, text }) {
  await connectDB();

  const lesson = await Lesson.findOne({ contentId });
  if (!lesson) return null;

  const note = lesson.notes.id(noteId);
  if (!note) return null;

  const refusal = noteActionError(action, note, side, lesson);
  if (refusal) throw new ReviewError(refusal, 'NOT_ALLOWED');
  // The founder's first answer or drop on a raised comment settles it.
  const settling = side === 'owner' && (action === 'reply' || action === 'drop') && awaitsOwner(note);

  if (action === 'reply') {
    note.replies.push({
      authorId:   actor?.role === 'admin' ? null : actor?.id || null,
      authorName: actor?.name || '',
      authorRole: actor?.role || 'contributor',
      text:       validateReply(text, note.replies),
      at:         new Date(),
    });
  } else {
    note.set(noteActionChanges(action, actor));
  }
  if (settling) note.set('escalated.settledAt', new Date());

  await lesson.save();
  if (action === 'escalate') await notifyEscalated({ lesson, note, by: actor });
  if (settling) await notifyEscalationSettled({ lesson, note, action, text: note.replies.at(-1)?.text, by: actor?.name || 'المؤسس' });
  // A reply reaches the other side's inbox (docs/notifications.md): the
  // author's goes to whoever wrote the comment, the reviewer's to the author.
  if (action === 'reply') {
    const reply = note.replies[note.replies.length - 1];
    await notifyConversation({
      lesson, by: actor, text: reply?.text,
      toId: side === 'author' ? note.authorId : lessonOwnerId(lesson),
      asking: side !== 'author',
    });
  }
  return note.toObject();
}

export async function deleteLessonNote(contentId, noteId, requesterId, requesterRole) {
  await connectDB();

  const lesson = await Lesson.findOne({ contentId });
  if (!lesson) return null;

  const note = lesson.notes.id(noteId);
  if (!note) return null;

  const isOwn   = note.authorId && note.authorId.toString() === requesterId;
  const isAdmin = requesterRole === 'admin';

  if (!isOwn && !isAdmin) throw new Error('FORBIDDEN');

  note.deleteOne();
  lesson.notesCount = Math.max(0, (lesson.notesCount || 1) - 1);
  await lesson.save();
  return { deleted: noteId };
}