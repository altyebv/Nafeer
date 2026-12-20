'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import { MINISTRY_SOURCES } from '@/lib/basheerRules';

// ─── «تابع درسك عند الطالب» (docs/authoring-guide.md G5) ──────────────────────
// A week of the author's own lesson in four screens: the checkpoint, the
// concept in the plan, the card, the note on a wrong answer. What the lesson
// lacks shows as an empty screen that says so. Shown once, at a member's first
// lesson; after that it opens from the reference page only. Remembered in this
// browser, built from what the stores already hold.

const SEEN_KEY = 'nafeer-follow-lesson-seen';

/** Opens the walkthrough the first time [ready] is true in this browser. */
export function useFirstWalkthrough(ready) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(SEEN_KEY)) return;
      localStorage.setItem(SEEN_KEY, '1');
    } catch { return; /* storage blocked: better never than every time */ }
    setOpen(true);
  }, [ready]);
  const onClose = useCallback(() => setOpen(false), []);
  return { open, onClose };
}

function Screen({ n, day, title, caption, empty, onGo, children }) {
  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 min-h-56 p-3 rounded-panel border-4 border-line-strong bg-sunken">
        <span className="t-caption text-fg-subtle">{day}</span>
        {empty ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center">
            <p className="t-label text-fg-muted">{empty}</p>
            {onGo && <button type="button" onClick={onGo} className="t-label text-fg-accent hover:underline">اذهب إليه ←</button>}
          </div>
        ) : children}
      </div>
      <p className="t-label font-semibold text-fg-strong"><span className="text-fg-accent">{n}</span> · {title}</p>
      <p className="t-caption text-fg-muted leading-relaxed">{caption}</p>
    </li>
  );
}

/**
 * The lesson's own things, as the student meets them. [onJump] (tab, target,
 * focus) is the editor's; without it (the reference page) empty screens only
 * say what is missing.
 */
export default function FollowYourLesson({ open, onClose, lesson, blocks = [], questions = [], feedItems = [], concepts = [], onJump }) {
  if (!open) return null;
  const checkpoint = questions.find((q) => q.isCheckpoint && q.textAr?.trim());
  const conceptIds = [...questions.flatMap((q) => q.conceptIds || []), ...feedItems.map((f) => f.conceptId)];
  const concept = concepts.find((c) => conceptIds.includes(c.id));
  const card = feedItems.find((f) => f.contentAr?.trim());
  const cardConcept = concepts.find((c) => c.id === card?.conceptId);
  const noted = questions.find((q) => q.type === 'MCQ' && q.optionNotes?.some(Boolean));
  const noteAt = noted?.optionNotes.findIndex(Boolean);
  const text = blocks.find((b) => b.type === 'TEXT' && typeof b.content === 'string' && b.content.trim())?.content;
  const go = (tab, target) => onJump && (() => { onClose(); onJump(tab, target, true); });
  const ministry = questions.some((q) => !q.isCheckpoint && MINISTRY_SOURCES.includes(q.source));

  return (
    <Dialog open onClose={onClose} size="xl" title="تابع درسك عند الطالب"
      description={lesson ? `أسبوع من «${lesson.title}» في أربع شاشات.` : 'أسبوع من درسك في أربع شاشات.'}
      footer={<Button variant="primary" onClick={onClose}>فهمت</Button>}>
      <ol className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Screen n={1} day="السبت · الدرس" title="نقطة التحقق"
          caption="هنا يتوقف الطالب ليتذكّر، قبل أن يكمل القراءة."
          empty={!checkpoint && 'هنا كان سيتوقف الطالب عند سؤالك. لا نقطة تحقق في الدرس بعد.'}
          onGo={go('body', null)}>
          {text && <p className="t-caption text-fg-subtle line-clamp-3">{text}</p>}
          <div className="flex flex-col gap-1 p-2 rounded-control border border-warn-border bg-warn-surface">
            <span className="t-caption text-warn">توقّف لحظة</span>
            <span className="t-label text-fg line-clamp-4">{checkpoint?.textAr}</span>
          </div>
        </Screen>
        <Screen n={2} day="الاثنين · خطة اليوم" title="المفهوم الذي ربطته"
          caption="بعد يومين يعود في خطة الطالب، باسمه هو."
          empty={!concept && 'هنا كان سيظهر مفهومك في خطة الطالب. لم تربط سؤالاً أو بطاقة بمفهوم بعد.'}
          onGo={go('questions', null)}>
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-control border border-line-accent bg-raised">
            <span className="t-label text-fg">{concept?.titleAr}</span>
            <span className="t-caption text-fg-subtle">مراجعة</span>
          </div>
        </Screen>
        <Screen n={3} day="الثلاثاء · المراجعة السريعة" title="البطاقة التي كتبتها"
          caption="تظهر بين البطاقات، وسطرها الأخير يسمّي المفهوم."
          empty={!card && 'هنا كانت ستظهر بطاقتك. لم تكتب بطاقة بعد.'}
          onGo={go('feed', null)}>
          <div className="flex-1 flex flex-col justify-between gap-2 p-2.5 rounded-control border border-line bg-raised">
            <span className="t-label text-fg line-clamp-6">{card?.contentAr}</span>
            <span className="t-caption text-fg-subtle">{cardConcept?.titleAr}</span>
          </div>
        </Screen>
        <Screen n={4} day="الخميس · مراجعة" title="ملاحظتك على الخطأ"
          caption={ministry ? 'الطالب أخطأ، فقرأ جملتك. وأسئلة الوزارة تختم أجزاء الدرس.' : 'الطالب أخطأ، فقرأ جملتك. هذا ما كتبته لأجله.'}
          empty={!noted && 'هنا كان سيقرأ الطالب لماذا أخطأ. لا ملاحظة على خيار خاطئ بعد.'}
          onGo={go('questions', null)}>
          <span className="t-label text-fg line-clamp-3">{noted?.textAr}</span>
          <span className="px-2 py-1.5 rounded-control border border-danger-border bg-danger-surface t-caption text-danger">{noted?.options?.[noteAt]}</span>
          <span className="t-caption text-fg-muted">{noted?.optionNotes?.[noteAt]}</span>
        </Screen>
      </ol>
    </Dialog>
  );
}
