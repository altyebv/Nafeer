import { NextResponse }           from 'next/server';
import { connectDB, isDevDatabase } from '@/lib/db';
import { Subject }                from '@/lib/models/Subject';
import { Unit }                   from '@/lib/models/Unit';
import { Lesson }                 from '@/lib/models/Lesson';
import { Section }                from '@/lib/models/Section';
import { Block }                  from '@/lib/models/Block';
import { Concept }                from '@/lib/models/Concept';
import { Tag }                    from '@/lib/models/Tag';
import { FeedItem }               from '@/lib/models/FeedItem';
import { Question }               from '@/lib/models/Question';
import { Exam }                   from '@/lib/models/Exam';
import { Piece }                  from '@/lib/models/Piece';
import { revisingCopies, mergePublished } from '@/lib/publishedCopy';
import { appCredits } from '@/lib/credits';
import { closeReferences } from '@/lib/releaseLinks';
import { describeOmissions } from '@/lib/omissions';
import { blockMetadataForApp, pieceLessons, pieceForApp, blockGoesToApp, blockTypeForApp, blockContentForApp, questionGoesToApp, questionForApp } from '@/lib/appExport';
import { uploadFile, getPublicUrl } from '@/lib/supabase';
import { getMathNotation, getSubjectPath } from '@/shared/curriculum';
import { getManifest, upsertDeltaSubjectEntry } from '@/lib/FirebaseAdmin';
import { heldWidgets } from '@/lib/widgets';
import { buildAndUploadDelta, previewDelta } from '@/lib/deltaEngine';
import crypto from 'crypto';

const EXPORTS_BUCKET = process.env.SUPABASE_EXPORTS_BUCKET || 'content-exports';

// ── publishSubject ────────────────────────────────────────────────────────────
// The publish pipeline, moved out of app/api/content/publish/route.js so team
// leads' releases (lib/releases.js, docs/team-leads.md L5) run the very same
// code. The route keeps the owner-only check; callers here are trusted.
// Returns a NextResponse, as the route always did.
//
// `dryRun: true` stops before anything is uploaded or written and returns what
// a delta publish would change (lib/deltaEngine.js previewDelta).
//
// Options (were the POST body): { subjectId: "PHYSICS", mode?: "delta" | "full", bump?: "major" }
//
// mode    — defaults to "delta". Pass "full" to force a full re-export
//           (migration baseline or manifest recovery).
//
//           A delta publish uploads patch bundles AND the subject's full export.
//           Bundles keep up-to-date devices incremental; the full export is the
//           baseline for any device the bundles cannot complete (first sync, or
//           a missed publish). The manifest entry records which contentVersion
//           the export was built for (fullExportVersion).
//
// bump    — omit for a normal patch publish (auto-increments MAJOR.patch).
//           Pass "major" to cut a named release: increments MAJOR, resets patch
//           to 0. Ignored when mode is "full" (full always resets patch to 0).
//
// ── Version scheme: MAJOR.patch ──────────────────────────────────────────────
//
//   contentVersion is a human-readable "MAJOR.patch" string, e.g. "1.3".
//
//   patch  — auto-increments when delta produces real bundles (content changed).
//            Stays the same when nothing changed → no-op publish → no Firestore write.
//   MAJOR  — manually bumped via bump:"major". Signals a significant release
//            (new unit live, curriculum restructure, etc). Resets patch to 0.
//
//   A full publish always resets patch to 0: "MAJOR.0".
//
async function runPublish({ subjectId, mode = 'delta', bump = null, dryRun = false } = {}) {
  // The dev database is not the content students get: publishing it would
  // upload its export to the live storage bucket and point the app's manifest
  // at it. Previews still work (docs/dev-database.md).
  if (!dryRun && isDevDatabase()) {
    return NextResponse.json(
      { ok: false, error: 'النشر معطّل على قاعدة بيانات التطوير — المعاينة فقط' },
      { status: 403 }
    );
  }

  if (!subjectId) {
    return NextResponse.json({ ok: false, error: 'subjectId مطلوب' }, { status: 400 });
  }
  if (!['delta', 'full'].includes(mode)) {
    return NextResponse.json({ ok: false, error: 'mode must be "delta" or "full"' }, { status: 400 });
  }
  if (bump != null && bump !== 'major') {
    return NextResponse.json({ ok: false, error: 'bump must be "major" or omitted' }, { status: 400 });
  }

  try {
    await connectDB();

    // ── 1. Fetch all approved content for this subject ────────────────────────
    const [
      subject, units, approved, liveSections, liveBlocks,
      conceptDocs, tags, liveFeed, liveQuestions, examDocs, pieces, copies,
    ] = await Promise.all([
      Subject.findOne({ subjectId }).lean(),
      Unit.find({ subjectId }).sort({ order: 1 }).lean(),
      Lesson.find({ subjectId, status: 'approved' }).sort({ order: 1 }).lean(),
      Section.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1 }).lean(),
      Block.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1 }).lean(),
      // One being edited ships as it was last approved (lib/api/concepts.js).
      Concept.find({
        subjectId,
        $or: [{ status: 'approved' }, { status: { $in: ['draft', 'review'] }, published: { $ne: null } }],
      }).select('+published').lean(),
      Tag.find({ subjectId, status: 'approved' }).lean(),
      FeedItem.find({ subjectId, status: 'approved' }).sort({ order: 1 }).lean(),
      Question.find({
        subjectId,
        $or: [{ status: 'approved' }, { isCheckpoint: true }],
      }).lean(),
      Exam.find({ subjectId, status: 'approved' }).lean(),
      // Every piece goes: one missing from a full export is retired on the device.
      Piece.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1, createdAt: 1 }).lean(),
      revisingCopies(subjectId),
    ]);

    // A lesson being revised ships as it was last approved (lib/publishedCopy.js).
    const merged = mergePublished(
      { lessons: approved, sections: liveSections, blocks: liveBlocks, questions: liveQuestions, feedItems: liveFeed },
      copies,
    );
    // Nothing leaves pointing at something that is not in it (lib/releaseLinks.js).
    const { lessons, sections, blocks, questions, feedItems, concepts, exams, omitted } = closeReferences({
      ...merged,
      units,
      tags,
      concepts: conceptDocs.map(({ published, ...c }) => (c.status === 'approved' ? c : published)),
      exams: examDocs,
    });

    if (!subject) {
      return NextResponse.json({ ok: false, error: 'المادة غير موجودة' }, { status: 404 });
    }
    if (lessons.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'لا يوجد دروس معتمدة لهذه المادة — لا يمكن النشر' },
        { status: 422 }
      );
    }

    // Reported with the stats of every outcome, preview included.
    const leftOut = await describeOmissions(omitted);

    // ── 2. Get current manifest entry ─────────────────────────────────────────
    const manifest  = await getManifest().catch(() => null);

    // A widget block goes only when its widget is in the app its students
    // have: in the catalogue and in minVersionCode's build (docs/widgets.md §6).
    // Held back, never refused: the rest of the lesson goes.
    const held = heldWidgets(blocks, manifest?.minVersionCode);
    const heldBlockIds = new Set(held.map((h) => h.block.contentId));
    for (const h of held) {
      const m = widgetTitle(h.block);
      leftOut.push({ what: `عنصر تجربة: ${m}`, held: true, reason: `لن يصل التطبيق — ${h.reason}` });
    }
    const goesToApp = (block) => blockGoesToApp(block.type, block.content) && !heldBlockIds.has(block.contentId);
    const prevEntry = (manifest?.subjects || []).find((s) => s.id === subjectId) || null;

    // Parse the previous MAJOR.patch version (also handles legacy integer strings)
    const prevContentVersion = prevEntry?.contentVersion || prevEntry?.version || null;
    const { major: prevMajor, patch: prevPatch } = parseVersion(prevContentVersion);
    const publishedAt = new Date().toISOString();
    // contentVersion is computed after the delta runs — only bump when bundles exist.
    // For full publish it is computed here since there is no delta step.
    const fullContentVersion = mode === 'full'
      ? bump === 'major'
        ? `${prevMajor + 1}.0`
        : `${prevMajor}.0`       // full publish always resets patch
      : null;                    // delta path defers version computation

    // ── 3. Build export DTOs (shared by both paths) ───────────────────────────
    const approvedLessonIds = new Set(lessons.map((l) => l.contentId));
    // Who made each lesson, named under it in the app (lib/credits.js).
    const creditsByLesson   = await appCredits([...approvedLessonIds]);
    const creditsOf         = (lessonId) => creditsByLesson.get(lessonId) || null;
    const blocksBySection   = indexBy(blocks,   'sectionContentId');
    const sectionsByLesson  = indexBy(sections, 'lessonContentId');
    const lessonsByUnit     = indexBy(lessons,  'unitContentId');

    // ── Subject
    const subjectExport = subjectExportOf(subject);

    // ── Tags
    const tagsExport = tags.map((t) => ({
      id:     t.contentId,
      nameAr: t.nameAr,
      nameEn: t.nameEn || null,
    }));

    // ── Concepts
    const conceptsExport = concepts.map((c) => ({
      id:              c.contentId,
      type:            c.type,
      titleAr:         c.titleAr,
      titleEn:         c.titleEn         || null,
      definition:      c.definition      || '',
      shortDefinition: c.shortDefinition || null,
      formula:         c.formula         || null,
      imageUrl:        c.imageUrl        || null,
      difficulty:      c.difficulty      || 1,
      extraData:       coerceMixedToString(c.extraData),
      tagIds:          c.tagIds          || [],
    }));

    // ── Units (flat — no nested lessons; delta patches deliver lessons separately)
    const unitsExport = units.map((unit) => ({
      id:          unit.contentId,
      title:       unit.title,
      order:       unit.order,
      description: unit.description || null,
      bookId:      unit.bookId      || null,
      bookTitle:   unit.bookTitle   || null,
    }));

    // ── Lessons (flat — carry unitId FK for delta path)
    const lessonsExport = lessons.map((lesson) => ({
      id:               lesson.contentId,
      unitId:           lesson.unitContentId,       // FK for delta patches
      title:            lesson.title,
      order:            lesson.order,
      estimatedMinutes: lesson.estimatedMinutes || 15,
      summary:          lesson.summary          || null,
      metadata:         lesson.metadata         || null,
      parentLesson:     lesson.parentLesson     || null,
      variationType:    lesson.variationType    || null,
      variationNote:    lesson.variationNote    || null,
      groupId:          lesson.groupId          || null,
      groupTitle:       lesson.groupTitle       || null,
      groupMetadata:    lesson.groupMetadata    || null,
      credits:          creditsOf(lesson.contentId),
    }));

    // ── Sections (flat — carry lessonId FK)
    const sectionsExport = sections
      .filter((s) => approvedLessonIds.has(s.lessonContentId))
      .map((section) => ({
        id:           section.contentId,
        lessonId:     section.lessonContentId,      // FK for delta patches
        title:        section.title,
        order:        section.order,
        partIndex:    section.partIndex    ?? 0,
        learningType: section.learningType || 'UNDERSTANDING', kind: section.kind || 'GENERAL',
        conceptIds:   section.conceptIds   || [],
      }));

    // ── Blocks (flat — carry sectionId FK)
    const approvedSectionIds = new Set(sectionsExport.map((s) => s.id));
    const blocksExport = blocks
      .filter((b) => approvedSectionIds.has(b.sectionContentId) && goesToApp(b))
      .map((block) => ({
        id:         block.contentId,
        sectionId:  block.sectionContentId,          // FK for delta patches
        type:       blockTypeForApp(block.type),
        content:    blockContentForApp(block.type, block.content),
        order:      block.order,
        conceptRef: block.conceptRef || null,
        caption:    block.caption    || null,
        metadata:   blockMetadataForApp(block.type, block.metadata),
        mediaPath:  block.mediaPath  || null,
      }));

    // ── Questions
    // Marker questions go as the app's FIGURE PIN questions; the kinds the app
    // cannot take stay out (lib/appExport.js, docs/contract.md G7).
    const scopedQuestions = questions.filter((q) => (
      (q.status === 'approved' || (q.isCheckpoint && approvedSectionIds.has(q.sectionContentId)))
      && questionGoesToApp(q)
    ));

    const questionsExport = scopedQuestions.map(questionExport);

    // ── Exams
    const examsExport = exams.map(examExport);

    // ── Feed items
    const feedItemsExport = feedItems.map((item) => ({
      id:              item.contentId,
      conceptId:       item.conceptContentId,
      type:            item.type,
      contentAr:       item.contentAr       || '',
      back:            item.back            || null,
      contentEn:       item.contentEn       || null,
      imageUrl:        item.imageUrl        || null,
      interactionType: item.interactionType || null,
      correctAnswer:   item.correctAnswer   || null,
      options:         coerceMixedToString(item.options),
      explanation:     item.explanation     || null,
      questionId:      item.questionContentId || null,
      priority:        item.priority        || 1,
      order:           item.order           || 0,
      lessonId:        item.lessonContentId || null,   
      unitId:          item.unitContentId   || null,   
    }));

    // ── Index scope ───────────────────────────────────────────────────────────
    // The delta engine builds the manifest's entityIndex from the raw documents
    // it is given. Hand it only documents that are actually exported: a section
    // of an unapproved lesson or a QUESTION-type block is never in any bundle or
    // full export, so indexing it leaves every device permanently "out of date"
    // on an entity it can never receive.
    const exportedBlockIds = new Set(blocksExport.map((b) => b.id));
    const indexedSections  = sections.filter((s) => approvedSectionIds.has(s.contentId));
    const indexedBlocks    = blocks.filter((b) => exportedBlockIds.has(b.contentId));

    // ── Pieces: each taught by the first exported lesson whose verse shows it.
    // That lesson is part of the piece the app receives but not of its document,
    // so it goes into the piece's version token: moving the verse re-sends it.
    const lessonOfPiece = pieceLessons({ units, lessons, sections: indexedSections, blocks: indexedBlocks });
    const piecesExport  = pieces.map((p) => pieceForApp(p, lessonOfPiece.get(p.contentId)));
    const indexedPieces = pieces.map((p) => ({
      ...p,
      updatedAt: `${new Date(p.updatedAt || p.createdAt || 0).toISOString()}|${lessonOfPiece.get(p.contentId) || ''}`,
    }));

    // ── Lessons: the credits go into the version token the same way. Who is
    // credited can change while updatedAt does not (a contributor renamed, a
    // revising lesson shipping its copy, lessons published before credits
    // were), and a phone keeps a lesson until its token moves. A lesson
    // credited to no one keeps its token.
    const indexedLessons = lessons.map((l) => {
      const credits = creditsOf(l.contentId);
      if (!credits) return l;
      return { ...l, updatedAt: `${new Date(l.updatedAt || l.createdAt || 0).toISOString()}|${JSON.stringify(credits)}` };
    });

    // ── Full export (lazy — built only when a path needs it) ──────────────────
    const buildFullExport = () => assembleFullExport({
      subjectExport, tagsExport, conceptsExport,
      unitsExport, lessonsExport: lessons, // full export uses nested shape
      sectionsExport: sections, blocksExport: blocks,
      questionsExport, examsExport, feedItemsExport, piecesExport,
      lessonsByUnit, sectionsByLesson, blocksBySection,
      approvedLessonIds, creditsOf, blockOk: goesToApp,
    });

    // ── Stat counters (shared by both paths) ──────────────────────────────────
    const totalSections = sectionsExport.length;
    const totalBlocks   = blocksExport.length;

    // ── Dry run: what a delta publish would change, nothing written ───────────
    if (dryRun) {
      const delta = previewDelta({
        subjectId,
        snapshot: {
          subject, tags, concepts, units, lessons: indexedLessons,
          sections: indexedSections, blocks: indexedBlocks,
          questions: scopedQuestions, exams, feedItems, pieces: indexedPieces,
        },
        prevEntry,
      });
      const titleOf = Object.fromEntries(lessons.map((l) => [l.contentId, l.title]));
      return NextResponse.json({
        ok: true, dryRun: true, subjectId,
        contentVersion: prevContentVersion || null,
        lastPublishedAt: prevEntry?.updatedAt || null,
        delta: {
          ...delta,
          lessons: {
            changed: (delta.changedByType.LESSON || []).map((id) => ({ id, title: titleOf[id] || id })),
            removed: (delta.deletedByType.LESSON || []).map((id) => ({ id })),
          },
        },
        stats: { lessons: lessons.length, sections: totalSections, blocks: totalBlocks, omitted: leftOut },
      });
    }

    // ── Dispatch to delta or full path ────────────────────────────────────────
    if (mode === 'delta') {
      return await handleDeltaPublish({
        subjectId,
        prevMajor,
        prevPatch,
        bump,
        publishedAt,
        prevEntry,
        snapshot: {
          subject,
          subjectExport,
          tags,       tagsExport,
          concepts,   conceptsExport,
          units,      unitsExport,
          lessons:  indexedLessons,  lessonsExport,
          sections: indexedSections, sectionsExport,
          blocks:   indexedBlocks,   blocksExport,
          questions: scopedQuestions,  questionsExport,
          exams,      examsExport,
          feedItems,  feedItemsExport,
          pieces:   indexedPieces,   piecesExport,
        },
        stats: {
          lessons:   lessons.length,
          sections:  totalSections,
          blocks:    totalBlocks,
          questions: scopedQuestions.length,
          feedItems: feedItems.length,
          concepts:  concepts.length,
          exams:     exams.length,
          omitted:   leftOut,
        },
        // Every delta publish also uploads the full export: it is the baseline for
        // devices the bundles cannot complete (first sync, or a missed publish).
        buildFullExport,
      });
    } else {
      return await handleFullPublish({
        subjectId,
        contentVersion: fullContentVersion,
        publishedAt,
        prevEntry,
        exportData: buildFullExport(),
        stats: {
          lessons:   lessons.length,
          sections:  totalSections,
          blocks:    totalBlocks,
          questions: scopedQuestions.length,
          feedItems: feedItems.length,
          concepts:  concepts.length,
          exams:     exams.length,
          omitted:   leftOut,
        },
      });
    }

  } catch (e) {
    console.error('[publishSubject]', e);
    return NextResponse.json({ ok: false, error: e.message || 'خطأ في الخادم' }, { status: 500 });
  }
}

// ── Delta publish path ────────────────────────────────────────────────────────

async function handleDeltaPublish({
  subjectId, prevMajor, prevPatch, bump, publishedAt, prevEntry,
  snapshot, stats, buildFullExport,
}) {
  const { entityIndex, patches, deletedByType, stats: deltaStats } =
    await buildAndUploadDelta({
      subjectId,
      exportVersion: '1.0',
      snapshot,
      prevEntry,
    });

  // ── No-op guard ────────────────────────────────────────────────────────────
  // If the delta engine found nothing changed, skip the Firestore write entirely.
  // contentVersion stays the same — Android sees no change and skips the sync.
  if (deltaStats.bundlesUploaded === 0 && deltaStats.deletedEntities === 0) {
    const currentVersion = prevEntry?.contentVersion || prevEntry?.version || `${prevMajor}.0`;

    // Nothing changed — but a subject published before baselines existed has no
    // full export for this version, and new devices cannot sync it. Upload one
    // and attach it to the existing entry: same version, same index, same
    // bundles, so devices already up to date are untouched.
    const baselineIsCurrent =
      !!prevEntry?.legacyDownloadUrl && prevEntry?.fullExportVersion === currentVersion;

    if (!baselineIsCurrent) {
      const full = await uploadFullExport(subjectId, buildFullExport());
      await upsertDeltaSubjectEntry({
        subjectId,
        contentVersion:        currentVersion,
        updatedAt:             prevEntry?.updatedAt || publishedAt,
        enabled:               prevEntry?.enabled ?? true,
        minAppVersion:         prevEntry?.minAppVersion || '1.0',
        entityIndex,
        patches:               prevEntry?.patches || [],
        approvedLessonsCount:  stats.lessons,
        approvedSectionsCount: stats.sections,
        approvedBlocksCount:   stats.blocks,
        legacyDownloadUrl:     full.downloadUrl,
        legacySha256:          full.sha256,
        legacySize:            full.size,
        fullExportVersion:     currentVersion,
      });
      return NextResponse.json({
        ok: true,
        mode: 'delta',
        subjectId,
        contentVersion: currentVersion,
        publishedAt: prevEntry?.updatedAt || publishedAt,
        noChange: true,
        baselineRepaired: true,
        downloadUrl: full.downloadUrl,
        delta: { bundlesUploaded: 0, changedEntities: 0, deletedEntities: 0 },
        stats,
      });
    }

    return NextResponse.json({
      ok: true,
      mode: 'delta',
      subjectId,
      contentVersion: currentVersion,
      publishedAt: prevEntry?.updatedAt || publishedAt,
      noChange: true,
      delta: { bundlesUploaded: 0, changedEntities: 0, deletedEntities: 0 },
      stats,
    });
  }

  // ── Compute new version ────────────────────────────────────────────────────
  // bump:"major" → increment MAJOR, reset patch to 0.
  // normal delta  → keep MAJOR, increment patch.
  const contentVersion = bump === 'major'
    ? `${prevMajor + 1}.0`
    : `${prevMajor}.${prevPatch + 1}`;

  // The baseline for this version. Uploaded before the manifest write so the
  // manifest never points at a version without its full export.
  const full = await uploadFullExport(subjectId, buildFullExport());

  await upsertDeltaSubjectEntry({
    subjectId,
    contentVersion,
    updatedAt:             publishedAt,
    enabled:               prevEntry?.enabled ?? true,
    minAppVersion:         prevEntry?.minAppVersion || '1.0',
    entityIndex,
    patches,
    approvedLessonsCount:  stats.lessons,
    approvedSectionsCount: stats.sections,
    approvedBlocksCount:   stats.blocks,
    legacyDownloadUrl:     full.downloadUrl,
    legacySha256:          full.sha256,
    legacySize:            full.size,
    fullExportVersion:     contentVersion,
  });

  return NextResponse.json({
    ok: true,
    mode: 'delta',
    subjectId,
    contentVersion,
    publishedAt,
    delta: {
      bundlesUploaded:  deltaStats.bundlesUploaded,
      changedEntities:  deltaStats.changedEntities,
      deletedEntities:  deltaStats.deletedEntities,
      deletedByType,
    },
    stats,
  });
}

// ── Full (legacy) publish path ────────────────────────────────────────────────

async function handleFullPublish({
  subjectId, contentVersion, publishedAt, prevEntry,
  exportData, stats,
}) {
  const { downloadUrl, sha256, size } = await uploadFullExport(subjectId, exportData);

  // Write as legacy entry (no entityIndex / patches) so old app builds keep working.
  // Also sets contentVersion so the v3 app can do a coarse guard.
  await upsertDeltaSubjectEntry({
    subjectId,
    contentVersion,
    updatedAt:             publishedAt,
    enabled:               prevEntry?.enabled ?? true,
    minAppVersion:         prevEntry?.minAppVersion || '1.0',
    entityIndex:           null,   // null → Android takes legacy path
    patches:               [],
    approvedLessonsCount:  stats.lessons,
    approvedSectionsCount: stats.sections,
    approvedBlocksCount:   stats.blocks,
    legacyDownloadUrl:     downloadUrl,
    legacySha256:          sha256,
    legacySize:            size,
    fullExportVersion:     contentVersion,
  });

  return NextResponse.json({
    ok: true,
    mode: 'full',
    subjectId,
    contentVersion,
    downloadUrl,
    publishedAt,
    stats,
  });
}

/** The subject as the app takes it (also lib/publishPool.js). */
export function subjectExportOf(subject) {
  return {
    id:       subject.subjectId,
    nameAr:   subject.nameAr,
    nameEn:   subject.nameEn   || null,
    path:     getSubjectPath(subject),
    isMajor:  subject.isMajor  || false,
    order:    subject.order    || 0,
    colorHex: subject.colorHex || null,
    iconRes:  subject.iconUrl  || null,
    // The app typesets this subject's formulas in this notation.
    mathNotation: getMathNotation(subject),
  };
}

/** A question as the app takes it (also lib/publishPool.js). */
export function questionExport(q) {
  return questionForApp(q, {
    id:               q.contentId,
    type:             q.type,
    textAr:           q.textAr,
    textEn:           q.textEn           || null,
    correctAnswer:    q.correctAnswer,
    options:          coerceMixedToString(q.options),
    explanation:      q.explanation      || null,
    mistakeNote:      q.mistakeNote      || null,
    optionNotes:      q.optionNotes?.some(Boolean) ? q.optionNotes : null,
    acceptedAnswers:  q.acceptedAnswers  || [],
    imageUrl:         q.imageUrl         || null,
    tableData:        coerceMixedToString(q.tableData),
    difficulty:       q.difficulty       || 1,
    points:           q.points           || 1,
    estimatedSeconds: q.estimatedSeconds || 60,
    cognitiveLevel:   q.cognitiveLevel   || 'RECALL',
    source:           q.source           || 'ORIGINAL',
    sourceExamId:     q.sourceExamContentId || null,
    sourceDetails:    q.sourceDetails    || null,
    sourceYear:       q.sourceYear       || null,
    feedEligible:     q.feedEligible     || false,
    unitId:           q.unitContentId    || null,
    lessonId:         q.lessonContentId  || null,
    sectionId:        q.sectionContentId || null,
    isCheckpoint:     q.isCheckpoint     || false,
    conceptIds:       q.conceptIds       || [],
    markers:          q.markers          || [],
  });
}

/** An exam as the app takes it (also lib/publishPool.js). */
export function examExport(e) {
  return {
    id:           e.contentId,
    titleAr:      e.titleAr,
    titleEn:      e.titleEn      || null,
    source:       e.source,
    year:         e.year         || null,
    schoolName:   e.schoolName   || null,
    duration:     e.duration     || null,
    totalPoints:  e.totalPoints  || null,
    description:  e.description  || null,
    examType:     e.examType     || null,
    questionIds:  e.questionContentIds || [],
    sectionsJson: coerceMixedToString(e.sectionsJson),
  };
}

// ── Full export upload ───────────────────────────────────────────────────────

/**
 * Serialise and upload a subject's full export.
 *
 * Path: {subjectId}/full/{first 12 hex of sha256}.json — content-addressed like
 * patch bundles, so a retried publish reuses the file instead of failing on the
 * bucket's no-overwrite rule.
 *
 * @returns {Promise<{downloadUrl: string, sha256: string, size: number}>}
 */
export async function uploadFullExport(subjectId, exportData) {
  const jsonBuffer = Buffer.from(JSON.stringify(exportData), 'utf-8');
  const sha256     = crypto.createHash('sha256').update(jsonBuffer).digest('hex');
  const size       = jsonBuffer.length;
  const path       = `${subjectId.toLowerCase()}/full/${sha256.slice(0, 12)}.json`;

  try {
    await uploadFile(EXPORTS_BUCKET, path, jsonBuffer, 'application/json');
  } catch (e) {
    if (!e.message?.includes('already exists') && !e.message?.includes('duplicate')) {
      throw e;
    }
    // Identical export already uploaded — reuse it.
  }

  const downloadUrl = getPublicUrl(EXPORTS_BUCKET, path);
  if (!downloadUrl) {
    throw new Error('فشل الحصول على رابط التحميل من Supabase');
  }
  return { downloadUrl, sha256, size };
}

// ── Full export assembler (nested shape — the app's seeding format) ───────────

function assembleFullExport({
  subjectExport, tagsExport, conceptsExport,
  unitsExport, lessonsExport, sectionsExport, blocksExport,
  questionsExport, examsExport, feedItemsExport, piecesExport = [],
  lessonsByUnit, sectionsByLesson, blocksBySection,
  approvedLessonIds, creditsOf = () => null,
  // Which blocks go: widgets held back stay out here too (runPublish's goesToApp).
  blockOk = (block) => blockGoesToApp(block.type, block.content),
}) {
  return {
    version:    '1.0',
    exportedAt: new Date().toISOString(),
    subject:    subjectExport,
    tags:       tagsExport,
    concepts:   conceptsExport,
    units: unitsExport.map((unit) => ({
      ...unit,
      lessons: (lessonsByUnit[unit.id] || []).map((lesson) => ({
        id:               lesson.contentId,
        title:            lesson.title,
        order:            lesson.order,
        estimatedMinutes: lesson.estimatedMinutes || 15,
        summary:          lesson.summary          || null,
        metadata:         lesson.metadata         || null,
        parentLesson:     lesson.parentLesson     || null,
        variationType:    lesson.variationType    || null,
        variationNote:    lesson.variationNote    || null,
        groupId:          lesson.groupId          || null,
        groupTitle:       lesson.groupTitle       || null,
        groupMetadata:    lesson.groupMetadata    || null,
        credits:          creditsOf(lesson.contentId),
        sections: (sectionsByLesson[lesson.contentId] || [])
          .filter(() => approvedLessonIds.has(lesson.contentId))
          .map((section) => ({
            id:           section.contentId,
            title:        section.title,
            order:        section.order,
            partIndex:    section.partIndex    ?? 0,
            learningType: section.learningType || 'UNDERSTANDING', kind: section.kind || 'GENERAL',
            conceptIds:   section.conceptIds   || [],
            blocks: (blocksBySection[section.contentId] || [])
              .filter(blockOk)
              .map((block) => ({
              id:         block.contentId,
              type:       blockTypeForApp(block.type),
              content:    blockContentForApp(block.type, block.content),
              order:      block.order,
              conceptRef: block.conceptRef || null,
              caption:    block.caption    || null,
              metadata:   blockMetadataForApp(block.type, block.metadata),
              mediaPath:  block.mediaPath  || null,
            })),
          })),
      })),
    })),
    questions: questionsExport,
    exams:     examsExport,
    feedItems: feedItemsExport,
    // Left out when there are none, so existing subjects' files do not change.
    ...(piecesExport.length ? { pieces: piecesExport } : {}),
  };
}

// ── Utilities ─────────────────────────────────────────────────────────────────

/**
 * Parse a "MAJOR.patch" version string into its components.
 * Also handles legacy bare-integer strings ("47" → major:47, patch:0).
 * Returns { major: number, patch: number }.
 */
export function parseVersion(v) {
  if (!v) return { major: 1, patch: 0 };
  const str = String(v);
  const dot = str.indexOf('.');
  if (dot === -1) {
    // Legacy integer — treat as MAJOR.0 so next publish is MAJOR.1
    const n = parseInt(str, 10);
    return { major: isNaN(n) ? 1 : n, patch: 0 };
  }
  const major = parseInt(str.slice(0, dot), 10);
  const patch = parseInt(str.slice(dot + 1), 10);
  return {
    major: isNaN(major) ? 1 : major,
    patch: isNaN(patch) ? 0 : patch,
  };
}

/** A widget block's name for the report: its title, else its widget, else its line. */
function widgetTitle(block) {
  let m = block.metadata;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { m = null; } }
  return m?.title || m?.widget || String(block.content || '').slice(0, 40) || block.contentId;
}

function indexBy(arr, key) {
  return arr.reduce((acc, item) => {
    const k = item[key];
    if (k) { if (!acc[k]) acc[k] = []; acc[k].push(item); }
    return acc;
  }, {});
}

export function coerceMixedToString(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

// ─── publishSubject ───────────────────────────────────────────────────────────
// The pipeline above, plus the subject's `lastPublishedAt` once a real publish
// succeeds: an approved lesson older than it has reached students, which the
// «وصل للطلاب» honour reads (lib/honours.js, docs/together.md C2).
export async function publishSubject(opts = {}) {
  const res = await runPublish(opts);
  if (opts.dryRun || !opts.subjectId || !res?.ok) return res;
  try {
    const json = await res.clone().json();
    if (json.ok && !json.noChange) {
      await Subject.updateOne({ subjectId: opts.subjectId }, { $set: { lastPublishedAt: new Date() } }, { timestamps: false });
    }
  } catch (e) {
    console.warn('[publish stamp]', e.message);
  }
  return res;
}
