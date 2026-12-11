'use client';
import { useState } from 'react';
import { Badge, Button, Card } from '@/components/ui';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── Reading a lesson for review ──────────────────────────────────────────────
// The endpoints, the request helper and the lesson reader shared by the
// review conversation (components/review/ReviewConversation.jsx), which the
// owner's dashboard and the lead's inbox both use. Each passes its own
// `endpoints`:
//   { detail, thread, note: (contentId[, noteId]) => url, decide: url, loginHref }
// The decide endpoint takes { contentId, type, status, comments?, seen? } (PATCH).
// The reader is replaced by the walk in R3 (docs/review-conversation.md).

const KIND = { lesson: 'الدرس كله', meta: 'التفاصيل', section: 'قسم', block: 'عنصر', question: 'سؤال', feed: 'بطاقة' };
const SECTION_KIND = { CONCEPT: 'فهم', MODEL: 'نموذج', EXAMPLE: 'مثال', GENERAL: null };
const OTHER_TYPE = { concept: 'مفهوم', feedItem: 'بطاقة تغذية', question: 'سؤال' };

// Owner's review endpoints — the default, so the dashboard passes nothing.
export const ADMIN_REVIEW_ENDPOINTS = {
  list:      (subjectId) => `/api/admin/review-queue${subjectId ? `?subjectId=${subjectId}` : ''}`,
  detail:    (contentId) => `/api/admin/review-queue/${contentId}`,
  thread:    (contentId) => `/api/admin/review-queue/${contentId}/thread`,
  note:      (contentId, noteId) => `/api/admin/review-queue/${contentId}/notes/${noteId}`,
  notes:     (contentId) => `/api/admin/review-queue/${contentId}/notes`,
  decide:    '/api/admin/review-queue',
  side:      'owner',
  loginHref: '/admin/login',
};

export const LEAD_REVIEW_ENDPOINTS = {
  detail:    (contentId) => `/api/lead/review/${encodeURIComponent(contentId)}`,
  thread:    (contentId) => `/api/lead/review/${encodeURIComponent(contentId)}/thread`,
  note:      (contentId, noteId) => `/api/lead/review/${encodeURIComponent(contentId)}/notes/${noteId}`,
  notes:     (contentId) => `/api/lead/review/${encodeURIComponent(contentId)}/notes`,
  decide:    '/api/lead/review',
  side:      'reviewer',
  loginHref: '/signin',
  teamHref:  '/editor/lead/team',
};

export async function reviewCall(url, options, loginHref) {
  const res = await fetch(url, options && { ...options, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.body) });
  if (res.status === 401) { window.location.href = loginHref; return null; }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw Object.assign(new Error(json.error || 'تعذّر الاتصال بالخادم'), { status: res.status });
  return json;
}

/**
 * The lesson read whole (DS2 step 3), every part a target for a comment: its
 * details, each section and block, its questions and feed cards. `onPick` is
 * left out where nothing can be commented (the reviewer's own lesson).
 *   anchor   the part picked now: { kind, id }
 *   countOn  (kind, id) => how many unsent comments sit on that part
 */
export function LessonReader({ lesson, anchor = null, onPick = null, countOn = () => 0 }) {
  const on = (kind, id = null) => !!onPick && anchor?.kind === kind && (anchor?.id ?? null) === id;
  const pick = (kind, id, label) => onPick?.({ kind, id, label });
  return (
    <article aria-label={`الدرس: ${lesson.title}`} className="flex flex-col gap-3 min-w-0">
      {onPick && <p className="t-caption text-fg-subtle">انقر أي جزء لتكتب تعليقاً في مكانه. التعليق على «الدرس كله» إن لم تختر جزءاً.</p>}
      {onPick && (
        <Part on={on('lesson')} kind="lesson" count={countOn('lesson', null)} onPick={() => pick('lesson', null, KIND.lesson)}>
          <span className="t-label text-fg-muted">تعليق عام على الدرس</span>
        </Part>
      )}
      <Part on={on('meta')} kind="meta" count={countOn('meta', null)} onPick={onPick && (() => pick('meta', null, KIND.meta))}>
        <dl className="flex flex-col gap-1.5 t-label">
          <Detail k="الملخص" v={lesson.summary} />
          <Detail k="السؤال التحفيزي" v={lesson.hook} />
          <Detail k="جوابه" v={lesson.hookAnswer} />
          <Detail k="الوقت المقدّر" v={lesson.estimatedMinutes ? `${lesson.estimatedMinutes} دقيقة` : null} />
        </dl>
      </Part>

      {lesson.sections.map((s, si) => (
        <section key={s.id} className="flex flex-col gap-2">
          <Part on={on('section', s.id)} kind="section" count={countOn('section', s.id)}
            onPick={onPick && (() => pick('section', s.id, `القسم ${si + 1}: ${s.title}`))}>
            <span className="flex items-center gap-2">
              {SECTION_KIND[s.kind] && <Badge size="sm" tone="accent">{SECTION_KIND[s.kind]}</Badge>}
              <strong className="t-title text-fg-strong">{s.title}</strong>
            </span>
          </Part>
          <div className="flex flex-col gap-2 ps-4 border-s-2 border-line">
            {s.blocks.map((b, bi) => (
              <Part key={b.id} on={on('block', b.id)} kind="block" sub={b.type} count={countOn('block', b.id)}
                onPick={onPick && (() => pick('block', b.id, `القسم ${si + 1} · العنصر ${bi + 1}`))}>
                <BlockText block={b} />
              </Part>
            ))}
            {!s.blocks.length && <span className="t-caption text-warn">قسم بلا عناصر</span>}
          </div>
        </section>
      ))}
      {!lesson.sections.length && <p className="t-label text-warn">لا أقسام في هذا الدرس.</p>}

      {lesson.questions.length > 0 && <h3 className="t-caption font-semibold text-fg-subtle mt-2">الأسئلة · {lesson.questions.length}</h3>}
      {lesson.questions.map((q, i) => (
        <Part key={q.id} on={on('question', q.id)} kind="question" sub={q.type} count={countOn('question', q.id)}
          onPick={onPick && (() => pick('question', q.id, `السؤال ${i + 1}`))}>
          <p className="read t-body text-fg">{q.text}</p>
          <Answers item={q} />
        </Part>
      ))}

      {lesson.feed.length > 0 && <h3 className="t-caption font-semibold text-fg-subtle mt-2">بطاقات التغذية · {lesson.feed.length}</h3>}
      {lesson.feed.map((f, i) => (
        <Part key={f.id} on={on('feed', f.id)} kind="feed" sub={f.type} count={countOn('feed', f.id)}
          onPick={onPick && (() => pick('feed', f.id, `البطاقة ${i + 1}`))}>
          <p className="read t-body text-fg">{f.text}</p>
          {f.back && <p className="t-caption text-fg-subtle mt-1">الوجه الخلفي: {f.back}</p>}
          <Answers item={f} />
          {f.held && <p className="t-caption text-warn mt-1">لن تُعتمد مع الدرس: {f.held}</p>}
        </Part>
      ))}
    </article>
  );
}

function Part({ on, kind, sub, count, onPick, children }) {
  const head = (
    <span className="flex items-center gap-2 t-caption text-fg-subtle">
      <span>{KIND[kind]}{sub ? ` · ${sub}` : ''}</span>
      {count > 0 && <Badge size="sm" tone="accent">{count} تعليق</Badge>}
    </span>
  );
  if (!onPick) {
    return <div className="w-full flex flex-col gap-1.5 p-3 rounded-card border border-line bg-raised">{head}{children}</div>;
  }
  return (
    // A div, not a <button>: parts hold paragraphs and lists, which a button may not.
    <div role="button" tabIndex={0} aria-pressed={on} onClick={onPick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}
      className={`w-full text-start flex flex-col gap-1.5 p-3 rounded-card border cursor-pointer transition-colors ${on ? 'border-line-accent bg-selected' : 'border-line bg-raised hover:border-line-strong'}`}>
      {head}
      {children}
    </div>
  );
}

function Detail({ k, v }) {
  return (
    <div className="flex gap-2">
      <dt className="text-fg-subtle shrink-0 w-28">{k}</dt>
      <dd className={v ? 'read text-fg' : 'text-warn'}>{v || 'فارغ'}</dd>
    </div>
  );
}

// Blocks are read, not rendered: the text a student will see, or what the
// block is when it has no text (an image, a divider).
function BlockText({ block }) {
  const text = (block.content || '').trim();
  if (block.type === 'DIVIDER') return <span className="t-caption text-fg-subtle">فاصل</span>;
  if (['IMAGE', 'GIF', 'INTERACTIVE_IMAGE'].includes(block.type)) {
    return <span className="t-label text-fg-muted">صورة{block.caption ? ` — ${block.caption}` : ''}</span>;
  }
  if (!text) return <span className="t-caption text-warn">عنصر فارغ</span>;
  const shown = text.startsWith('{') || text.startsWith('[') ? `${text.slice(0, 160)}…` : text;
  return <p className={`read ${block.type === 'HEADING' ? 't-title text-fg-strong' : 't-body text-fg'} whitespace-pre-wrap`} dir="auto">{shown}</p>;
}

// Everything an approval covers: the choices with the right one marked, or the
// answer, and the explanation.
function Answers({ item }) {
  const answer = item.answer == null ? '' : String(item.answer);
  return (
    <>
      {item.choices?.length ? (
        <ul className="mt-1">
          {item.choices.map((c, i) => (
            <li key={i} className={`t-label font-normal ${c === answer ? 'text-success' : 'text-fg-muted'}`} dir="auto">
              {c === answer ? '✓ ' : '· '}{c}
            </li>
          ))}
        </ul>
      ) : null}
      {answer && !item.choices?.includes(answer) && <p className="t-caption text-fg-subtle mt-1">الإجابة: {answer}</p>}
      {item.explanation && <p className="t-caption text-fg-subtle mt-1">الشرح: {item.explanation}</p>}
      {item.sourceDetails && <p className="t-caption text-fg-subtle mt-1">المصدر: {item.sourceDetails}</p>}
    </>
  );
}

// ─── Concepts, feed cards and questions sent on their own ─────────────────────
export function OtherItems({ items, onDone, endpoints = ADMIN_REVIEW_ENDPOINTS }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const act = async (item, status) => {
    setBusy(item.contentId); setError(null);
    try {
      await reviewCall(endpoints.decide, { method: 'PATCH', body: { contentId: item.contentId, type: item.type, status } }, endpoints.loginHref);
    } catch (e) { setError(e.message); }
    finally { setBusy(null); onDone(); }
  };
  return (
    <Card padding="none" className="mt-6 overflow-hidden" title={<span className="block px-4 pt-4">عناصر أخرى · {items.length}</span>}>
      {error && <p role="alert" className="px-4 pt-2 t-label text-danger">{error}</p>}
      <ul>
        {items.map((i) => (
          <li key={i.contentId} className="flex items-center gap-3 flex-wrap px-4 py-3 border-t border-line">
            <Badge size="sm">{OTHER_TYPE[i.type]}</Badge>
            <span className="t-caption text-fg-subtle">{SUBJECTS_BY_ID[i.subjectId]?.nameAr}</span>
            <span className="read t-label text-fg flex-1 min-w-0 truncate">{i.label}</span>
            {i.mine ? <Badge size="sm" tone="neutral">عملك — يراجعه غيرك</Badge> : (
              <>
                <Button size="sm" variant="primary" loading={busy === i.contentId} onClick={() => act(i, 'approved')}>اعتماد</Button>
                <Button size="sm" variant="ghost" disabled={busy === i.contentId} onClick={() => act(i, 'draft')}>أعِد مسودة</Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
