import { requireSubjectAccess, ok, err } from '@/lib/api/guard';
import { connectDB } from '@/lib/db';
import { Subject } from '@/lib/models/Subject';
import { Unit } from '@/lib/models/Unit';
import { Lesson } from '@/lib/models/Lesson';
import { Section } from '@/lib/models/Section';
import { Block } from '@/lib/models/Block';
import { Concept } from '@/lib/models/Concept';
import { Tag } from '@/lib/models/Tag';
import { FeedItem } from '@/lib/models/FeedItem';
import { Question } from '@/lib/models/Question';
import { Exam } from '@/lib/models/Exam';
import { Piece } from '@/lib/models/Piece';
import { blockMetadataForApp, pieceLessons, pieceForApp, blockGoesToApp, blockTypeForApp, blockContentForApp, questionGoesToApp, questionForApp } from '@/lib/appExport';
import { getManifest } from '@/lib/FirebaseAdmin';
import { appCredits } from '@/lib/credits';
import { getMathNotation, getSubjectPath } from '@/shared/curriculum';

// GET /api/export?subjectId=PHYSICS[&includeAll=true]
//
// Returns the full BasheerExportData JSON for a subject.
// By default: only approved content.
// includeAll=true: includes drafts too (for preview/dev purposes - admin only).
//
// This endpoint now mirrors publish semantics:
// - lessons/concepts/feed/questions/exams/tags follow status filtering
// - sections/blocks are approved by association and exclude only archived docs
//
export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const subjectId = params.get('subjectId');
    const includeAll = params.get('includeAll') === 'true';

    if (!subjectId) return err('subjectId مطلوب');

    const user = await requireSubjectAccess(subjectId);
    const canIncludeAll = includeAll && user.role === 'admin';

    await connectDB();

    const contentStatusFilter = canIncludeAll ? {} : { status: 'approved' };
    const manifest = await getManifest().catch(() => null);
    const manifestEntry = (manifest?.subjects || []).find((entry) => entry.id === subjectId) || null;

    const [
      subject,
      units,
      lessons,
      sections,
      blocks,
      concepts,
      tags,
      feedItems,
      questions,
      exams,
      pieces,
    ] = await Promise.all([
      Subject.findOne({ subjectId }).lean(),
      Unit.find({ subjectId }).sort({ order: 1 }).lean(),
      Lesson.find({ subjectId, ...contentStatusFilter }).sort({ order: 1 }).lean(),
      Section.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1 }).lean(),
      Block.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1 }).lean(),
      Concept.find({ subjectId, ...contentStatusFilter }).lean(),
      Tag.find({ subjectId, ...contentStatusFilter }).lean(),
      FeedItem.find({ subjectId, ...contentStatusFilter }).sort({ order: 1 }).lean(),
      Question.find(
        canIncludeAll
          ? { subjectId }
          : { subjectId, $or: [{ status: 'approved' }, { isCheckpoint: true }] }
      ).lean(),
      Exam.find({ subjectId, ...contentStatusFilter }).lean(),
      Piece.find({ subjectId, status: { $ne: 'archived' } }).sort({ order: 1, createdAt: 1 }).lean(),
    ]);

    if (!subject) {
      const remoteData = await loadRemoteSubjectExport(manifestEntry?.legacyDownloadUrl || manifestEntry?.downloadUrl);
      if (remoteData) return ok(remoteData, { origin: 'remote' });
      return err('المادة غير موجودة في قاعدة البيانات', 404);
    }

    const approvedLessonIds = new Set(lessons.map((lesson) => lesson.contentId));
    // Who made each lesson, as the published file names them (lib/credits.js).
    const creditsByLesson = await appCredits([...approvedLessonIds]);

    const scopedSections = sections.filter((section) => {
      if (canIncludeAll) return true;
      return approvedLessonIds.has(section.lessonContentId);
    });

    const scopedSectionIds = new Set(scopedSections.map((section) => section.contentId));
    const scopedBlocks = blocks.filter((block) => (
      scopedSectionIds.has(block.sectionContentId) && blockGoesToApp(block.type, block.content)
    ));
    // Marker questions in the app's terms, as in the published file (lib/appExport.js).
    const scopedQuestions = questions.filter((question) => (
      (canIncludeAll ||
        question.status === 'approved' ||
        (question.isCheckpoint && scopedSectionIds.has(question.sectionContentId)))
      && questionGoesToApp(question)
    ));

    const lessonOfPiece = pieceLessons({ units, lessons, sections: scopedSections, blocks: scopedBlocks });
    const piecesExport = pieces.map((p) => pieceForApp(p, lessonOfPiece.get(p.contentId)));

    const blocksBySection = scopedBlocks.reduce((acc, block) => {
      if (!acc[block.sectionContentId]) acc[block.sectionContentId] = [];
      acc[block.sectionContentId].push(block);
      return acc;
    }, {});

    const sectionsByLesson = scopedSections.reduce((acc, section) => {
      if (!acc[section.lessonContentId]) acc[section.lessonContentId] = [];
      acc[section.lessonContentId].push(section);
      return acc;
    }, {});

    const lessonsByUnit = lessons.reduce((acc, lesson) => {
      if (!acc[lesson.unitContentId]) acc[lesson.unitContentId] = [];
      acc[lesson.unitContentId].push(lesson);
      return acc;
    }, {});

    const exportData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      subject: {
        id: subject.subjectId,
        nameAr: subject.nameAr,
        nameEn: subject.nameEn || null,
        path: getSubjectPath(subject),
        isMajor: subject.isMajor || false,
        order: subject.order || 0,
        colorHex: subject.colorHex || null,
        mathNotation: getMathNotation(subject),
      },
      tags: tags.map((tag) => ({
        id: tag.contentId,
        nameAr: tag.nameAr,
        nameEn: tag.nameEn || null,
        status: tag.status || 'draft',
      })),
      concepts: concepts.map((concept) => ({
        id: concept.contentId,
        subjectId: concept.subjectId,
        type: concept.type,
        titleAr: concept.titleAr,
        titleEn: concept.titleEn || null,
        definition: concept.definition || '',
        shortDefinition: concept.shortDefinition || null,
        formula: concept.formula || null,
        imageUrl: concept.imageUrl || null,
        difficulty: concept.difficulty || 1,
        extraData: coerceMixedToString(concept.extraData),
        tagIds: concept.tagIds || [],
        status: concept.status || 'draft',
      })),
      units: units.map((unit) => ({
        id: unit.contentId,
        title: unit.title,
        order: unit.order,
        description: unit.description || null,
        bookId: unit.bookId || null,
        bookTitle: unit.bookTitle || null,
        lessons: (lessonsByUnit[unit.contentId] || []).map((lesson) => ({
          id: lesson.contentId,
          subjectId: lesson.subjectId,
          metadata: lesson.metadata || null,
          title: lesson.title,
          order: lesson.order,
          estimatedMinutes: lesson.estimatedMinutes || 15,
          summary: lesson.summary || null,
          parentLesson: lesson.parentLesson || null,
          variationType: lesson.variationType || null,
          variationNote: lesson.variationNote || null,
          groupId: lesson.groupId || null,
          groupTitle: lesson.groupTitle || null,
          groupMetadata: lesson.groupMetadata || null,
          credits: creditsByLesson.get(lesson.contentId) || null,
          status: lesson.status || 'draft',
          sections: (sectionsByLesson[lesson.contentId] || []).map((section) => ({
            id: section.contentId,
            title: section.title,
            order: section.order,
            partIndex: section.partIndex ?? 0,
            learningType: section.learningType || 'UNDERSTANDING', kind: section.kind || 'GENERAL',
            conceptIds: section.conceptIds || [],
            status: section.status || 'draft',
            blocks: (blocksBySection[section.contentId] || []).map((block) => ({
              id: block.contentId,
              type: blockTypeForApp(block.type),
              content: blockContentForApp(block.type, block.content),
              order: block.order,
              conceptRef: block.conceptRef || null,
              caption: block.caption || null,
              metadata:   blockMetadataForApp(block.type, block.metadata),
              mediaPath: block.mediaPath || null,
              status: block.status || 'draft',
            })),
          })),
        })),
      })),
      questions: scopedQuestions.map((question) => questionForApp(question, {
        id: question.contentId,
        subjectId: question.subjectId,
        type: question.type,
        textAr: question.textAr,
        textEn: question.textEn || null,
        correctAnswer: question.correctAnswer,
        options: coerceMixedToString(question.options),
        explanation: question.explanation || null,
        mistakeNote: question.mistakeNote || null,
        optionNotes: question.optionNotes?.some(Boolean) ? question.optionNotes : null,
        acceptedAnswers: question.acceptedAnswers || [],
        imageUrl: question.imageUrl || null,
        tableData: coerceMixedToString(question.tableData),
        difficulty: question.difficulty || 1,
        points: question.points || 1,
        estimatedSeconds: question.estimatedSeconds || 60,
        cognitiveLevel: question.cognitiveLevel || 'RECALL',
        source: question.source || 'ORIGINAL',
        sourceExamId: question.sourceExamContentId || null,
        sourceDetails: question.sourceDetails || null,
        sourceYear: question.sourceYear || null,
        feedEligible: question.feedEligible || false,
        unitId: question.unitContentId || null,
        lessonId: question.lessonContentId || null,
        sectionId: question.sectionContentId || null,
        isCheckpoint: question.isCheckpoint || false,
        conceptIds: question.conceptIds || [],
        markers: question.markers || [],
        status: question.status || 'draft',
      })),
      exams: exams.map((exam) => ({
        id: exam.contentId,
        titleAr: exam.titleAr,
        titleEn: exam.titleEn || null,
        source: exam.source,
        year: exam.year || null,
        schoolName: exam.schoolName || null,
        duration: exam.duration || null,
        totalPoints: exam.totalPoints || null,
        description: exam.description || null,
        examType: exam.examType || null,
        questionIds: exam.questionContentIds || [],
        sectionsJson: coerceMixedToString(exam.sectionsJson),
        status: exam.status || 'draft',
      })),
      feedItems: feedItems.map((item) => ({
        id: item.contentId,
        subjectId: item.subjectId,
        conceptId: item.conceptContentId,
        type: item.type,
        contentAr: item.contentAr || '',
        back: item.back || null,
        contentEn: item.contentEn || null,
        imageUrl: item.imageUrl || null,
        interactionType: item.interactionType || null,
        correctAnswer: item.correctAnswer || null,
        options: coerceMixedToString(item.options),
        explanation: item.explanation || null,
        questionId: item.questionContentId || null,
        priority: item.priority || 1,
        order: item.order || 0,
        lessonId: item.lessonContentId || null,
        unitId: item.unitContentId || null,
        status: item.status || 'draft',
      })),
      ...(piecesExport.length ? { pieces: piecesExport } : {}),
    };

    if (
      !canIncludeAll &&
      (manifestEntry?.legacyDownloadUrl || manifestEntry?.downloadUrl) &&
      lessons.length === 0 &&
      concepts.length === 0 &&
      feedItems.length === 0 &&
      scopedQuestions.length === 0
    ) {
      const remoteData = await loadRemoteSubjectExport(manifestEntry.legacyDownloadUrl || manifestEntry.downloadUrl);
      if (remoteData) return ok(remoteData, { origin: 'remote' });
    }

    return ok(exportData, { origin: 'atlas' });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/export]', e);
    return err('خطأ في الخادم', 500);
  }
}

async function loadRemoteSubjectExport(downloadUrl) {
  if (!downloadUrl) return null;

  try {
    const res = await fetch(downloadUrl, { cache: 'no-store' });
    if (!res.ok) return null;

    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch (e) {
    console.warn('[GET /api/export] remote fallback failed:', e.message);
    return null;
  }
}

function coerceMixedToString(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}
