'use client';
import { Children, useState, useEffect, useCallback } from 'react';
import { useDataStore }    from '@/store/dataStore';
import { openNotes }       from '@/lib/waiting';
import { noteState, awaitsOwner } from '@/lib/review';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync }    from '@/hooks/useAtlasSync';
import { useSubjectFeedItems } from '@/hooks/useSubjectFeedItems';
import { getLessonStatus, STATUS_CONFIG } from '@/lib/LessonStatus';
import SectionEditor        from '@/components/editor/lesson/SectionEditor';
import LessonQuestionsPanel, { shortType } from '@/components/editor/lesson/LessonQuestionsPanel';
import LessonFeedPanel      from '@/components/editor/lesson/LessonFeedPanel';
import LessonHeader         from '@/components/editor/lesson/LessonHeader';
import LessonPreviewModal, { LessonPhone } from '@/components/editor/lesson/LessonPreviewModal';
import QuestionPhone from '@/components/editor/lesson/QuestionPhone';
import { MathNotationContext } from '@/components/editor/shared/MathNotationContext';
import { getMathNotation }  from '@/shared/curriculum';
import LessonReadiness, { SIXTHS } from '@/components/editor/lesson/LessonReadiness';
import LessonNotesDrawer    from '@/components/editor/lesson/LessonNotesDrawer';
import LessonHistoryDrawer  from '@/components/editor/lesson/LessonHistoryDrawer';
import AskHelpDialog        from '@/components/together/AskHelpDialog';
import LinkVariationModal, { VARIATION_CONFIG } from '@/components/editor/lesson/LinkVariationModal';
import {
  Clock3,
  FileText,
  Link2,
  NotebookPen,
  Smartphone,
  TriangleAlert,
  CloudOff,
  Settings2,
  Upload,
  X,
} from 'lucide-react';

import { useRouter } from 'next/navigation';
import { useEditorStore } from '@/store/editorStore';
import { useSubjectStore } from '@/store/subjectStore';
import { useContentStore } from '@/store/contentStore';
import LessonConflicts from '@/components/editor/lesson/LessonConflicts';
import ReadOnlyLesson, { InterventionBanner } from '@/components/editor/lesson/ReadOnlyLesson';
import { AppealButton } from '@/components/appeals/AppealButton';
import { minutesAgo } from '@/components/editor/lesson/SyncMarks';
import PushNudge from '@/components/editor/layout/PushNudge';
import { useAutosave } from '@/hooks/useAutosave';
import { useSuggestedMinutes } from '@/components/editor/guide/useSuggestedMinutes';
import { useGuide } from '@/components/editor/guide/useGuide';
import FollowYourLesson, { useFirstWalkthrough } from '@/components/editor/guide/FollowYourLesson';
import { lessonLevels } from '@/lib/basheerRules';
import AssistantButton from '@/components/editor/assistant/AssistantButton';
import AssistantPanel from '@/components/editor/assistant/AssistantPanel';
import { SectionGhost } from '@/components/editor/assistant/Drafts';
import { useAddDrafts, useDrafts, useReplyPaste } from '@/components/editor/assistant/useAssistant';
import { useOnline } from '@/hooks/useOnline';
import UndoToast from '@/components/editor/shared/UndoToast';
import EditorPage from '@/components/editor/layout/EditorPage';
import { NAV_BY_ID, lessonHref } from '@/components/editor/layout/nav';
import { Badge, Button, Card as UiCard, Drawer, EmptyState, Field as UiField, IconButton, Input, Segmented, TabPanel, Textarea, cx } from '@/components/ui';
import { NOUNS } from '@/lib/arCount';
import { arCount, changesLabel as changesLabelShort, formatNumber } from '@/lib/format';
import { SECTION_KIND_CONFIG } from '@/shared/constants';
import { rememberLessonOpened } from '@/lib/lessonReadiness';
import { checkpointIssues, sectionWithRecall } from '@/lib/checkpoints';
import { useBlockFocus } from '@/store/blockFocusStore';
import { useWidgetStore } from '@/store/widgetStore';
import SideStage from '@/components/widgets/SideStage';

const SCAFFOLD_TITLE_RE = /^الدرس\s+\d+$/;
// Whether the content tab shows the phone beside it — a per-browser choice.
const LIVE_PREVIEW_KEY = 'nafeer-editor-live-preview';

// Three tabs, opening on the content (UI pass U1, canvas «Lesson editor ·
// proposed»). The old البيانات tab is the «إعدادات الدرس» drawer, its hook and
// next-lesson fields are the «بداية الدرس» / «خاتمة الدرس» cards inside the
// content, and التنويعات is a drawer from the ⋯ menu.
const TABS = [
  { id: 'body',       label: 'المحتوى'   },
  { id: 'questions',  label: 'الأسئلة'   },
  { id: 'feed',       label: 'التغذية'   },
];

const PART_NAMES_AR = ['الأوَّل', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];

// Navigation props are gone: the lesson has its own route, so "back" and
// "next lesson" are real URL moves and unitId is derived from the lesson
// rather than carried alongside it. Sync state is read from editorStore.
export default function LessonEditorPage({
  lessonId, subjectId, currentUser,
  // Optional navigation overrides. The contributor editor leaves these unset
  // and gets router navigation. The admin dashboard embeds this component
  // inside its own switch-based workspace (AdminEditorWorkspace) and passes
  // its own handlers — without them, "back" would push the contributor route
  // and eject an admin out of the dashboard entirely.
  onBack, onNavigateLesson, onOpenGlobal,
}) {
  const router = useRouter();
  const {
    units, lessons, sections, blocks, questions, feedItems, concepts,
    updateLesson, addSection,
  } = useDataStore(useShallow((s) => ({
    units: s.units, lessons: s.lessons, sections: s.sections, blocks: s.blocks,
    questions: s.questions, feedItems: s.feedItems, concepts: s.concepts,
    updateLesson: s.updateLesson, addSection: s.addSection,
  })));
  const { syncAll, submitForReview, approveAndSync } = useAtlasSync();
  const guide = useGuide();
  const isSyncing  = useEditorStore((s) => s.isSyncing);
  const syncError  = useEditorStore((s) => s.syncError);
  const lastSynced = useEditorStore((s) => s.lastSynced);

  const [activeTab,     setActiveTab]     = useState('body');
  const [showSettings,  setShowSettings]  = useState(false);
  const [showVariations, setShowVariations] = useState(false);
  const [askingHelp, setAskingHelp] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(false);
  // Sent for review: the moment to offer push (docs/notifications.md N3).
  const [sentOnce, setSentOnce] = useState(false);
  const [approveSuccess, setApproveSuccess] = useState(false);
  const [showPreview,   setShowPreview]   = useState(false);
  const [showNotes,        setShowNotes]        = useState(false);
  const [showHistory,      setShowHistory]      = useState(false);
  const [showLinkVariation, setShowLinkVariation] = useState(false);
  const [notesCount,       setNotesCount]       = useState(0);
  const [variations,       setVariations]       = useState([]);
  // Attribution data fetched from the lesson GET response (populated server-side)
  const [attribution,      setAttribution]      = useState(null);
  // Someone else who opened this lesson in the last half hour (lesson GET).
  const [openedBy,         setOpenedBy]         = useState(null);
  // The reviewer's comments from the latest return (lesson GET — no request
  // of their own), and the one being marked handled right now.
  const [reviewComments,   setReviewComments]   = useState([]);
  // The reviewer's questions «اسأله عنها» (docs/review-conversation.md R5):
  // answered here whatever the lesson's status; they never block a resend.
  const [reviewQuestions,  setReviewQuestions]  = useState([]);
  const [resolvingId,      setResolvingId]      = useState(null);
  const [showReadiness,    setShowReadiness]    = useState(false);
  // What this viewer may do (lesson GET, docs/team-leads.md L4): anyone but
  // the owner reads; a lead may open an intervention to edit.
  const [access,           setAccess]           = useState(null);
  // The lesson GET: 'loading' until it answers, then 'found', 'missing' (404)
  // or 'failed' (offline — the local copy is edited as before).
  const [lessonLoad,       setLessonLoad]       = useState('loading');
  const online = useOnline();
  // The phone beside the content tab (xl and up). Remembered in the browser;
  // below xl the same button opens the preview modal instead.
  const [livePreview,      setLivePreview]      = useState(false);
  const [focusSectionId,   setFocusSectionId]   = useState(null);
  useEffect(() => {
    try { setLivePreview(localStorage.getItem(LIVE_PREVIEW_KEY) === '1'); } catch { /* storage blocked */ }
  }, []);
  // The home screen links here with ?notes=1 to open the comments, and with
  // ?review=1 (a returned lesson) to open the reviewer's notes.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('notes') === '1') setShowNotes(true);
    if (q.get('review') === '1') setShowReadiness(true);
  }, [lessonId]);
  // Feeds the lessons list's «تابع من حيث توقفت» strip — browser only.
  useEffect(() => { if (lessonId) rememberLessonOpened(lessonId); }, [lessonId]);
  // One block open at a time (store/blockFocusStore.js); leaving the lesson
  // closes it, so the next lesson opens its own first empty block.
  useEffect(() => () => useBlockFocus.getState().reset(), [lessonId]);
  const toggleLivePreview = () => {
    if (!window.matchMedia('(min-width: 1280px)').matches) { setShowPreview(true); return; }
    setLivePreview((on) => {
      try { localStorage.setItem(LIVE_PREVIEW_KEY, on ? '0' : '1'); } catch { /* storage blocked */ }
      return !on;
    });
  };
  // The phone follows the content tab's outline, or the question picked on the questions tab.
  const showPhone = livePreview && (activeTab === 'body' || activeTab === 'questions');
  // A widget block open on the content tab takes the side column (C5).
  const widgetOpen = useWidgetStore((s) => !!s.stage) && activeTab === 'body';
  const [pickedQuestionId, setPickedQuestionId] = useState(null);

  const lesson         = lessons.find((l) => l.id === lessonId);
  // unitId used to arrive as a prop alongside lessonId; with a single-segment
  // route it is simply the lesson's own unit.
  const unitId         = lesson?.unitId ?? null;
  const unit           = units.find((u) => u.id === unitId);

  const goBack     = onBack           ?? (() => router.push('/editor/lessons'));
  const goToLesson = onNavigateLesson ?? ((id) => router.push(lessonHref(id)));
  const openGlobal = onOpenGlobal     ?? ((page) => router.push(NAV_BY_ID[page]?.href ?? '/editor'));

  // One request per lesson open: attribution, notes count, variations — and
  // the lesson's saved content, merged into the local cache so this editor
  // works on what is in Atlas rather than on whatever this browser last had.
  // Unsaved local edits are kept (lib/editorSync.js).
  useEffect(() => {
    if (!lessonId) return;
    setLessonLoad('loading');
    fetch(`/api/content/lessons/${lessonId}`)
      .then(async (r) => {
        const res = await r.json().catch(() => ({}));
        setLessonLoad(res.ok ? 'found' : r.status === 404 ? 'missing' : 'failed');
        return res;
      })
      .then((res) => {
        if (res.ok) {
          setAttribution(res.data.attribution || null);
          setNotesCount(res.data.notesCount ?? 0);
          setVariations(res.data.variations  || []);
          setOpenedBy(res.data.recentlyOpenedBy || null);
          setAccess(res.data.access || null);
          useWidgetStore.getState().setRequests(res.data.widgetRequests || []);
          const round = res.data.reviewState?.round || 0;
          setReviewComments(round
            ? (res.data.notes || []).filter((n) => n.noteType === 'review_feedback' && (n.round ?? 0) === round)
            : []);
          setReviewQuestions((res.data.notes || []).filter((n) => n.noteType === 'message' && (n.authorRole === 'lead' || n.authorRole === 'admin')));
          useSubjectStore.getState().mergeServerLessonMeta(res.data);
          useContentStore.getState().mergeServerLesson(lessonId, res.data.sections || []);
        }
      })
      .catch(() => setLessonLoad('failed'));
    return () => setOpenedBy(null);
  }, [lessonId]);

  // Read-only viewers have nothing to save — and every save would be refused.
  useAutosave(access?.canEdit === false ? null : lessonId, subjectId, syncAll);
  // The feed tab shows this lesson's cards, which the subject load doesn't bring.
  useSubjectFeedItems(subjectId);

  const lessonSections = sections.filter((s) => s.lessonId === lessonId).sort((a, b) => a.order - b.order);
  const sectionIds     = lessonSections.map((s) => s.id);
  const lessonBlocks   = blocks.filter((b) => sectionIds.includes(b.sectionId));
  const minutes        = useSuggestedMinutes(lesson, lessonBlocks, updateLesson,
    { editable: access?.canEdit !== false, loaded: lessonLoad === 'found' && !!lesson });
  // «تابع درسك», once, at a member's first lesson (G5).
  const walkthrough = useFirstWalkthrough(guide.on && currentUser?.role !== 'admin'
    && lessonLoad === 'found' && access?.canEdit !== false && !lesson?.reviewState?.returned);
  // «مع مساعدك»: a tagged reply pasted anywhere in the lesson becomes drafts,
  // and the tab they landed on opens.
  const showPlace = useCallback((place) => setActiveTab(place === 'questions' ? 'questions' : place === 'feed' ? 'feed' : 'body'), []);
  useReplyPaste(lessonId, guide.on && lessonLoad !== 'loading' && !!lesson && access?.canEdit !== false, showPlace);
  const questionDrafts = useDrafts(lessonId, 'questions');
  // Unsaved work, from the `_dirty` marks the stores keep — no request.
  const contentUnsaved = lessonSections.filter((s) => s._dirty).length + lessonBlocks.filter((b) => b._dirty).length;
  const unsavedCount   = contentUnsaved + (lesson?._dirty ? 1 : 0);
  const lessonConceptIds = [...new Set(lessonSections.flatMap((s) => s.conceptIds || []))];
  const lessonQuestions  = questions.filter((q) => q.lessonId === lessonId);
  const lessonFeedItems  = feedItems.filter((f) => f.lessonId === lessonId);
  const status    = lesson ? getLessonStatus(lessonId, sections, blocks, lesson) : 'empty';
  const statusCfg = STATUS_CONFIG[status];

  const sortedUnits = [...units].sort((a, b) => a.order - b.order);
  const allLessons  = sortedUnits.flatMap((u) =>
    lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order).map((l) => ({ ...l, _unitId: u.id }))
  );
  const globalIndex = allLessons.findIndex((l) => l.id === lessonId);
  const prevLesson  = globalIndex > 0 ? allLessons[globalIndex - 1] : null;
  const nextLesson  = globalIndex < allLessons.length - 1 ? allLessons[globalIndex + 1] : null;
  const unitLessons = lessons.filter((l) => l.unitId === unitId).sort((a, b) => a.order - b.order);
  const lessonIndex = unitLessons.findIndex((l) => l.id === lessonId);

  // The readiness checks, each naming the tab that fixes it, so the panel can
  // take the author there. With the guide on the summary is out (Basheer does
  // not show it) and the panel adds what each gap costs the student (G3).
  const checklist = lesson ? [
    { id: 'title',    tab: 'meta',      label: 'عنوان حقيقي',          done: !!lesson.title?.trim() && !SCAFFOLD_TITLE_RE.test(lesson.title.trim()) },
    { id: 'summary',  tab: 'meta',      label: 'ملخص',                 done: !!lesson.summary?.trim()   },
    { id: 'sections', tab: 'body',      label: 'قسم واحد على الأقل',   done: lessonSections.length > 0  },
    { id: 'content',  tab: 'body',      label: 'محتوى في الأقسام',     done: lessonBlocks.length > 0    },
    { id: 'questions',tab: 'questions', label: 'سؤال واحد على الأقل',  done: lessonQuestions.length > 0 },
    { id: 'feed',     tab: 'feed',      label: 'بطاقة تغذية واحدة',    done: lessonFeedItems.length > 0 },
  ].filter((c) => !(guide.on && c.id === 'summary')) : [];
  const completedChecks = checklist.filter((c) => c.done).length;
  const levels = guide.on && lesson
    ? lessonLevels(lesson, { sections: lessonSections, blocks: lessonBlocks, questions, feedItems, concepts })
    : null;
  // What sending would take to the reviewer as it is. «أذكى لو أضفت» does not count.
  const missing = [...checklist.filter((c) => !c.done), ...(levels ? [...levels.broken, ...levels.unseen] : [])];
  // Sections holding something the student won't see, for the outline's dots.
  const flags = {};
  (levels?.unseen || []).forEach((r) => { if (r.sectionId) (flags[r.sectionId] ||= []).push(r.label); });

  const tabDone = (id) => {
    const done = (check) => !!checklist.find((c) => c.id === check)?.done;
    if (id === 'body')      return done('sections') && done('content');
    if (id === 'questions') return done('questions');
    if (id === 'feed')      return done('feed');
    return false;
  };

  const tabCount = {
    body:       lessonSections.length,
    questions:  lessonQuestions.length,
    feed:       lessonFeedItems.length,
  };
  const tabItems = TABS.map((t) => ({
    ...t,
    count: tabCount[t.id] || undefined,   // no "0" badge on every empty tab
    done:  tabDone(t.id) && t.id !== activeTab,
    // The start/end cards write lesson fields, so the content tab carries
    // the lesson's own unsaved mark too.
    dirty: t.id === 'body' && (contentUnsaved > 0 || !!lesson?._dirty),
  }));

  // One save state for the header pill, from what editorStore already tracks.
  // Offline first: a failed save while disconnected is not an error to fix,
  // it is work waiting for the connection (kept in local storage meanwhile).
  const saveState =
    !online          ? 'offline' :
    syncError        ? 'error'  :
    isSyncing        ? 'saving' :
    unsavedCount > 0 ? 'dirty'  :
    lastSynced       ? 'saved'  : 'idle';

  // Save now — the SaveStatus pill's retry. Autosave does the rest; errors and
  // conflicts surface in the pill and in LessonConflicts.
  const handleSave = async () => {
    if (!subjectId) return;
    try { await syncAll(lessonId, subjectId); } catch { /* shown by SaveStatus */ }
  };
  // «سمِّ هذه النسخة» in the history drawer: a save tagged with that label.
  const nameVersion = (label) => syncAll(lessonId, subjectId, { versionLabel: label });

  // Open a tab and, when given a section or block id, scroll it into view —
  // used by "go to conflict", the readiness checks and the review comments.
  // 'meta' (title, summary) is the settings drawer now.
  // `focus`: put the cursor in the field too, so its «ليه؟» line shows.
  const jumpTo = (tab, contentId = null, focus = false) => {
    setShowReadiness(false);
    if (tab === 'meta') { setShowSettings(true); return; }
    setActiveTab(tab);
    if (!contentId) return;
    setTimeout(() => {
      const block = blocks.find((b) => b.id === contentId);
      const el = document.querySelector(`[data-sync-id="${CSS.escape(contentId)}"]`)
        ?? (block && document.querySelector(`[data-sync-id="${CSS.escape(block.sectionId)}"]`));
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!focus || !el) return;
      const field = 'button[data-guide-focus], textarea, input, select';
      const target = el.matches(field) ? el : el.querySelector(field);
      target?.focus({ preventScroll: true });
      if (target?.getAttribute('aria-expanded') === 'false') target.click();
    }, 60);
  };
  const revealConflict = (contentId) => jumpTo('body', contentId);

  // Mark a reviewer's comment fixed (or not). Optimistic; one request.
  const resolveComment = async (noteId, fixed) => {
    const before = reviewComments;
    setResolvingId(noteId);
    setReviewComments((list) => list.map((c) => (c._id === noteId
      ? { ...c, state: fixed ? 'fixed' : 'open', stateAt: new Date().toISOString(), stateByName: currentUser?.name || '' }
      : c)));
    try {
      const res = await fetch(`/api/content/lessons/${lessonId}/notes/${noteId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: fixed ? 'fix' : 'unfix' }),
      });
      if (!res.ok) throw new Error();
      // The home screen's list reads the open comments from the store.
      const rest = (lesson?.comments || []).filter((c) => c.id !== noteId);
      const note = before.find((c) => c._id === noteId);
      useSubjectStore.getState().updateLesson(lessonId, {
        comments: fixed || !note ? rest : [...rest, ...openNotes([{ ...note, state: 'open' }])],
      });
    } catch {
      setReviewComments(before);
    } finally {
      setResolvingId(null);
    }
  };
  // Answer a reviewer's comment without fixing it (docs/review-conversation.md
  // R2): the note stays open, and the reviewer sees the answer in the thread.
  const replyComment = async (noteId, text) => {
    const res = await fetch(`/api/content/lessons/${lessonId}/notes/${noteId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reply', text }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر إرسال الرد');
    setReviewComments((list) => list.map((c) => (c._id === noteId ? { ...c, replies: json.data.replies } : c)));
    setReviewQuestions((list) => list.map((c) => (c._id === noteId ? { ...c, replies: json.data.replies } : c)));
  };
  const returned = !!lesson?.reviewState?.returned;
  // A comment raised to the founder and not yet settled is theirs, and doesn't
  // hold up the resend (lib/review.js awaitsOwner): it stays listed, not counted.
  const openList = returned ? reviewComments.filter((c) => noteState(c) === 'open' && !awaitsOwner(c)) : [];
  const openComments = openList.length;
  // Questions «اسأله عنها» whose last word is still the reviewer's.
  const unansweredQuestions = reviewQuestions.filter((q) => q.replies?.at(-1)?.authorRole !== 'contributor').length;
  // Open notes the author answered last: waiting on the reviewer, not on them.
  const awaitingReviewer = openList.filter((c) => c.replies?.at(-1)?.authorRole === 'contributor').length;
  const reviewerName = lesson?.reviewState?.returnedByName;

  const handleSubmitForReview = async () => {
    if (!subjectId) return;
    try {
      await syncAll(lessonId, subjectId);
      if (!(await submitForReview(lessonId, 'lesson'))) return;   // SaveStatus shows why
      setReviewSuccess(true);
      setSentOnce(true);
      setTimeout(() => setReviewSuccess(false), 3500);
    } catch { /* SaveStatus shows it */ }
  };

  const handleApprove = async () => {
    if (!subjectId) return;
    try {
      await approveAndSync(lessonId, subjectId);
      setApproveSuccess(true);
      setTimeout(() => setApproveSuccess(false), 3500);
    } catch { /* SyncBar handles it */ }
  };

  const patchMeta = (patch) =>
    updateLesson(lesson.id, { metadata: { ...(lesson.metadata || {}), ...patch } });

  // ── Variation handlers ───────────────────────────────────────────────────
  // These write the target lesson directly, so its local copy follows the
  // version they produced — otherwise its next save would be refused as stale.
  // The variation fields are written here, so they don't leave the target
  // dirty unless it already had unsaved edits of its own.
  const wasDirty = (id) => !!useSubjectStore.getState().lessons.find((l) => l.id === id)?._dirty;
  const followVersion = async (res, dirty) => {
    const json = await res.json().catch(() => null);
    if (json?.ok) useSubjectStore.getState().followLessonVersion(json.data, dirty);
  };

  const handleLinkVariation = async (targetLessonId, variationType, variationNote) => {
    // Optimistic local update — before the write, so the version it produces
    // is the one the lesson ends up based on.
    const dirty = wasDirty(targetLessonId);
    updateLesson(targetLessonId, { parentLesson: lessonId, variationType, variationNote });
    await followVersion(await fetch(`/api/content/lessons/${targetLessonId}`, {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ parentLesson: lessonId, variationType, variationNote }),
    }), dirty);
    // Re-fetch variations list for this lesson
    const res  = await fetch(`/api/content/lessons/${lessonId}`);
    const json = await res.json();
    if (json.ok) setVariations(json.data.variations || []);
  };

  const handleUnlinkVariation = async (targetLessonId) => {
    const dirty = wasDirty(targetLessonId);
    updateLesson(targetLessonId, { parentLesson: null, variationType: null, variationNote: null });
    await followVersion(await fetch(`/api/content/lessons/${targetLessonId}`, {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ parentLesson: null, variationType: null, variationNote: null }),
    }), dirty);
    setVariations((v) => v.filter((x) => x.contentId !== targetLessonId));
  };

  const handleAddSection = (targetPartIndex) => {
    const maxOrder = lessonSections.reduce((m, s) => Math.max(m, s.order), 0);
    const partIdx  = targetPartIndex ?? Math.max(...lessonSections.map(s => s.partIndex ?? 0), 0);
    addSection({ lessonId, title: `قسم ${lessonSections.length + 1}`, order: maxOrder + 1, conceptIds: [], learningType: 'UNDERSTANDING', partIndex: partIdx });
  };

  const handleAddNewPart = () => {
    const maxPart  = lessonSections.reduce((m, s) => Math.max(m, s.partIndex ?? 0), -1);
    const maxOrder = lessonSections.reduce((m, s) => Math.max(m, s.order), 0);
    addSection({ lessonId, title: 'قسم جديد', order: maxOrder + 1, conceptIds: [], learningType: 'UNDERSTANDING', partIndex: maxPart + 1 });
  };

  // Until the lesson GET answers we know neither whether it exists nor whether
  // this viewer may edit it: show that it is opening, not «not found», and
  // never the editable view to someone who will only be allowed to read.
  if (lessonLoad === 'loading' || (!lesson && lessonLoad === 'found')) {
    return (
      <div role="status" aria-live="polite" className="m-6 flex flex-col gap-3">
        <span className="t-label text-fg-subtle">جارٍ فتح الدرس…</span>
        <span aria-hidden="true" className="h-8 w-2/3 rounded-control bg-sunken animate-pulse" />
        <span aria-hidden="true" className="h-40 w-full rounded-card bg-sunken animate-pulse" />
      </div>
    );
  }

  if (!lesson) return (
    <EmptyState
      icon={NotebookPen}
      title="الدرس غير موجود"
      description="ربما حُذف أو نُقل إلى وحدة أخرى."
      action={<Button variant="primary" onClick={goBack}>العودة إلى الدروس</Button>}
      className="m-6"
    />
  );

  // Not the owner, and no intervention open: read it as the student will.
  if (access && !access.canEdit) {
    return (
      <MathNotationContext.Provider value={getMathNotation(subjectId)}>
        <ReadOnlyLesson
          lesson={lesson} unit={unit} access={access}
          sections={lessonSections} blocks={lessonBlocks} questions={lessonQuestions}
          lessonId={lessonId} currentUser={currentUser} onBack={goBack}
        />
      </MathNotationContext.Provider>
    );
  }

  const readinessPanel = (
    <LessonReadiness
      lesson={lesson} reviewState={lesson.reviewState} comments={reviewComments}
      onResolve={resolveComment} resolvingId={resolvingId} onReply={replyComment} questions={reviewQuestions}
      checks={checklist} levels={levels} onJump={jumpTo}
      attribution={attribution} lessonIndex={lessonIndex} unitLessonCount={unitLessons.length}
      prevLesson={prevLesson} nextLesson={nextLesson} onNavigateLesson={goToLesson}
    />
  );

  return (
    // Every formula on this page — editors, previews, inline — follows the subject.
    <MathNotationContext.Provider value={getMathNotation(subjectId)}>
    <EditorPage width="full" bleed className="flex min-h-[100dvh] flex-col">

      <LessonHeader
        lesson={lesson} unit={unit} lessonIndex={lessonIndex} unitLessonCount={unitLessons.length}
        isAdmin={currentUser?.role === 'admin'}
        saveState={saveState} savedAt={lastSynced} unsavedCount={unsavedCount}
        syncError={syncError} isSyncing={isSyncing}
        reviewSuccess={reviewSuccess} approveSuccess={approveSuccess} notesCount={notesCount}
        tabs={tabItems} activeTab={activeTab} onTabChange={setActiveTab}
        onBack={goBack} onSave={handleSave}
        onPreview={() => setShowPreview(true)}
        onHistory={() => setShowHistory(true)}
        onNotes={() => setShowNotes(true)}
        onSettings={() => setShowSettings(true)}
        onVariations={() => setShowVariations(true)} variationsCount={variations.length}
        // Only a member of the lesson's own subject posts a need (lib/needs.js).
        onAskHelp={currentUser?.role !== 'admin' && subjectId ? () => setAskingHelp(true) : undefined}
        onSubmitForReview={handleSubmitForReview} onApprove={handleApprove}
        guide={guide.on} missing={missing} openComments={openComments}
        awaitingReviewer={awaitingReviewer} reviewerName={reviewerName}
        onJump={jumpTo} onShowComments={() => setShowReadiness(true)}
      />

      {/* Items another contributor changed first — see LessonConflicts */}
      <LessonConflicts lessonId={lessonId} onReveal={revealConflict} />

      {/* Content column + readiness panel. The panel sits beside the steps at
          xl and up, where there is room; below that a one-line bar opens it as
          a drawer (DS2 step 2, canvas board «الجاهزية والإرسال»). */}
      <div className={`flex-1 w-full ${activeTab === 'body' || activeTab === 'questions' ? (showPhone ? 'max-w-[90rem]' : 'max-w-[84rem]') : 'max-w-[68rem]'} mx-auto flex gap-8 px-4 sm:px-6`}>
      <div className="flex-1 min-w-0 max-w-4xl mx-auto xl:mx-0 xl:max-w-none flex flex-col">

      {/* Notices sit in the content column, above the step — not in the sticky
          header, which used to grow a row for each of them. */}
      <div className="w-full pt-5 flex flex-col gap-3 empty:hidden">
      {/* One notice line (UI pass U1): the most urgent shows, «+N تنبيه»
          opens the rest. Children are in order of urgency. */}
      <NoticeStack>
        {!online && (
          <div role="status" className="flex items-start gap-2.5 px-4 py-3 rounded-card bg-info-surface border border-info-border text-info t-label font-normal">
            <CloudOff size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              انقطع الاتصال. تابع الكتابة — {unsavedCount ? `${changesLabelShort(unsavedCount)} محفوظة على هذا الجهاز` : 'كل ما تكتبه يُحفظ على هذا الجهاز'}، وتُرفع تلقائياً حين يعود الاتصال. لا تمسح بيانات المتصفح قبل ذلك.
            </p>
          </div>
        )}

        {/* A lead editing someone else's lesson: say whose, why, until when. */}
        {access?.via === 'intervention' && (
          <InterventionBanner lessonId={lessonId} access={access} />
        )}

        {/* A lead is editing this owner's lesson: say who and why, and offer an appeal. */}
        {access?.via === 'owner' && access.intervention && (
          <div role="status" className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-card bg-warn-surface border border-warn-border t-label">
            <span className="flex-1 min-w-0 text-fg leading-relaxed">
              <strong className="text-warn">يتدخّل {access.intervention.byName || 'قائد الفريق'} في درسك</strong>
              {` — ${access.intervention.reason}. تعديلاته تظهر في سجل الدرس باسمه.`}
            </span>
            <AppealButton kind="intervention" lessonId={lessonId} />
          </div>
        )}

        {/* Returned with comments: the author may contest the return itself. */}
        {access?.via === 'owner' && lesson.reviewState?.returned && (
          <div className="flex flex-wrap items-center gap-2 t-caption text-fg-subtle">
            <span>أُعيد الدرس بملاحظات{lesson.reviewState.returnedByName ? ` من ${lesson.reviewState.returnedByName}` : ''}.</span>
            <button type="button" onClick={() => setShowReadiness(true)} className="text-fg-accent font-semibold hover:underline">اقرأ الملاحظات</button>
            <span className="ms-auto">إن رأيت الإعادة غير منصفة:</span>
            <AppealButton kind="return" lessonId={lessonId} />
          </div>
        )}

        {/* Approved warning — only shown to contributors, not admins */}
        {lesson.atlasStatus === 'approved' && currentUser?.role !== 'admin' && (
          <div role="note" className="flex items-start gap-2.5 px-4 py-3 rounded-card bg-warn-surface border border-warn-border text-warn t-label font-normal">
            <TriangleAlert size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">هذا الدرس <strong>معتمد</strong>. أي تعديل سيُعيده إلى المسودة ليُراجَع من جديد، وتبقى النسخة المعتمدة في التطبيق حتى ذلك.</p>
          </div>
        )}

        {lesson.revising && (lesson.atlasStatus === 'draft' || lesson.atlasStatus === 'review') && (
          <div role="note" className="flex items-start gap-2.5 px-4 py-3 rounded-card bg-info-surface border border-info-border text-info t-label font-normal">
            <TriangleAlert size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">هذا تعديل على درس معتمد. يبقى للطلاب ما اعتُمد سابقاً إلى أن يُعتمد التعديل.</p>
          </div>
        )}

        {/* Least urgent last: someone else opened it recently. Read from the
            lesson GET; costs nothing extra. */}
        {openedBy && (
          <div role="status" className="flex items-start gap-2.5 px-4 py-3 rounded-card bg-info-surface border border-info-border text-info t-label font-normal">
            <Clock3 size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1 leading-relaxed">
              آخر من فتح هذا الدرس: {openedBy.name || 'زميل'}، {minutesAgo(openedBy.at)}. قد يكون العمل عليه جارياً الآن — تُحفظ تعديلاتك تلقائياً، وستُنبَّه إن تعارضت مع تعديلات أخرى.
            </span>
            <IconButton icon={X} label="إخفاء التنبيه" size="sm" onClick={() => setOpenedBy(null)} className="-my-1.5" />
          </div>
        )}
      </NoticeStack>

        {/* Below xl: the readiness panel folds into this bar. */}
        <button
          type="button"
          onClick={() => setShowReadiness(true)}
          className={`xl:hidden hidden sm:flex items-center gap-3 w-full px-4 h-12 rounded-card bg-raised border border-line text-start t-ui hover:border-line-strong transition-colors`}
        >
          <span className="text-fg-strong">جاهزية الدرس</span>
          {guide.on ? (
            <span className={cx('flex-1 t-label', missing.length ? 'text-warn' : 'text-success')}>
              {missing.length ? `${formatNumber(missing.length)} تحتاج عملاً` : 'لا شيء يضيع على الطالب'}
            </span>
          ) : (
            <>
              <span dir="ltr" className="t-num text-fg-muted">{formatNumber(completedChecks)} / 6</span>
              <span className="flex-1 h-1.5 rounded-full bg-hover overflow-hidden" aria-hidden="true">
                <span className={`block h-full rounded-full ${SIXTHS[completedChecks]} ${completedChecks === 6 ? 'bg-success' : 'bg-accent-hover'}`} />
              </span>
            </>
          )}
          {openComments > 0 && <Badge tone="warn" size="sm">{arCount(openComments, { one: 'ملاحظة', two: 'ملاحظتان', few: 'ملاحظات', many: 'ملاحظة' })}</Badge>}
          {unansweredQuestions > 0 && <Badge tone="info" size="sm">{arCount(unansweredQuestions, { one: 'سؤال واحد', two: 'سؤالان', few: 'أسئلة', many: 'سؤالاً' })}</Badge>}
          <span className="t-caption text-fg-accent">التفاصيل</span>
        </button>
      </div>

      {/* ── Step canvas ─────────────────────────────────────────────────────── */}
      <div className="flex-1 w-full pt-8 pb-28 sm:pb-8">
        <TabPanel idBase="lesson" id="body" active={activeTab === 'body'}>
          <StepBody
            lesson={lesson} lessonSections={lessonSections} lessonBlocks={lessonBlocks}
            subjectId={subjectId} lessonId={lessonId} unitId={unitId} onAddSection={handleAddSection} onAddNewPart={handleAddNewPart}
            livePreview={showPhone} onToggleLivePreview={toggleLivePreview} onFocusSection={setFocusSectionId}
            patchMeta={patchMeta} onNext={() => setActiveTab('questions')}
            flags={flags} minutes={minutes} onSettings={() => setShowSettings(true)}
          />
        </TabPanel>
        <TabPanel idBase="lesson" id="questions" active={activeTab === 'questions'}>
          <StepQuestions
            lessonId={lessonId} unitId={unitId} subjectId={subjectId} lessonSections={lessonSections}
            lessonBlocks={lessonBlocks} lessonQuestions={lessonQuestions} onOpenGlobal={openGlobal}
            onJump={(id) => jumpTo('body', id)}
            pickedId={pickedQuestionId} onPick={setPickedQuestionId}
            onPrev={() => setActiveTab('body')} onNext={() => setActiveTab('feed')}
          />
        </TabPanel>
        <TabPanel idBase="lesson" id="feed" active={activeTab === 'feed'}>
          <StepFeed
            lessonId={lessonId} unitId={unitId} subjectId={subjectId} lessonConceptIds={lessonConceptIds}
            lessonFeedItems={lessonFeedItems} prevLesson={prevLesson} nextLesson={nextLesson}
            units={units} onOpenGlobal={openGlobal} onPrev={() => setActiveTab('questions')}
            onNavigateLesson={goToLesson} onBack={goBack}
          />
        </TabPanel>
      </div>
      </div>

      {/* One side column (UI pass U1): readiness, or — on the content tab —
          the phone, switched at its top. The choice is remembered. */}
      <aside aria-label={widgetOpen ? 'التجربة' : showPhone ? 'معاينة حية' : 'جاهزية الدرس والمراجعة'}
        className={`hidden xl:block ${showPhone || widgetOpen ? 'w-[22rem]' : 'w-80'} shrink-0 py-8`}>
        <div className="sticky top-32 flex flex-col gap-3">
          {widgetOpen ? <SideStage /> : (activeTab === 'body' || activeTab === 'questions') && (
            <Segmented size="sm" label="العمود الجانبي" value={showPhone ? 'phone' : 'readiness'}
              onChange={(v) => { if ((v === 'phone') !== showPhone) toggleLivePreview(); }}
              items={[{ id: 'readiness', label: 'الجاهزية' }, { id: 'phone', label: 'الهاتف' }]} />
          )}
          {widgetOpen ? null : showPhone && activeTab === 'questions' ? (
            <>
              <span className="t-caption text-fg-subtle">كما يراه الطالب في بشير · يتبع السؤال الذي تختاره</span>
              <QuestionPhone lesson={lesson} height="calc(100dvh - 13rem)"
                question={lessonQuestions.find((q) => q.id === pickedQuestionId)
                  || (guide.on && questionDrafts.find((d) => d.id === pickedQuestionId)?.data)
                  || lessonQuestions.find((q) => q.isCheckpoint) || lessonQuestions[0] || null} />
            </>
          ) : showPhone ? (
            <>
              <span className="t-caption text-fg-subtle">كما يراه الطالب في بشير · يتبع ما تختاره في المخطط</span>
              <LessonPhone lesson={lesson} sections={lessonSections} blocks={lessonBlocks} questions={lessonQuestions}
                focusSectionId={focusSectionId} height="calc(100dvh - 13rem)" />
            </>
          ) : (
            <div className="max-h-[calc(100dvh-12rem)] overflow-y-auto scrollbar-none">{readinessPanel}</div>
          )}
        </div>
      </aside>
      </div>

      <UndoToast />

      {/* Phones: the two things a writer reaches for, at the thumb (DS2 step 7). */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-sticky flex items-center gap-2 px-4 py-2 bg-chrome border-t border-line pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => setShowReadiness(true)}
          className="flex items-center gap-2 h-11 px-3 rounded-control border border-line-strong t-label text-fg">
          الجاهزية <span dir="ltr" className="tabular-nums text-fg-muted">{guide.on ? missing.length || '✓' : `${completedChecks}/6`}</span>
          {openComments > 0 && <Badge tone="warn" size="sm">{openComments}</Badge>}
          {unansweredQuestions > 0 && <Badge tone="info" size="sm">{unansweredQuestions}؟</Badge>}
        </button>
        {activeTab === 'body' ? (
          <Button variant="primary" className="flex-1 h-11" onClick={() => {
            const adds = document.querySelectorAll('[data-add-block]');
            const last = adds[adds.length - 1];
            if (last) { last.scrollIntoView({ behavior: 'smooth', block: 'center' }); last.click(); }
            else handleAddNewPart();
          }}>+ إضافة عنصر</Button>
        ) : (
          <Button variant="secondary" className="flex-1 h-11" icon={Settings2} onClick={() => setShowSettings(true)}>إعدادات الدرس</Button>
        )}
      </div>

      {showReadiness && (
        <Drawer onClose={() => setShowReadiness(false)} labelledBy="readiness-drawer-title">
          <div className="flex items-center justify-between px-5 py-3 border-b border-line">
            <h2 id="readiness-drawer-title" className="t-title text-fg-strong">الجاهزية والمراجعة</h2>
            <IconButton icon={X} label="إغلاق" size="sm" onClick={() => setShowReadiness(false)} />
          </div>
          <div className="p-5 overflow-y-auto">{readinessPanel}</div>
        </Drawer>
      )}

      {showPreview && (
        <LessonPreviewModal
          lesson={lesson} sections={lessonSections} blocks={lessonBlocks}
          questions={lessonQuestions} onClose={() => setShowPreview(false)}
        />
      )}

      {askingHelp && (
        <AskHelpDialog lessonId={lessonId} lessonTitle={lesson.title} onClose={() => setAskingHelp(false)} />
      )}

      {showNotes && (
        <LessonNotesDrawer
          lessonId={lessonId}
          currentUser={currentUser}
          onClose={() => setShowNotes(false)}
          onCountChange={(n) => setNotesCount(n)}
        />
      )}

      {showHistory && (
        <LessonHistoryDrawer
          lessonId={lessonId}
          onClose={() => setShowHistory(false)}
          onNameVersion={subjectId ? nameVersion : undefined}
        />
      )}

      {showSettings && (
        <Drawer onClose={() => setShowSettings(false)} labelledBy="settings-drawer-title" size="lg">
          <div className="flex items-center justify-between px-5 py-3 border-b border-line">
            <h2 id="settings-drawer-title" className="t-title text-fg-strong">إعدادات الدرس</h2>
            <IconButton icon={X} label="إغلاق" size="sm" onClick={() => setShowSettings(false)} />
          </div>
          <div className="p-5 overflow-y-auto">
            <StepMeta
              lesson={lesson} unit={unit} unitLessons={unitLessons} lessonIndex={lessonIndex}
              statusCfg={statusCfg} lessonSections={lessonSections} lessonBlocks={lessonBlocks} minutes={minutes}
              updateLesson={updateLesson}
            />
          </div>
        </Drawer>
      )}

      {showVariations && (
        <Drawer onClose={() => setShowVariations(false)} labelledBy="variations-drawer-title">
          <div className="flex items-center justify-between px-5 py-3 border-b border-line">
            <h2 id="variations-drawer-title" className="t-title text-fg-strong">التنويعات</h2>
            <IconButton icon={X} label="إغلاق" size="sm" onClick={() => setShowVariations(false)} />
          </div>
          <div className="p-5 overflow-y-auto">
            <StepVariations
              lesson={lesson}
              variations={variations}
              onOpenLinkModal={() => setShowLinkVariation(true)}
              onUnlink={handleUnlinkVariation}
            />
          </div>
        </Drawer>
      )}

      {showLinkVariation && (
        <LinkVariationModal
          currentLessonId={lessonId}
          onLink={handleLinkVariation}
          onClose={() => setShowLinkVariation(false)}
        />
      )}
      <FollowYourLesson {...walkthrough} lesson={lesson} blocks={lessonBlocks} questions={lessonQuestions}
        feedItems={lessonFeedItems} concepts={concepts} onJump={jumpTo} />
      {guide.on && <AssistantPanel lesson={lesson} unit={unit} subjectId={subjectId} onPlace={showPlace} />}
      {sentOnce && <PushNudge floating line="نخبرك على هاتفك حين يردّ المراجِع؟" />}
    </EditorPage>
    </MathNotationContext.Provider>
  );
}

// ─── Step 1: Meta ─────────────────────────────────────────────────────────────
// DS2 step 5: the shared Field and Card, every control labelled and wired to
// its hint, a group ID example taken from this lesson's own unit, and the
// version label that now actually travels with the next manual save.
// UI pass U1: this is the «إعدادات الدرس» drawer now — the hook and
// next-lesson fields moved into the content (LessonStartCard/LessonEndCard)
// and the version label into the history drawer.
function StepMeta({ lesson, unit, unitLessons, lessonIndex, statusCfg, lessonSections, lessonBlocks, updateLesson, minutes }) {
  const guide = useGuide();
  const scaffoldTitle = lesson.title && SCAFFOLD_TITLE_RE.test(lesson.title.trim());
  const groupExample = `${lesson.unitId || 'UNIT'}_G1`;
  const groupDescription = (() => {
    if (!lesson.groupMetadata) return '';
    try { return JSON.parse(lesson.groupMetadata)?.description || ''; } catch { return ''; }
  })();
  // Basheer carries the summary and shows it nowhere (guideline §4.2).
  const summaryField = (
    <UiField label="ملخص الدرس" hint={guide.on ? 'جملتان عمّا سيتعلمه الطالب. لا يظهر للطالب في بشير حالياً.' : 'جملتان عمّا سيتعلمه الطالب'}>
      <Textarea rows={3} value={lesson.summary || ''} onChange={(e) => updateLesson(lesson.id, { summary: e.target.value })} />
    </UiField>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <p className="t-label text-fg-muted">{unit?.title} · درس {lessonIndex + 1} من {unitLessons.length}</p>
        <span className={`t-caption px-2.5 py-1 rounded-chip border ${statusCfg.badge}`}>{statusCfg.label}</span>
      </div>

      <UiCard title="المعلومات الأساسية" actions={<span className="t-caption text-fg-subtle">تظهر للطالب قبل دخول الدرس</span>}>
        <div className="flex flex-col gap-4">
          <UiField label="عنوان الدرس" required
            error={scaffoldTitle ? 'هذا عنوان تلقائي — اكتب عنوان الدرس الحقيقي' : undefined}>
            <Input value={lesson.title} onChange={(e) => updateLesson(lesson.id, { title: e.target.value })} placeholder="مثال: قراءة الصور الجوية" />
          </UiField>
          {!guide.on && summaryField}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <UiField label="الوقت المقدّر بالدقائق" hint="لقراءة الدرس وحلّ أسئلته"
              why={guide.explain('lesson.estimatedMinutes')} suggested={minutes.suggested}>
              <Input type="number" min="1" inputMode="numeric" className="w-28 tabular-nums"
                value={minutes.minutes}
                onChange={(e) => minutes.set(parseInt(e.target.value, 10) || 15)} />
            </UiField>
            <div className="flex flex-col gap-1.5">
              <span className="t-label text-fg">ما في الدرس الآن</span>
              <span className="t-body text-fg-muted">{lessonSections.length} أقسام · {lessonBlocks.length} عناصر</span>
            </div>
          </div>
          {guide.on && (
            <details className="rounded-control border border-line">
              <summary className="cursor-pointer select-none px-3 py-2.5 t-label text-fg-muted">متقدم</summary>
              <div className="px-3 pb-3">{summaryField}</div>
            </details>
          )}
        </div>
      </UiCard>

      <UiCard title="تجميع الدروس" actions={<span className="t-caption text-fg-subtle">اختياري</span>}>
        <div className="flex flex-col gap-4">
          <p className="t-label text-fg-muted">
            الدروس التي تحمل المعرّف نفسه تظهر في التطبيق تحت عنوان فرعي واحد داخل الوحدة.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <UiField label="معرّف المجموعة" hint={`ثابت، بالإنجليزية — مثلاً ${groupExample}`}>
              <Input dir="ltr" value={lesson.groupId || ''} placeholder={groupExample}
                onChange={(e) => updateLesson(lesson.id, { groupId: e.target.value.trim().toUpperCase() || null })} />
            </UiField>
            <UiField label="اسم المجموعة" hint="يظهر كعنوان فرعي في التطبيق">
              <Input value={lesson.groupTitle || ''} onChange={(e) => updateLesson(lesson.id, { groupTitle: e.target.value || null })} />
            </UiField>
          </div>
          <UiField label="وصف المجموعة" hint="للمحررين فقط — لا يظهر للطالب">
            <Textarea rows={2} value={groupDescription}
              onChange={(e) => {
                const desc = e.target.value.trim();
                updateLesson(lesson.id, { groupMetadata: desc ? JSON.stringify({ description: desc }) : null });
              }} />
          </UiField>
          {lesson.groupId && !lesson.groupTitle && (
            <p role="status" className="t-caption text-warn">المعرّف موجود دون اسم — أضف الاسم حتى تظهر المجموعة في التطبيق.</p>
          )}
          {!lesson.groupId && lesson.groupTitle && (
            <p role="status" className="t-caption text-warn">الاسم موجود دون معرّف — أضف المعرّف لربط الدروس معاً.</p>
          )}
          {lesson.groupId && lesson.groupTitle && (
            <p role="status" className="t-caption text-success">مجموعة جاهزة: «{lesson.groupTitle}».</p>
          )}
        </div>
      </UiCard>

    </div>
  );
}

// ─── Start / end of the lesson ────────────────────────────────────────────────
// The hook and the orientation open the lesson; the hook's answer and the
// pull to the next lesson close it. They sit where the student meets them —
// above the first section and below the last (UI pass U1).
function LessonStartCard({ lesson, patchMeta, minutes, onSettings }) {
  const guide = useGuide();
  return (
    <UiCard title="بداية الدرس" actions={(
      <span className="flex flex-wrap items-center gap-2">
        <span className={cx('t-caption text-fg-subtle', guide.on && 'hidden sm:inline')}>اختياري · يراه الطالب قبل المحتوى</span>
        {guide.on && (
          <button type="button" onClick={onSettings} title="الوقت المقدّر · يُعدَّل من إعدادات الدرس"
            className={cx('h-6 px-2 inline-flex items-center gap-1 rounded-chip border t-caption text-fg-muted hover:text-fg-accent touch-target',
              minutes.suggested ? 'border-dashed border-line-strong' : 'border-line-strong')}>
            <Clock3 size={12} aria-hidden="true" /> {formatNumber(minutes.minutes)} د{minutes.suggested ? ' · مقترح' : ''}
          </button>
        )}
      </span>
    )}>
      <div className="flex flex-col gap-4">
        <div data-sync-id="field:hook" className="scroll-mt-36">
        <UiField label="السؤال التحفيزي" hint="يستثير فضول الطالب قبل البدء" why={guide.explain('lesson.hook')}>
          <Textarea rows={2} value={lesson.metadata?.hook || ''} onChange={(e) => patchMeta({ hook: e.target.value || null })}
            placeholder="هل تساءلت كيف يحدد الملاحون موقعهم؟" />
        </UiField>
        </div>
        <div data-sync-id="field:orientation" className="group/field flex flex-col gap-1.5 scroll-mt-36">
          <span className="t-label text-fg">ستتعلم في هذا الدرس</span>
          <OrientationInput value={lesson.metadata?.orientation || []} onChange={(v) => patchMeta({ orientation: v })} />
          <span className="t-caption text-fg-subtle">نقاط توجيهية تظهر قبل المحتوى</span>
          {guide.on && <p className="hidden group-focus-within/field:block t-caption text-fg-muted">{guide.explain('lesson.orientation')}</p>}
        </div>
      </div>
    </UiCard>
  );
}

function LessonEndCard({ lesson, patchMeta }) {
  const guide = useGuide();
  return (
    <UiCard title="خاتمة الدرس" actions={<span className="t-caption text-fg-subtle">اختياري · يراه الطالب بعد المحتوى</span>}>
      <div className="flex flex-col gap-4">
        <div data-sync-id="field:hookAnswer" className="scroll-mt-36">
        <UiField label="إجابة السؤال التحفيزي" hint="تظهر قرب نهاية الدرس، بعد أن يقرأ الطالب ما يكفي لفهمها" why={guide.explain('lesson.hookAnswer')}>
          <Textarea rows={2} value={lesson.metadata?.hookAnswer || ''} onChange={(e) => patchMeta({ hookAnswer: e.target.value || null })}
            placeholder={lesson.metadata?.hook ? `جواب: ${lesson.metadata.hook}` : undefined} />
        </UiField>
        </div>
        <div data-sync-id="field:forwardPull" className="scroll-mt-36">
        <UiField label="جملة الانتقال للدرس التالي" hint="على بطاقة الإتمام — تشجّع على الدرس التالي" why={guide.explain('lesson.forwardPull')}>
          <Input value={lesson.metadata?.forwardPull || ''} onChange={(e) => patchMeta({ forwardPull: e.target.value || null })}
            placeholder="درس واحد يفصلك عن إكمال الوحدة…" />
        </UiField>
        </div>
      </div>
    </UiCard>
  );
}

// ─── Notice line ──────────────────────────────────────────────────────────────
// Up to seven banners used to stack above the content. Now the first (most
// urgent — children come in that order) shows, and «+N تنبيه» opens the rest.
function NoticeStack({ children }) {
  const [open, setOpen] = useState(false);
  const notices = Children.toArray(children).filter(Boolean);
  if (!notices.length) return null;
  const rest = notices.length - 1;
  return (
    <div className="flex flex-col gap-2">
      {open ? notices : notices[0]}
      {rest > 0 && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="self-start t-caption text-fg-accent hover:underline">
          {open ? 'أخفِ التنبيهات الأخرى' : `+${formatNumber(rest)} ${rest === 1 ? 'تنبيه' : 'تنبيهات'}`}
        </button>
      )}
    </div>
  );
}

// ─── Lesson outline ───────────────────────────────────────────────────────────
// The sections at a glance: role, title, how full. Jumping scrolls the editor
// and, when it is open, the phone beside it (DS2 step 4, EdContentTab).
// UI pass U1: from lg up it is a sticky column beside the sections, with the
// lesson's start and end as its first and last stops; below lg, chips.
function LessonOutlineColumn({ sections, blocks, onPick, flags = {} }) {
  const stop = 'w-full flex items-baseline gap-2 px-2.5 py-1.5 rounded-control text-start hover:bg-hover';
  return (
    <nav aria-label="مخطط الدرس" className="flex flex-col gap-0.5">
      <span className="t-caption text-fg-subtle px-2.5 pb-1.5">المخطط</span>
      <button type="button" className={stop} onClick={() => onPick('lesson-start')}>
        <span className="t-label text-fg-muted">بداية الدرس</span>
      </button>
      {sections.map((s, i) => {
        const n = blocks.filter((b) => b.sectionId === s.id).length;
        return (
          <button key={s.id} type="button" className={stop} onClick={() => onPick(s.id)}>
            <span className="t-caption text-fg-subtle tabular-nums w-4 shrink-0">{i + 1}</span>
            <span className="flex-1 min-w-0 t-label text-fg truncate">{s.title}</span>
            {flags[s.id]
              ? <UnseenDot reasons={flags[s.id]} />
              : <span className={`t-caption shrink-0 ${n ? 'text-fg-subtle' : 'text-warn'}`}>{n || 'فارغ'}</span>}
          </button>
        );
      })}
      <button type="button" className={stop} onClick={() => onPick('lesson-end')}>
        <span className="t-label text-fg-muted">خاتمة الدرس</span>
      </button>
    </nav>
  );
}

// Something in this section the student won't see (G4). Hovering says what.
function UnseenDot({ reasons }) {
  const text = reasons.join(' · ');
  return <span role="img" aria-label={`لن يراه الطالب: ${text}`} title={text} className="self-center w-[7px] h-[7px] shrink-0 rounded-full bg-warn" />;
}

function LessonOutline({ sections, blocks, onPick, flags = {} }) {
  if (sections.length < 2) return null;
  return (
    <nav aria-label="مخطط الدرس" className="flex gap-2 overflow-x-auto scrollbar-none pb-1 mb-2">
      {sections.map((s, i) => {
        const n = blocks.filter((b) => b.sectionId === s.id).length;
        const role = s.kind && s.kind !== 'GENERAL' ? SECTION_KIND_CONFIG[s.kind]?.label : null;
        return (
          <button key={s.id} type="button" onClick={() => onPick(s.id)}
            className="shrink-0 max-w-56 flex flex-col items-start gap-0.5 px-3 py-2 rounded-control border border-line bg-raised hover:border-line-strong text-start">
            <span className="t-caption text-fg-subtle inline-flex items-center gap-1.5">{i + 1}{role ? ` · ${role}` : ''}{flags[s.id] && <UnseenDot reasons={flags[s.id]} />}</span>
            <span className="t-label text-fg-strong truncate max-w-full">{s.title}</span>
            <span className={`t-caption ${n ? 'text-fg-muted' : 'text-warn'}`}>{n ? `${n} عناصر` : 'فارغ'}</span>
          </button>
        );
      })}
    </nav>
  );
}

// ─── Step 2: Body ─────────────────────────────────────────────────────────────
function StepBody({ lesson, lessonSections, lessonBlocks, subjectId, lessonId, unitId, onAddSection, onAddNewPart, onNext, livePreview, onToggleLivePreview, onFocusSection, patchMeta, flags, minutes, onSettings }) {
  const guide = useGuide();
  const sectionDrafts = useDrafts(lessonId, 'section').filter((d) => !d.target.sectionId || !lessonSections.some((s) => s.id === d.target.sectionId));
  const { addSection: addDraftSection, remove: removeDrafts } = useAddDrafts(lessonId, subjectId);
  const partsMap = lessonSections.reduce((acc, s) => {
    const p = s.partIndex ?? 0;
    if (!acc[p]) acc[p] = [];
    acc[p].push(s);
    return acc;
  }, {});
  const partKeys    = Object.keys(partsMap).map(Number).sort((a, b) => a - b);
  const maxPart     = partKeys.length > 0 ? Math.max(...partKeys) : 0;
  const isMultiPart = partKeys.length > 1 || maxPart > 0;
  // A draft whose part is gone (or that names none) shows after the last one.
  const lastPart = partKeys.length ? partKeys[partKeys.length - 1] : 0;
  const draftsOf = (part) => sectionDrafts.filter((d) => {
    const wanted = partKeys.includes(d.target.partIndex) ? d.target.partIndex : lastPart;
    return wanted === part;
  });
  const ghost = (d, part) => (
    <SectionGhost key={d.id} draft={d} onAdd={() => addDraftSection(d, { partIndex: part })} onRemove={() => removeDrafts([d.id])} />
  );

  const pick = (id) => {
    document.querySelector(`[data-sync-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (id !== 'lesson-start' && id !== 'lesson-end') onFocusSection(id);
  };

  return (
    <div className="lg:flex lg:items-start lg:gap-6">
    <div className="hidden lg:block w-52 shrink-0 sticky top-32 max-h-[calc(100dvh-9rem)] overflow-y-auto scrollbar-none">
      <LessonOutlineColumn sections={lessonSections} blocks={lessonBlocks} onPick={pick} flags={flags} />
    </div>
    <div className="flex-1 min-w-0 space-y-3">
      <div className="flex items-baseline gap-3 mb-6">
        <h2 className="text-base font-semibold text-sand-200 font-arabic">محتوى الدرس</h2>
        <span className="text-sm text-ink-400 font-arabic">
          {lessonSections.length} {lessonSections.length === 1 ? 'قسم' : 'أقسام'}
          {lessonBlocks.length > 0 && ` · ${lessonBlocks.length} عنصر`}
        </span>
        {isMultiPart && (
          <span className="text-sm text-ink-500 font-arabic px-2 py-0.5 bg-ink-800/40 rounded-full border border-ink-800">
            {partKeys.length} أجزاء
          </span>
        )}
        {/* From xl the side column switches to the phone; below, a modal. */}
        <Button size="sm" variant="secondary" icon={Smartphone} onClick={onToggleLivePreview} className="ms-auto xl:hidden">
          معاينة
        </Button>
      </div>

      <div className="lg:hidden">
        <LessonOutline sections={lessonSections} blocks={lessonBlocks} onPick={pick} flags={flags} />
      </div>

      <div data-sync-id="lesson-start" className="scroll-mt-36"><LessonStartCard lesson={lesson} patchMeta={patchMeta} minutes={minutes} onSettings={onSettings} /></div>

      {lessonSections.length === 0 && (
        <div
          className="py-20 text-center border-2 border-dashed border-ink-800/60 rounded-2xl cursor-pointer group hover:border-sand-800/40 hover:bg-sand-900/5 transition-all"
          onClick={onAddNewPart}
        >
          <FileText size={34} strokeWidth={1.5} className="mx-auto mb-3 opacity-40 text-ink-500" />
          <p className="text-sm text-ink-500 font-arabic mb-1">لا يوجد محتوى بعد</p>
          <p className="text-sm text-ink-500 font-arabic group-hover:text-sand-700 transition-colors">اضغط لإضافة أول قسم</p>
        </div>
      )}

      {guide.on && lessonSections.length === 0 && (
        <>
          {sectionDrafts.map((d) => ghost(d, 0))}
          <div className="flex justify-center">
            <AssistantButton lessonId={lessonId} place="section" target={{ partIndex: 0 }} label="اكتب قسماً مع مساعدك" />
          </div>
        </>
      )}

      {partKeys.map((partIdx, pi) => (
        <div key={partIdx} className="space-y-3">

          {/* Part break — only shown when there are multiple parts */}
          {/* Plain part divider (UI pass U1) — was a «part» label in code
              font beside a 6rem watermark digit. */}
          {isMultiPart && (
            <div role="separator" aria-label={`الجزء ${PART_NAMES_AR[pi] || (pi + 1)}`} className="flex items-center gap-3 pt-6 pb-2">
              <span className="h-px flex-1 bg-line" aria-hidden="true" />
              <span className="t-label text-fg-strong">الجزء {PART_NAMES_AR[pi] || (pi + 1)}</span>
              <span className="t-caption text-fg-subtle">
                {partsMap[partIdx].length} {partsMap[partIdx].length === 1 ? 'قسم' : 'أقسام'}
              </span>
              <span className="h-px flex-1 bg-line" aria-hidden="true" />
            </div>
          )}

          {partsMap[partIdx].map((section) => (
            <SectionEditor key={section.id} section={section} index={lessonSections.indexOf(section)} maxPart={maxPart}
            subjectId={subjectId} lessonId={lessonId} unitId={unitId} isLast={section === lessonSections[lessonSections.length - 1]} />
          ))}

          {guide.on && draftsOf(partIdx).map((d) => ghost(d, partIdx))}

          <div className="flex items-center gap-2">
            <button
              onClick={() => onAddSection(partIdx)}
              className="flex-1 py-3 border border-dashed border-ink-800/60 rounded-xl text-ink-500 hover:border-sand-800/50 hover:text-sand-600 hover:bg-sand-900/5 transition-all font-arabic text-sm flex items-center justify-center gap-2 group"
            >
              <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-xs group-hover:bg-sand-900/20 transition-colors">+</span>
              <span>إضافة قسم{isMultiPart ? ` في الجزء ${PART_NAMES_AR[pi] || (pi + 1)}` : ''}</span>
            </button>
            <AssistantButton lessonId={lessonId} place="section" target={{ partIndex: partIdx }} label="اكتب قسماً مع مساعدك" className="h-11 w-11" />
          </div>
        </div>
      ))}

      {lessonSections.length > 0 && (
        <button
          onClick={onAddNewPart}
          className="w-full mt-4 py-5 border-2 border-dashed border-ink-800/40 rounded-2xl text-ink-400 hover:border-sand-800/30 hover:text-sand-600 hover:bg-sand-900/5 transition-all font-arabic flex items-center justify-center gap-3 group"
        >
          <span className="w-6 h-6 rounded-full border-2 border-current flex items-center justify-center text-sm group-hover:bg-sand-900/20 transition-colors">+</span>
          <span className="text-sm">إضافة جزء جديد</span>
        </button>
      )}

      <div data-sync-id="lesson-end" className="pt-4 scroll-mt-36"><LessonEndCard lesson={lesson} patchMeta={patchMeta} /></div>

      <StepFooter onNext={onNext} nextLabel="الأسئلة ←" />
    </div>
    </div>
  );
}

// ─── Step 3: Questions ────────────────────────────────────────────────────────
function StepQuestions({ lessonId, unitId, subjectId, lessonSections, lessonBlocks = [], lessonQuestions, onOpenGlobal, onJump, pickedId = null, onPick, onPrev, onNext }) {
  const [filter, setFilter] = useState('all');
  // Checkpoints in the order the student meets them, each with where it is asked
  // (lib/checkpoints.js): its block, or the end of its section when no block places it.
  const sectionsInOrder = [...lessonSections].sort((a, b) => (a.partIndex ?? 0) - (b.partIndex ?? 0) || a.order - b.order);
  const placedCheckpoints = sectionsInOrder.flatMap((s) =>
    sectionWithRecall(lessonBlocks.filter((b) => b.sectionId === s.id), lessonQuestions, s.id)
      .filter((step) => step.kind === 'recall')
      .map((step) => ({ question: step.question, section: s, anchor: step.placed ? step.block.id : step.question.id, placed: step.placed })));
  // A checkpoint tied to no section of this lesson is never asked: it gets its own group.
  const loose = lessonQuestions
    .filter((q) => q.isCheckpoint && !placedCheckpoints.some((c) => c.question.id === q.id))
    .map((q) => ({ question: q, section: null, anchor: q.id, placed: false }));
  const allCheckpoints = [...placedCheckpoints, ...loose];
  const isMultiPart = new Set(sectionsInOrder.map((s) => s.partIndex ?? 0)).size > 1;
  const sectionLabel = (s) => (isMultiPart ? `الجزء ${PART_NAMES_AR[s.partIndex ?? 0] || ((s.partIndex ?? 0) + 1)} · ${s.title || 'بلا عنوان'}` : (s.title || 'بلا عنوان'));
  const practice = lessonQuestions.filter((q) => !q.isCheckpoint);
  // A checkpoint needs attention when the app cannot ask it as it is, when no
  // block places it, or when it has no explanation for the student.
  const stateOf = ({ question: q, placed }) => {
    const issues = checkpointIssues(q);
    if (issues.length) return { note: issues[0], all: issues, action: 'أكملها', warn: true };
    if (!placed) return { note: 'لم تُوضع — تظهر آخر القسم', action: 'ضعها', warn: true };
    if (!String(q.explanation ?? '').trim()) return { note: 'ينقصها الشرح', action: 'أكملها', warn: true };
    return { note: null, action: 'في المحتوى', warn: false };
  };
  const attention = allCheckpoints.filter((c) => stateOf(c).warn).length;

  const FILTERS = [
    { id: 'all',         label: 'الكل',           n: allCheckpoints.length + practice.length },
    { id: 'checkpoints', label: 'نقاط التحقق',    n: allCheckpoints.length },
    { id: 'practice',    label: 'أسئلة التدريب',  n: practice.length },
    { id: 'attention',   label: 'تحتاج انتباهاً', n: attention, warn: true },
  ];
  const showCheckpoints = filter !== 'practice';
  const onlyWarn = filter === 'attention';

  const row = (c) => {
    const st = stateOf(c);
    const picked = pickedId === c.question.id;
    return (
      <div key={c.question.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 border-t border-line',
        picked ? 'bg-accent-wash' : st.warn && 'bg-warn-surface')}>
        <span className={cx('shrink-0 h-6 px-2 inline-flex items-center rounded-chip border t-caption',
          st.warn ? 'border-warn-border text-warn' : 'border-line-strong text-fg-muted')}>{shortType(c.question.type)}</span>
        <button type="button" aria-pressed={picked} onClick={() => onPick?.(c.question.id)} title="اعرضه في الهاتف"
          className="flex-[1_1_16rem] min-w-0 t-ui text-fg truncate text-start hover:text-fg-strong">
          {c.question.textAr || 'بلا نص'}
        </button>
        {st.note && <span className="t-caption text-warn" title={st.all?.join(' · ')}>{st.note}</span>}
        <button type="button" onClick={() => onJump?.(c.anchor)} className="t-label text-fg-accent hover:underline whitespace-nowrap">
          {st.action} ←
        </button>
      </div>
    );
  };

  const groups = [
    ...sectionsInOrder.map((s) => ({ key: s.id, label: sectionLabel(s), section: s, items: placedCheckpoints.filter((c) => c.section.id === s.id) })),
    ...(loose.length ? [{ key: 'loose', label: 'بلا قسم — لن تظهر في الدرس', section: null, items: loose }] : []),
  ].map((g) => ({ ...g, items: onlyWarn ? g.items.filter((c) => stateOf(c).warn) : g.items }))
    .filter((g) => !onlyWarn || g.items.length);

  return (
    <div className="flex flex-col lg:flex-row lg:items-start gap-5 lg:gap-7">
      <nav aria-label="تصفية أسئلة الدرس" className="lg:w-48 shrink-0 lg:sticky lg:top-32 flex flex-col gap-1.5">
        <span className="hidden lg:block t-caption text-fg-subtle px-2.5 pb-1">أسئلة هذا الدرس</span>
        <div role="radiogroup" aria-label="أسئلة هذا الدرس" className="flex flex-wrap lg:flex-col gap-1">
          {FILTERS.map((f) => {
            const on = filter === f.id;
            if (f.id === 'attention' && !f.n && !on) return null;
            return (
              <button key={f.id} type="button" role="radio" aria-checked={on} onClick={() => setFilter(f.id)}
                className={cx('flex items-center justify-between gap-3 h-9 px-2.5 rounded-control t-label transition-colors',
                  'border lg:border-0',
                  on ? 'bg-accent-wash text-fg-accent border-line-accent' : cx('border-line-strong hover:bg-hover', f.warn ? 'text-warn' : 'text-fg'))}>
                <span>{f.label}</span>
                <span className={cx('t-caption tabular-nums', on ? '' : f.warn ? 'text-warn' : 'text-fg-subtle')}>{f.n}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="flex-1 min-w-0 flex flex-col gap-5 max-w-3xl">
        {showCheckpoints && (
          <section aria-labelledby="lesson-checkpoints-title" className="rounded-card border border-line bg-raised overflow-hidden">
            <div className="flex flex-col gap-0.5 px-4 py-3.5">
              <h3 id="lesson-checkpoints-title" className="t-title text-fg-strong">
                نقاط التحقق — داخل الدرس
                {allCheckpoints.length > 0 && <span className="t-label text-fg-muted ms-2">{arCount(allCheckpoints.length, NOUNS.question)}</span>}
                {attention > 0 && !onlyWarn && <span className="t-label text-warn ms-2">· {attention} تحتاج انتباهاً</span>}
              </h3>
              <span className="t-caption text-fg-subtle">يجيب عنها الطالب أثناء القراءة، في مكانها من القسم. تُضاف وتُعدَّل من المحتوى.</span>
            </div>
            {sectionsInOrder.length === 0 && !loose.length ? (
              <p className="px-4 py-4 border-t border-line t-label text-fg-subtle">لا أقسام في الدرس بعد. اكتب المحتوى أولاً، ثم أضف نقاط التحقق في أماكنها.</p>
            ) : onlyWarn && !groups.length ? (
              <p className="px-4 py-4 border-t border-line t-label text-success">كل نقاط التحقق جاهزة.</p>
            ) : groups.map((g) => (
              <div key={g.key}>
                <div className={cx('px-4 py-1.5 bg-sunken border-t border-line t-caption truncate', g.section ? 'text-fg-subtle' : 'text-warn')}>{g.label}</div>
                {g.items.length === 0 ? (
                  <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 border-t border-line">
                    <span className="flex-1 t-label text-fg-subtle">لا نقطة تحقق في هذا القسم</span>
                    <button type="button" onClick={() => onJump?.(g.section.id)} className="t-label text-fg-accent hover:underline">+ أضف من المحتوى</button>
                  </div>
                ) : g.items.map(row)}
              </div>
            ))}
          </section>
        )}
        {(filter === 'all' || filter === 'practice') && (
          <LessonQuestionsPanel lessonId={lessonId} unitId={unitId} subjectId={subjectId} onOpenGlobal={onOpenGlobal}
            selectedId={pickedId} onSelect={onPick} />
        )}
        <StepFooter onPrev={onPrev} onNext={onNext} prevLabel="→ المحتوى" nextLabel="التغذية ←" />
      </div>
    </div>
  );
}

// ─── Step 4: Feed ─────────────────────────────────────────────────────────────
function StepFeed({ lessonId, unitId, subjectId, lessonConceptIds, lessonFeedItems, prevLesson, nextLesson, units, onOpenGlobal, onPrev, onNavigateLesson, onBack }) {
  return (
    <div className="space-y-4 max-w-2xl">
      <div className="pb-1">
        <h2 className="text-base font-semibold text-sand-200 font-arabic">بطاقات التغذية</h2>
        <p className="text-sm text-ink-400 font-arabic mt-0.5">بطاقات المراجعة السريعة في تطبيق بشير</p>
      </div>
      <Card>
        <CardHeader icon={<Smartphone size={13} strokeWidth={1.9} />} title="نظرة عامة" />
        <div className="p-5">
          {lessonFeedItems.length === 0 ? (
            <div className="py-6 text-center border border-dashed border-ink-800/50 rounded-xl">
              <Smartphone size={30} strokeWidth={1.6} className="mx-auto mb-2 text-ink-500" />
              <p className="text-sm text-ink-400 font-arabic">لا توجد بطاقات تغذية لهذا الدرس</p>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-2xl font-mono text-sand-400">{lessonFeedItems.length}</span>
              <span className="text-sm text-ink-400 font-arabic">بطاقة</span>
            </div>
          )}
        </div>
      </Card>
      <LessonFeedPanel lessonId={lessonId} unitId={unitId} subjectId={subjectId} lessonConceptIds={lessonConceptIds} onOpenGlobal={onOpenGlobal} />
      <div className="flex items-center gap-3 mt-6 pt-5 border-t border-ink-800/50">
        <button onClick={onPrev} className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-500 hover:text-sand-400 border border-ink-800 hover:border-ink-700 rounded-xl transition-colors font-arabic hover:bg-ink-900/40">
          → الأسئلة
        </button>
        <div className="flex-1" />
        <LessonNav prevLesson={prevLesson} nextLesson={nextLesson} units={units} onNavigateLesson={onNavigateLesson} onBack={onBack} />
      </div>
    </div>
  );
}

// ─── Step 5: Variations ───────────────────────────────────────────────────────
function StepVariations({ lesson, variations, onOpenLinkModal, onUnlink }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 pb-1">
        <div>
          <p className="text-sm text-ink-400 font-arabic">
            دروس مرتبطة بهذا الدرس كبديل أو متطلب أو توسع أو نسخة مبسطة
          </p>
        </div>
        <div className="flex-1" />
        <button
          onClick={onOpenLinkModal}
          className="flex items-center gap-1.5 px-3 py-2 text-sm font-arabic rounded-lg
            bg-sand-900/40 border border-sand-800/60 text-sand-400
            hover:bg-sand-800/40 hover:text-sand-200 transition-all"
        >
          <span className="text-sm leading-none">＋</span>
          ربط درس
        </button>
      </div>

      {/* This lesson is itself a variation — show parent info */}
      {lesson.parentLesson && (
        <div className="px-4 py-3 rounded-xl border border-ink-700/60 bg-ink-800/30 flex items-center gap-3">
          <Upload size={18} strokeWidth={1.9} className="text-ink-400" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-ink-400 font-arabic">هذا الدرس تنويع من:</p>
            <p className="text-sm text-ink-300 font-arabic truncate font-mono">{lesson.parentLesson}</p>
          </div>
          {lesson.variationType && VARIATION_CONFIG[lesson.variationType] && (() => {
            const cfg = VARIATION_CONFIG[lesson.variationType];
            return (
              <span
                className="text-xs font-arabic px-2 py-0.5 rounded border shrink-0"
                style={{ background: cfg.bg, borderColor: cfg.border, color: cfg.color }}
              >
                {(() => {
                  const Icon = cfg.icon;
                  return <><Icon size={13} strokeWidth={1.9} className="inline ml-1" /> {cfg.label}</>;
                })()}
              </span>
            );
          })()}
        </div>
      )}

      {/* Variations list */}
      {variations.length === 0 ? (
        <div
          className="py-16 text-center border-2 border-dashed border-ink-800/60 rounded-2xl
            cursor-pointer group hover:border-sand-800/40 hover:bg-sand-900/5 transition-all"
          onClick={onOpenLinkModal}
        >
          <Link2 size={34} strokeWidth={1.5} className="mx-auto mb-3 opacity-30 text-ink-500" />
          <p className="text-sm text-ink-500 font-arabic mb-1">لا توجد دروس متنوعة مرتبطة</p>
          <p className="text-sm text-ink-500 font-arabic group-hover:text-sand-700 transition-colors">
            اضغط لربط درس بديل أو متطلب أو توسع…
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {variations.map((v) => {
            const cfg = v.variationType ? VARIATION_CONFIG[v.variationType] : null;
            return (
              <div
                key={v.contentId}
                className="flex items-center gap-3 px-4 py-3 rounded-xl border group"
                style={{
                  borderColor: cfg?.border || 'var(--border-subtle)',
                  background:  cfg ? cfg.bg : 'rgba(26,23,19,0.4)',
                }}
              >
                {/* Type chip */}
                {cfg && (
                  <span
                    className="text-base leading-none shrink-0"
                    style={{ color: cfg.color }}
                    title={cfg.label}
                  >
                    {(() => {
                      const Icon = cfg.icon;
                      return <Icon size={16} strokeWidth={1.9} />;
                    })()}
                  </span>
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-arabic text-ink-100 truncate">{v.title}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {cfg && (
                      <span className="text-sm font-arabic" style={{ color: cfg.color }}>
                        {cfg.label}
                      </span>
                    )}
                    {v.variationNote && (
                      <span className="text-sm text-ink-400 font-arabic truncate">
                        · {v.variationNote}
                      </span>
                    )}
                  </div>
                </div>

                {/* Status */}
                <span className="text-sm text-ink-400 font-mono shrink-0 hidden sm:block">
                  {v.status || 'draft'}
                </span>

                {/* Unlink */}
                <button
                  onClick={() => onUnlink(v.contentId)}
                  className="hover-reveal transition-opacity
                    text-ink-500 hover:text-red-500 text-sm px-2 py-1 rounded
                    hover:bg-red-900/20 font-arabic"
                  title="إلغاء الربط"
                >
                  <X size={14} strokeWidth={1.9} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Type legend */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
        {Object.entries(VARIATION_CONFIG).map(([type, cfg]) => {
          const Icon = cfg.icon;
          return (
          <div
            key={type}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border text-sm"
            style={{ borderColor: cfg.border, background: cfg.bg }}
          >
            <Icon size={15} strokeWidth={1.9} style={{ color: cfg.color }} />
            <div>
              <span className="font-arabic font-medium" style={{ color: cfg.color }}>{cfg.label}</span>
              <span className="text-ink-400 font-arabic block text-sm">
                {type === 'alternative'  && 'نهج أو مؤلف مختلف'}
                {type === 'prerequisite' && 'يُدرس قبل هذا الدرس'}
                {type === 'extension'    && 'محتوى متقدم للراغبين'}
                {type === 'simplified'   && 'نسخة أسهل للمبتدئين'}
              </span>
            </div>
          </div>
        );
        })}
      </div>

    </div>
  );
}

// ─── Primitives ───────────────────────────────────────────────────────────────
function Card({ children }) {
  return <div className="bg-ink-900/50 rounded-2xl border border-ink-800/80 overflow-hidden">{children}</div>;
}

function CardHeader({ icon, title, hint }) {
  return (
    <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-ink-800/60 bg-ink-800/15">
      <span className="text-sand-700 text-xs">{icon}</span>
      <h3 className="text-sm font-semibold text-sand-300 font-arabic">{title}</h3>
      {hint && <span className="text-sm text-ink-500 font-arabic mr-auto">{hint}</span>}
    </div>
  );
}

function StepFooter({ onPrev, onNext, prevLabel, nextLabel }) {
  return (
    <div className="flex items-center gap-3 mt-8 pt-5 border-t border-ink-800/50">
      {onPrev && (
        <button onClick={onPrev} className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-500 hover:text-sand-400 border border-ink-800 hover:border-ink-700 rounded-xl transition-colors font-arabic hover:bg-ink-900/40">
          {prevLabel}
        </button>
      )}
      <div className="flex-1" />
      {onNext && (
        <button onClick={onNext} className="flex items-center gap-2 px-5 py-2.5 bg-sand-800/80 hover:bg-sand-700 text-ink-950 text-sm font-bold rounded-xl transition-colors font-arabic border border-sand-700">
          {nextLabel}
        </button>
      )}
    </div>
  );
}

function LessonNav({ prevLesson, nextLesson, units, onNavigateLesson, onBack }) {
  return (
    <div className="flex items-center gap-1">
      <button onClick={onBack} className="text-sm text-ink-400 hover:text-ink-400 transition-colors py-1.5 px-3 rounded-lg hover:bg-ink-800 font-arabic">
        قائمة الدروس
      </button>
      {prevLesson && (
        <button onClick={() => onNavigateLesson?.(prevLesson.id, prevLesson._unitId)}
          className="flex items-center gap-1.5 text-ink-400 hover:text-sand-400 transition-colors px-3 py-1.5 rounded-lg hover:bg-ink-900 text-sm font-arabic">
          <span className="truncate max-w-[100px]">{prevLesson.title}</span>
          <span>→</span>
        </button>
      )}
      {nextLesson && (
        <button onClick={() => onNavigateLesson?.(nextLesson.id, nextLesson._unitId)}
          className="flex items-center gap-1.5 text-ink-400 hover:text-sand-400 transition-colors px-3 py-1.5 rounded-lg hover:bg-ink-900 text-sm font-arabic">
          <span>←</span>
          <span className="truncate max-w-[100px]">{nextLesson.title}</span>
        </button>
      )}
    </div>
  );
}

function OrientationInput({ value = [], onChange }) {
  const [draft, setDraft] = useState('');
  const addItem    = () => { const t = draft.trim(); if (!t) return; onChange([...value, t]); setDraft(''); };
  const removeItem = (i) => onChange(value.filter((_, j) => j !== i));
  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex items-start gap-2 group">
          <span className="text-sand-700 text-sm mt-2.5 shrink-0">•</span>
          <span className="flex-1 text-sm text-ink-200 font-arabic py-1.5 leading-relaxed">{item}</span>
          <button type="button" onClick={() => removeItem(i)} aria-label="حذف البند" className="hover-reveal transition-opacity w-8 h-8 inline-flex items-center justify-center rounded-control text-fg-subtle hover:text-danger touch-target"><X size={13} strokeWidth={1.9} /></button>
        </div>
      ))}
      <div className="flex gap-2">
        {/* min-w-0: a flex item defaults to min-width:auto, so this input
            refused to shrink below its placeholder's intrinsic width and
            pushed itself and the + button off the edge on a phone. */}
        <input value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
          className="min-w-0 flex-1 h-10 px-3 rounded-control bg-sunken border border-line-strong text-fg text-sm font-ui placeholder:text-fg-subtle focus:outline-none focus:border-accent-hover touch-target"
          placeholder="ستتعلم في هذا الدرس… ثم اضغط Enter" />
        <button type="button" onClick={addItem} aria-label="أضف البند" className="shrink-0 w-10 h-10 rounded-control border border-line-strong text-fg-muted hover:text-fg hover:bg-hover touch-target">+</button>
      </div>
    </div>
  );
}
