'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { ArrowRight } from 'lucide-react';
import { Button, EmptyState, PageHeader, cx } from '@/components/ui';
import { LEAD_REVIEW_ENDPOINTS as API, reviewCall } from '@/components/review/LessonReview';
import { ConversationList, ReviewThread, useOpenConversation } from '@/components/review/ReviewConversation';
import { formatNumber, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import PushNudge from '@/components/editor/layout/PushNudge';

// ─── The lead's review home (docs/review-conversation.md R1) ──────────────────
// Every review in the lead's subject as a conversation, sorted by whose turn
// it is (lib/conversation.js): waiting on the lead, waiting on its author, and
// approved this week. One request (/api/lead/inbox) when the page opens and
// on «حدّث»; nothing polls.

const time = (v) => new Date(v || 0).getTime();

export default function LeadInboxPage({ subjectId = null, openId = null }) {
  const [inbox, setInbox] = useState(null);
  const [error, setError] = useState(null);
  const [loadedAt, setLoadedAt] = useState(null);

  const load = useCallback(async () => {
    try {
      const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
      const json = await reviewCall(`/api/lead/inbox${qs}`, undefined, API.loginHref);
      if (json) { setInbox(json.data); setError(null); setLoadedAt(new Date()); }
    } catch (e) { setError(e.message); }
  }, [subjectId]);
  useEffect(() => { load(); }, [load]);

  // Waiting longest first; what is done, newest first.
  const rows = useMemo(() => [...(inbox?.conversations || [])].sort((a, b) => (
    a.turn === 'done' ? time(b.at) - time(a.at) : time(a.at) - time(b.at)
  )), [inbox]);
  const [current, setSelected] = useOpenConversation(rows, openId);
  // Narrow screens (R5): the list or the conversation, never both squeezed.
  const [focused, setFocused] = useState(!!openId);
  const open = (id) => { setSelected(id); setFocused(true); };
  // A bell row tapped while already here: the page stays, the lesson changes.
  useEffect(() => { if (openId) open(openId); }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !inbox) {
    return (
      <EditorPage width="wide" className="font-ui">
        <EmptyState title="تعذّر فتح المراجعة" description={error} action={<Button onClick={load}>أعد المحاولة</Button>} />
      </EditorPage>
    );
  }
  if (!inbox) {
    return <EditorPage width="wide" className="font-ui"><p className="t-body text-fg-subtle">جارٍ التحميل…</p></EditorPage>;
  }

  const subject = SUBJECTS_BY_ID[inbox.subjectId]?.nameAr || inbox.subjectId;
  const mineCount = rows.filter((r) => r.turn === 'me').length;

  return (
    <EditorPage width="full" className="flex flex-col gap-5 font-ui">
      <PageHeader
        title="المراجعة"
        description={`${subject} · ${mineCount ? `${formatNumber(mineCount)} بانتظارك، الأقدم أولاً` : 'لا شيء بانتظارك الآن'}`}
        actions={(
          <span className="flex items-center gap-2">
            {loadedAt && <span className="t-caption text-fg-subtle">آخر تحديث {formatRelative(loadedAt)}</span>}
            <Button variant="ghost" size="sm" onClick={load}>حدّث</Button>
          </span>
        )}
      />

      <PushNudge line="نخبرك على هاتفك حين يصلك درس للمراجعة؟" />

      {!rows.length ? (
        <EmptyState title="لا محادثات بعد"
          description="حين يرسل أحد أعضاء الفريق درساً للمراجعة تبدأ محادثته هنا، وتبقى حتى يُعتمد." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)] items-start">
          <div className={cx(focused && current && 'max-lg:hidden')}>
            <ConversationList rows={rows} selected={current?.contentId} onSelect={open} doneDays={inbox.doneDays} />
          </div>
          {current && (
            <div className={cx('flex flex-col gap-3 min-w-0', !focused && 'max-lg:hidden')}>
              <Button variant="ghost" size="sm" icon={ArrowRight} className="self-start lg:hidden" onClick={() => setFocused(false)}>
                المحادثات
              </Button>
              <ReviewThread key={current.contentId} row={current} endpoints={API}
                onDone={() => { setSelected(null); setFocused(false); load(); }} onActivity={load} />
            </div>
          )}
        </div>
      )}
    </EditorPage>
  );
}
