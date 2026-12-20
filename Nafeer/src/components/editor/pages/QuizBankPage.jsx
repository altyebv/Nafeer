'use client';
import EditorPage from '@/components/editor/layout/EditorPage';
import { useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import { sanitiseMarkers } from '@/lib/markerUtils';
import { emptyQuestion, normaliseQuestion } from '@/lib/questionDraft';
import { withSuggestions } from '@/lib/basheerRules';
import { useGuide } from '@/components/editor/guide/useGuide';

import { Button, TabPanel, Tabs } from '@/components/ui';
import { useLayout } from '@/hooks/useBreakpoint';
import { NOUNS, arCount } from '@/lib/arCount';
import { SUBJECTS_BY_ID, TRACK_CONFIG } from '@/shared/curriculum';
import QuestionsTab from '@/components/editor/quizbank/QuestionsTab';
import ExamsTab from '@/components/editor/quizbank/ExamTab';
import QuestionModal from '@/components/editor/quizbank/QuestionModal';
import ExamModal from '@/components/editor/quizbank/ExamModal';

const emptyExam = () => ({
  titleAr: '',
  titleEn: null,
  source: 'MINISTRY',
  year: null,
  schoolName: null,
  duration: null,
  totalPoints: null,
  description: null,
  examType: null,
  questionIds: [],
});

export default function QuizBankPage({ subjectId, isAdmin = false }) {
  const {
    questions,
    exams,
    concepts,
    units,
    lessons,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    addExam,
    updateExam,
    deleteExam,
    addQuestionToExam,
    removeQuestionFromExam,
    subject,
  } = useDataStore(useShallow((s) => ({
    subject: s.subject,
    questions: s.questions, exams: s.exams, concepts: s.concepts,
    units: s.units, lessons: s.lessons,
    addQuestion: s.addQuestion, updateQuestion: s.updateQuestion, deleteQuestion: s.deleteQuestion,
    addExam: s.addExam, updateExam: s.updateExam, deleteExam: s.deleteExam,
    addQuestionToExam: s.addQuestionToExam, removeQuestionFromExam: s.removeQuestionFromExam,
  })));

  // Checkpoints belong to their lesson: the app asks them only there, never in
  // practice or exams, and they are written on their block in the lesson editor.
  const subjectQuestions = subjectId
    ? questions.filter((q) => q.subjectId === subjectId)
    : questions;
  const visibleQuestions = subjectQuestions.filter((q) => !q.isCheckpoint);
  const checkpointCount = subjectQuestions.length - visibleQuestions.length;

  const visibleConcepts = subjectId
    ? concepts.filter((c) => c.subjectId === subjectId)
    : concepts;

  const visibleExams = subjectId
    ? exams.filter((exam) => !exam.subjectId || exam.subjectId === subjectId)
    : exams;

  const {
    syncQuestion,
    syncExam,
    submitForReview,
    deleteQuestion: atlasDeleteQuestion,
    deleteExam: atlasDeleteExam,
  } = useAtlasSync();

  const [tab, setTab] = useState('questions');
  // The editor sits beside the list where there is room for both.
  const inlineEditor = useLayout().isDesktop;
  const [showQModal, setShowQModal] = useState(false);
  const [showExamModal, setShowExamModal] = useState(false);
  const [editingQId, setEditingQId] = useState(null);
  const [editingExamId, setEditingExamId] = useState(null);
  const [qForm, setQForm] = useState(emptyQuestion);
  const guide = useGuide();
  const [examForm, setExamForm] = useState(emptyExam);

  const isTestSubject = isAdmin || subjectId?.startsWith('TEST_');
  const reviewCount = visibleQuestions.filter((q) => q.atlasStatus === 'review').length;
  const draftCount = visibleQuestions.filter((q) => !q.atlasStatus || q.atlasStatus === 'draft').length;
  const linkedCount = visibleQuestions.filter((q) => q.lessonId).length;

  const openAddQuestion = () => {
    setQForm(emptyQuestion());
    setEditingQId(null);
    setShowQModal(true);
  };

  const openEditQuestion = (q) => {
    setQForm({
      type: q.type,
      textAr: q.textAr,
      textEn: q.textEn || '',
      correctAnswer: q.correctAnswer,
      options: q.options || (q.type === 'MCQ' ? ['', '', '', ''] : null),
      explanation: q.explanation || '',
      mistakeNote: q.mistakeNote || '',
      optionNotes: q.optionNotes || [],
      acceptedAnswers: q.acceptedAnswers || [],
      imageUrl: q.imageUrl || '',
      tableData: q.tableData || null,
      difficulty: q.difficulty || 1,
      points: q.points || 1,
      estimatedSeconds: q.estimatedSeconds || 60,
      cognitiveLevel: q.cognitiveLevel || 'RECALL',
      source: q.source || 'ORIGINAL',
      sourceExamId: q.sourceExamId || null,
      sourceDetails: q.sourceDetails || null,
      sourceYear: q.sourceYear || null,
      feedEligible: q.feedEligible || false,
      chosen: q.chosen,
      unitId: q.unitId || null,
      lessonId: q.lessonId || null,
      sectionId: q.sectionId || null,
      isCheckpoint: q.isCheckpoint || false,
      conceptIds: q.conceptIds || [],
      markers: sanitiseMarkers(q.markers),
      markerMode: q.markerMode || null,
      image: q.image || null,
    });
    setEditingQId(q.id);
    setShowQModal(true);
  };

  const handleSaveQuestion = () => {
    const cleanQuestion = normaliseQuestion(qForm);
    if (!cleanQuestion.textAr || !cleanQuestion.correctAnswer || (!cleanQuestion.lessonId && !isTestSubject)) return;
    const saveForm = guide.on ? withSuggestions(cleanQuestion) : cleanQuestion;

    if (editingQId) {
      updateQuestion(editingQId, saveForm);
      if (subjectId) syncQuestion(editingQId, subjectId).catch(() => {});
    } else {
      const newId = `q_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      addQuestion({ ...saveForm, id: newId, subjectId: subjectId || undefined });
      if (subjectId) syncQuestion(newId, subjectId).catch(() => {});
    }
    setShowQModal(false);
  };

  const handleDeleteQuestion = (questionId) => {
    deleteQuestion(questionId);
    if (subjectId) atlasDeleteQuestion(questionId);
  };

  const handleSubmitForReview = (questionId) => {
    submitForReview(questionId, 'question').catch(() => {});
  };

  const openAddExam = () => {
    setExamForm(emptyExam());
    setEditingExamId(null);
    setShowExamModal(true);
  };

  const openEditExam = (exam) => {
    setExamForm({ ...exam, questionIds: exam.questionIds || [] });
    setEditingExamId(exam.id);
    setShowExamModal(true);
  };

  const handleSaveExam = () => {
    if (!examForm.titleAr.trim()) return;
    if (editingExamId) {
      updateExam(editingExamId, examForm);
      if (subjectId) syncExam(editingExamId, subjectId).catch(() => {});
    } else {
      const newId = `exam_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      addExam({ ...examForm, id: newId, subjectId: subjectId || undefined });
      if (subjectId) syncExam(newId, subjectId).catch(() => {});
    }
    setShowExamModal(false);
  };

  const handleDeleteExam = (examId) => {
    deleteExam(examId);
    if (subjectId) atlasDeleteExam(examId);
  };

  const catalog = subject ? SUBJECTS_BY_ID[subject.id] : null;
  const track = catalog ? TRACK_CONFIG[catalog.track] : null;
  const editorProps = {
    isOpen: showQModal, onClose: () => setShowQModal(false), editingId: editingQId,
    form: qForm, setForm: setQForm, onSave: handleSaveQuestion,
    concepts: visibleConcepts, units, lessons, isTestSubject, subjectId,
    status: editingQId ? questions.find((q) => q.id === editingQId)?.atlasStatus : null,
    onDelete: handleDeleteQuestion, onSubmitForReview: handleSubmitForReview,
  };

  return (
    <EditorPage width={tab === 'questions' && showQModal && inlineEditor ? 'full' : 'wide'}>
      {/* Plain page header like الدروس (UI pass U3) — was a boxed «مساحة بناء
          الأسئلة» with 10px stat labels. */}
      <header className="flex flex-col gap-4 mb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            {subject && <span className="t-caption text-fg-subtle">{subject.nameAr}{track ? ` · ${track.label}` : ''}</span>}
            <h1 className="t-h1 text-fg-strong">بنك الأسئلة</h1>
            <span className="t-label text-fg-muted">
              {arCount(visibleQuestions.length, NOUNS.question, 'لا أسئلة بعد')} · {linkedCount} مرتبطة بدرس · {draftCount} مسودة
              {reviewCount > 0 && <> · <span className="text-warn">{reviewCount} بانتظار المراجعة</span></>}
            </span>
          </div>
          <Button variant="primary" onClick={tab === 'questions' ? openAddQuestion : openAddExam}>
            {tab === 'questions' ? '+ سؤال جديد' : '+ امتحان جديد'}
          </Button>
        </div>
        <Tabs idBase="quizbank" label="بنك الأسئلة" value={tab} onChange={setTab}
          items={[{ id: 'questions', label: 'الأسئلة', count: visibleQuestions.length }, { id: 'exams', label: 'الامتحانات', count: visibleExams.length }]} />
        {tab === 'questions' && checkpointCount > 0 && (
          <p className="t-caption text-fg-muted">
            {checkpointCount === 1 ? 'نقطة تحقق واحدة لا تظهر هنا' : `${checkpointCount} نقاط تحقق لا تظهر هنا`}:
            {' '}يسألها التطبيق داخل درسها فقط، وتُكتب في مكانها من الدرس.
          </p>
        )}
      </header>

      <TabPanel idBase="quizbank" id="questions" active={tab === 'questions'}>
        <QuestionsTab
          questions={visibleQuestions}
          units={units}
          lessons={lessons}
          selectedId={showQModal ? editingQId : null}
          onEdit={openEditQuestion}
          onAddQuestion={openAddQuestion}
          panel={inlineEditor ? <QuestionModal {...editorProps} inline /> : null}
          panelOpen={inlineEditor && showQModal}
        />
      </TabPanel>

      <TabPanel idBase="quizbank" id="exams" active={tab === 'exams'}>
        <ExamsTab
          exams={visibleExams}
          questions={visibleQuestions}
          onEdit={openEditExam}
          onDelete={handleDeleteExam}
          onAddQuestion={addQuestionToExam}
          onRemoveQuestion={removeQuestionFromExam}
        />
      </TabPanel>

      {!inlineEditor && <QuestionModal {...editorProps} />}

      <ExamModal
        isOpen={showExamModal}
        onClose={() => setShowExamModal(false)}
        editingId={editingExamId}
        form={examForm}
        setForm={setExamForm}
        onSave={handleSaveExam}
      />
    </EditorPage>
  );
}
