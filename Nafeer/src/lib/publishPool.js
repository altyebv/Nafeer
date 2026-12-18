// lib/publishPool.js
//
// Publishes a subject's pool on its own: its approved exams and the approved
// questions that are not checkpoints. Checkpoints belong to their lessons and
// go with the lesson publish (lib/publishSubject.js).
//
// The pool needs no approved lesson. A question keeps its unit, lesson and
// section as written: the app holds them as soft links, so a question whose
// lesson is not on the device yet still works in practice and exams, and joins
// its lesson when that lesson arrives.
//
// Either publish can run first, and neither undoes the other:
//  - The manifest entry keeps every other type's index and bundles as the
//    lesson publish left them; only EXAM and pool QUESTION entries change.
//    Checkpoint entries in QUESTION are kept.
//  - The full export (the baseline for new devices) is the previous one with
//    its exams and pool questions replaced. With no previous export, it holds
//    the subject and the pool alone, which the app takes as a pool-only subject.

import { NextResponse } from 'next/server';
import { connectDB, isDevDatabase } from '@/lib/db';
import { Subject }  from '@/lib/models/Subject';
import { Unit }     from '@/lib/models/Unit';
import { Concept }  from '@/lib/models/Concept';
import { Question } from '@/lib/models/Question';
import { Exam }     from '@/lib/models/Exam';
import { closeReferences } from '@/lib/releaseLinks';
import { describeOmissions } from '@/lib/omissions';
import { questionGoesToApp } from '@/lib/appExport';
import { getManifest, upsertDeltaSubjectEntry } from '@/lib/FirebaseAdmin';
import { buildAndUploadDelta, previewDelta } from '@/lib/deltaEngine';
import {
  subjectExportOf, questionExport, examExport, uploadFullExport, parseVersion,
} from '@/lib/publishSubject';

const POOL_TYPES = ['EXAM', 'QUESTION'];

export async function publishPool({ subjectId, dryRun = false } = {}) {
  if (!dryRun && isDevDatabase()) {
    return NextResponse.json(
      { ok: false, error: 'النشر معطّل على قاعدة بيانات التطوير — المعاينة فقط' },
      { status: 403 },
    );
  }
  if (!subjectId) {
    return NextResponse.json({ ok: false, error: 'subjectId مطلوب' }, { status: 400 });
  }

  try {
    await connectDB();

    const [subject, units, conceptDocs, poolDocs, examDocs, checkpointDocs] = await Promise.all([
      Subject.findOne({ subjectId }).lean(),
      Unit.find({ subjectId }).lean(),
      // The same concepts the lesson publish links to, so both trim alike.
      Concept.find({
        subjectId,
        $or: [{ status: 'approved' }, { status: { $in: ['draft', 'review'] }, published: { $ne: null } }],
      }).select('contentId').lean(),
      Question.find({ subjectId, status: 'approved', isCheckpoint: { $ne: true } }).lean(),
      Exam.find({ subjectId, status: 'approved' }).lean(),
      Question.find({ subjectId, isCheckpoint: true }).select('contentId').lean(),
    ]);
    if (!subject) {
      return NextResponse.json({ ok: false, error: 'المادة غير موجودة' }, { status: 404 });
    }

    // Concept links and exam questions are closed as the lesson publish closes them.
    const { questions: closed, exams, omitted } = closeReferences({
      units, concepts: conceptDocs, questions: poolDocs, exams: examDocs,
    });
    const questions = closed.filter(questionGoesToApp);
    const leftOut = await describeOmissions(omitted);

    const manifest  = await getManifest().catch(() => null);
    const prevEntry = (manifest?.subjects || []).find((s) => s.id === subjectId) || null;
    const prevIndex = prevEntry?.entityIndex || {};
    const prevVersion = prevEntry?.contentVersion || prevEntry?.version || null;

    // The delta compares the pool against the pool alone: checkpoints and every
    // other type are not the pool's to change or delete.
    const checkpointIds = new Set(checkpointDocs.map((q) => q.contentId));
    const prevQuestions = prevIndex.QUESTION || {};

    // An empty pool is published only to take away one published before.
    const publishedBefore = Object.keys(prevIndex.EXAM || {}).length > 0
      || Object.keys(prevQuestions).some((id) => !checkpointIds.has(id));
    if (questions.length === 0 && exams.length === 0 && !publishedBefore) {
      return NextResponse.json(
        { ok: false, error: 'لا توجد امتحانات أو أسئلة معتمدة لهذه المادة' },
        { status: 422 },
      );
    }
    const keptCheckpoints = Object.fromEntries(
      Object.entries(prevQuestions).filter(([id]) => checkpointIds.has(id)),
    );
    const poolPrevEntry = prevEntry && {
      ...prevEntry,
      entityIndex: {
        ...(prevIndex.SUBJECT ? { SUBJECT: prevIndex.SUBJECT } : {}),
        EXAM:     prevIndex.EXAM || {},
        QUESTION: Object.fromEntries(Object.entries(prevQuestions).filter(([id]) => !checkpointIds.has(id))),
      },
    };

    const subjectExport   = subjectExportOf(subject);
    const questionsExport = questions.map(questionExport);
    const examsExport     = exams.map(examExport);
    const snapshot = {
      subject, subjectExport,
      questions, questionsExport,
      exams, examsExport,
    };
    const stats = { questions: questions.length, exams: exams.length, omitted: leftOut };

    if (dryRun) {
      const delta = previewDelta({ subjectId, snapshot, prevEntry: poolPrevEntry });
      return NextResponse.json({
        ok: true, dryRun: true, scope: 'pool', subjectId,
        contentVersion: prevVersion, lastPublishedAt: prevEntry?.updatedAt || null,
        delta, stats,
      });
    }

    const { entityIndex: poolIndex, patches: poolPatches, deletedByType, stats: deltaStats } =
      await buildAndUploadDelta({ subjectId, exportVersion: '1.0', snapshot, prevEntry: poolPrevEntry });

    if (deltaStats.bundlesUploaded === 0 && deltaStats.deletedEntities === 0) {
      return NextResponse.json({
        ok: true, scope: 'pool', subjectId, contentVersion: prevVersion, noChange: true,
        delta: { bundlesUploaded: 0, changedEntities: 0, deletedEntities: 0 }, stats,
      });
    }

    // The previous full export, unless it is missing or stale. A subject whose
    // lessons were published needs it: a pool-only baseline would leave new
    // devices without the lessons.
    const prevHasLessons = Object.keys(prevIndex.LESSON || {}).length > 0;
    let base = null;
    if (prevEntry?.legacyDownloadUrl && prevEntry.fullExportVersion === prevVersion) {
      const res = await fetch(prevEntry.legacyDownloadUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`تعذّر تحميل التصدير الكامل السابق (${res.status})`);
      base = await res.json();
    } else if (prevHasLessons) {
      return NextResponse.json(
        { ok: false, error: 'التصدير الكامل للمادة قديم — انشر الدروس أولاً ثم أعد نشر الامتحانات والأسئلة' },
        { status: 409 },
      );
    }

    const fullExport = base
      ? {
          ...base,
          exportedAt: new Date().toISOString(),
          subject:    subjectExport,
          questions:  [...(base.questions || []).filter((q) => q.isCheckpoint), ...questionsExport],
          exams:      examsExport,
        }
      : {
          version: '1.0', exportedAt: new Date().toISOString(),
          subject: subjectExport, questions: questionsExport, exams: examsExport,
        };

    const { major, patch } = parseVersion(prevVersion);
    const contentVersion = prevEntry ? `${major}.${patch + 1}` : '1.0';
    const publishedAt = new Date().toISOString();
    const full = await uploadFullExport(subjectId, fullExport);

    // Every type the pool does not own keeps its index and its bundles.
    const entityIndex = {
      ...prevIndex,
      ...(poolIndex.SUBJECT ? { SUBJECT: poolIndex.SUBJECT } : {}),
      EXAM:     poolIndex.EXAM || {},
      QUESTION: { ...keptCheckpoints, ...(poolIndex.QUESTION || {}) },
    };
    const patches = [
      ...(prevEntry?.patches || []).filter((p) => !POOL_TYPES.includes(p.entityType) && p.entityType !== 'SUBJECT'),
      ...poolPatches,
    ];

    await upsertDeltaSubjectEntry({
      subjectId,
      contentVersion,
      updatedAt:             publishedAt,
      enabled:               prevEntry?.enabled ?? true,
      minAppVersion:         prevEntry?.minAppVersion || '1.0',
      entityIndex,
      patches,
      approvedLessonsCount:  prevEntry?.approvedLessonsCount  ?? 0,
      approvedSectionsCount: prevEntry?.approvedSectionsCount ?? 0,
      approvedBlocksCount:   prevEntry?.approvedBlocksCount   ?? 0,
      legacyDownloadUrl:     full.downloadUrl,
      legacySha256:          full.sha256,
      legacySize:            full.size,
      fullExportVersion:     contentVersion,
    });

    return NextResponse.json({
      ok: true, scope: 'pool', subjectId, contentVersion, publishedAt,
      delta: {
        bundlesUploaded: deltaStats.bundlesUploaded,
        changedEntities: deltaStats.changedEntities,
        deletedEntities: deltaStats.deletedEntities,
        deletedByType,
      },
      stats,
    });
  } catch (e) {
    console.error('[publishPool]', e);
    return NextResponse.json({ ok: false, error: e.message || 'خطأ في الخادم' }, { status: 500 });
  }
}
