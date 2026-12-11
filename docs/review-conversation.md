# Review as a conversation (B with A)

Status: R0–R2 built 2026-12-10/11. R0: note states, replies, escalation. R1:
the conversation home (`components/review/ReviewConversation.jsx`, lead inbox
and owner dashboard). R2: the author's replies in the readiness panel, the
resend blocker that names who is waited on, escalated lessons in the owner's
queue (`getEscalated`). R3: the walk (`components/review/ReviewWalk.jsx`,
`lib/walk.js`): findings first, one screen per section with checkpoints
played, questions, cards, then the decision; drafts per lesson and stamp in
`localStorage`; no «اعتمده» until walked or skipped. R4: the review detail
carries the edits since the last send or return (`edits`, `servedAt`); a walk
of an earlier stamp is reconciled (`reconcileWalk`): changed screens lose
their reaction and are marked «تغيّر»; round 2 walks the changed sections
with «ما تغيّر هنا» قبل/بعد and asks «عولجت؟» per earlier note. R5: single
items grouped per lesson (`type: 'items'`), «اسأله عنها» questions, authors
who left or are paused flagged, and narrow layouts. All phases built.
Boards: the canvas «Nafeer UI pass», Lead page — «Reinvented A», «Reinvented B»
and «B with A · hard cases».

## The idea

Review stops being a form and becomes a conversation between two people:

- **Home is a conversation list**, sorted by whose turn it is (دورك / دورهم),
  not by status tabs. "Returned" and "stale" stop being categories: they are
  conversations waiting on the author.
- **Opening a lesson starts a walk** (concept A): the lead goes screen by
  screen in the student's phone, reacts to each screen, answers checkpoints
  for real, and ends on the checklist and the decision.
- **Notes become messages.** A note quotes the block it is about. The author
  can reply instead of only marking it fixed, and each note has a state.

## Principles

1. **`status` keeps its four values.** Review stays draft → review → approved,
   with "returned" as `reviewState.returned`, exactly as `lib/review.js` has it.
   The Android export, the release flow and the queue learn nothing new.
2. **No new collection for threads.** A conversation is assembled from what
   exists: the lesson's `notes` (review comments, now with replies), its
   `reviewState`, and `LessonHistory` (sent, returned, edited, approved).
3. **Nothing polls** (free-tier budget). A conversation is read when it is
   opened or when «حدّث» is pressed. "دورك" is computed on load.
4. **Only what was read can be approved** — unchanged (`lib/reviewStamp.js`).
   The walk makes that visible instead of failing with a 409.
5. **Four-eyes stays.** A lead's own lesson is a conversation she replies in,
   never one she decides.
6. **One phase at a time, with a review gate after each**, as in U1–U6.

## What exists today (and is reused)

| Piece | Where | Reused for |
|---|---|---|
| Review comments: anchor, round, resolved, resolvedByName | `Lesson.notes` (`noteType: 'review_feedback'`) | Notes in the thread |
| Return rules, 20-comment cap, resend gate | `lib/review.js` | Same rules, with the new note states |
| Read-stamp (`version.contentRev`) | `lib/reviewStamp.js` | Mid-walk change detection |
| Per-change diffs (`from` / `to`) | `LessonHistory` | "What changed" and before/after |
| Inbox data (queue, returned, stale) | `lib/api/leadInbox.js`, `/api/lead/inbox` | The conversation list |
| Lesson review payload (sections, questions, feed, checklist, draftConcepts, held cards) | `lib/api/reviewQueue.js`, `LessonReview.jsx` | Walk content and pre-walk findings |
| Phone rendering and question try-out | `LessonPhone` (exported by `LessonPreviewModal`), `QuestionPhone`, `QuestionTryout` | The walk's phone |
| Resolving a note | `/api/content/lessons/[id]/notes/[noteId]` | Fixed / reply / drop |

## Data changes (R0)

There is no review data to keep (decided 2026-12-10): the schema changes in
place, with no compatibility fields, no migration and no fallbacks for "old"
lessons. Dev data is reseeded.

On each note in `Lesson.notes`:

```
state:    'open' | 'fixed' | 'dropped'     // replaces resolved / resolvedAt / resolvedByName
stateAt, stateByName                        // who moved it last, and when
replies:  [{ authorId, authorName, authorRole, text, at }]   // capped, e.g. 20
escalated: { at, byName } | null           // "اسأل مالك المنصة"
```

- `resolved`, `resolvedAt` and `resolvedByName` are removed, for every note
  type (ordinary notes use `open` / `fixed` too). Their readers move to
  `state` in R0: `lib/review.js`, `lib/waiting.js`, `lib/api/lessons.js`,
  `lib/api/reviewQueue.js`, the notes route, `LessonEditorPage`,
  `LessonReadiness`, `LessonNotesDrawer`, `LessonReview`, `scripts/seed-dev.mjs`
  and the tests in `tests/review.test.js` and `tests/waiting.test.js`.
- A new `noteType: 'message'` holds a free message in the conversation that
  is not about one place (anchor kind `lesson`), e.g. «اسأله عنها» on a stale
  draft, or a word of thanks with an approval.
- **The resend gate** (`assertCanSubmit`) counts notes still `open`.
  `dropped` and `fixed` both free it. A note the author replied to but did not
  fix stays open until the reviewer drops it or the author fixes it.

## Phases

### R0 — Note states and replies (no UI)

- Schema fields above; `lib/review.js` gains `noteState(note)`,
  `openReviewComments` reads `state`, and validators for a reply (length, cap)
  and for who may do what:
  - the author: reply, mark fixed
  - the reviewer of that round (lead or owner): reply, drop, reopen, escalate
  - nobody acts on a note in their own lesson as a reviewer (four-eyes)
- Routes, one write each:
  - the author: `PATCH /api/content/lessons/[id]/notes/[noteId]`
    `{ action: 'fix' | 'unfix' | 'reply' }` (or `{ text }` to edit one's own note)
  - a lead: `PATCH /api/lead/review/[contentId]/notes/[noteId]`
    `{ action: 'reply' | 'drop' | 'reopen' | 'escalate' }`, never on own work
  - the owner: `PATCH /api/admin/review-queue/[contentId]/notes/[noteId]`
    `{ action: 'reply' | 'drop' | 'reopen' }`
- An `AuditEvent` per drop and escalate, as other lead actions do.
- Tests: the gate with mixed states, permission matrix, reply cap.
- Reseed `nafeer_dev` with `scripts/seed-dev.mjs` so the dev personas carry
  the new fields.

**Review gate:** rules and tests only.

### R1 — The conversation home

- `/editor/lead` becomes the conversation list:
  - **دورك**: lessons and items waiting for review, oldest first, each with
    author, size and round, plus «عالجت X من Y» for round 2.
  - **دورهم**: returned and not yet resent, and stale drafts, with how long
    they have waited.
  - **انتهت هذا الأسبوع**: approved in the last 7 days.
- `/api/lead/inbox` adds, per row, the last event (who, what, when) and
  whose turn it is. Still one request, no new queries per row beyond what the
  inbox makes today.
- **The thread view**: one call, `/api/lead/review/[contentId]/thread`,
  returns the lesson's review notes with replies, `reviewState`, and the
  `LessonHistory` events since round 1 (sent, returned, edited, approved).
  Rounds are dividers; the author's edits show as before / after messages.
- **Replies and decisions**: the composer quotes a block, sends a note or a
  message, and holds «رجّعه» and «اعتمده». The checklist still locks approval.
  The approve and return calls stay the ones `LessonReview` uses today.
- **The lead's own lesson** shows under دورهم, read-only for decisions, with
  the other lead or the owner as the other side.
- The owner's dashboard review uses the same component with the admin
  endpoints, as `LessonReview` does now.
- `LessonReview` stays for the reading part until R3 replaces it with the
  walk, then is deleted.

**Review gate:** the list and the thread with real dev data (سارة, عمر).

### R2 — The author's side

- The lesson editor's notes drawer shows the same thread, newest round first.
- Per note: «عولجت» (as today), and **«ردّ»** without fixing.
- The send-for-review button explains what blocks it: "بقيت ملاحظتان مفتوحتان،
  واحدة منهما ردّيتِ عليها وتنتظر سارة".
- **Disputes**: a note the author replied to shows the reviewer
  «اقتنعت، أسقط الملاحظة» / «ما زالت قائمة» / «اسأل مالك المنصة».
  Escalated notes appear in the owner's review queue with the thread.

**Review gate:** a full round trip between عمر and سارة, including one
dispute and one drop.

### R3 — The walk

- Opening a lesson from a conversation starts the walk (concept A): the
  phone in the middle, the trail on one side, reactions on the other
  (تمام / عندي ملاحظة / خطأ في المعلومة).
- **Before the walk**, findings the phone hides:
  - empty summary, hook, section or block
  - what will not ship with the lesson if approved now: draft concepts
    (`draftConcepts`), held feed cards, image requests not accepted (U6)
  - question types that cannot be played (order, match, image marker, table,
    compare, short answer) — shown with their answers, read-only

  The lead can return the lesson from there without walking.
- **Checkpoints are answered for real.** A wrong first answer offers
  «حوّلها لملاحظة».
- **Drafts**: notes taken during the walk are drafts until sent, kept in
  `localStorage` per lesson and stamp, so a reload or an expired session
  loses nothing and costs no writes.
- The checklist is the last screen; the decision follows it. A lead who
  stopped halfway sees no «اعتمده».
- «تخطَّ المشي» stays available: a short lesson does not have to be walked.

**Review gate:** walk U2_L2 and U1_L3 end to end; every question type.

### R4 — Changes

- **Mid-walk change**: «حدّث» or the next note save compares the stamp. If it
  moved, the screens changed since the walk began (from `LessonHistory`) are
  marked, notes are kept, and approval waits until they are walked again.
  The server's 409 stays as the last guard.
- **Round 2 walks only what changed** since `reviewState.returnedAt`, with a
  قبل / بعد toggle from the history diffs, and asks «عولجت؟» for each earlier
  note (yes → fixed confirmed, no → reopen). «امشِ الدرس كاملاً» stays.
- *As built:* «لا» does not reopen the old note — reopened, it would sit in a
  round the resend gate no longer checks. It becomes a draft note of the new
  round («لم تُعالج بعد: …») and holds the approval until the lesson goes
  back. Question and card edits are not in `LessonHistory`, so a
  changes-only walk leaves them to «امشِ الدرس كاملاً»; a change the history
  cannot place (a checkpoint) marks every section.

**Review gate:** edit a lesson in a second browser while walking it; a full
round 2.

### R5 — Single items, small screens and the small cases

- **Single items** (concepts, feed cards, questions sent alone) group under
  their lesson's conversation, or under «عناصر منفردة» when they have none.
  Thirty cards are one conversation, decided one by one or all at once.
- **Narrow screens** (under 1200px): conversation and lesson become two tabs,
  the phone fills the width, reactions sit in a bar under it, the trail folds
  into one line.
- **Small cases**:
  - nothing waiting: دورك empty, دورهم still shown
  - a paused or removed lead: her open conversations show to the other lead
    or the owner
  - an author who left the team: «أغلق المحادثة» or «انقل الدرس» (the lead's
    assign action in team-leads.md)
  - an approved lesson changed after release: a new round in the same
    conversation

**Review gate:** the six panels of «B with A · hard cases» each reproduced.

*As built:*
- Single items group by `lessonContentId` while their lesson is not itself
  in review (`itemGroups` in lib/api/leadInbox.js); concepts and items whose
  lesson is gone fall under «عناصر منفردة». «اعتمد الكل» approves one by one,
  so a refusal leaves the rest decided and is shown.
- «اسأله عنها» is a `message` note of the current round, sent at once from
  the walk's note composer (POST `/api/lead/review/[id]/notes`, and the
  owner's twin). It shows in the thread as «سؤال» / «أجاب», to the author in
  the readiness panel with «ردّ», never blocks a resend, is never «fixed».
- An author who is no longer an approved member of the subject is «غادر»,
  a paused one «أُوقف» (`authorState`); the conversation says what a return
  means now and links the team page's assign. No separate «أغلق المحادثة»:
  approving or reassigning closes it.
- Narrow: below 1024px the inbox shows the list or the conversation, with
  «المحادثات» to go back. The walk sits beside the list, so its three
  columns need 1536px; from 1280px the trail folds into one line, and below
  that the reactions become a bar at the bottom (above the phone nav).
- Not built: an approved lesson changed after release opens a new round
  through the existing resend, untested here; a paused lead's conversations
  were already visible to the other lead and the owner (the inbox is per
  subject).

## Free-tier cost

- No polling, no new collection, no cron.
- The list: the inbox request as today, plus a projection of each lesson's
  last note.
- A thread: one lesson read plus one `LessonHistory` query, newest first,
  limited to the rounds shown.
- A reply, drop or fix: one update. Walk drafts: none (browser storage).

## Open decisions

1. **Can the author drop a note?** Proposed: no. Only the reviewer drops; the
   author fixes or replies.
2. **Who settles a dispute?** Proposed: the platform owner, from the
   escalated note in their review queue.
3. **Walk drafts on the server?** Proposed: browser only. A lead who switches
   device mid-walk starts the walk again, keeping sent notes.
4. **Comments on single items.** Concepts, feed cards and questions have no
   `notes` today. Either they gain the same review-note shape, or their
   return carries one reason (as image requests do in U6). Proposed: one
   reason, chips plus text.
5. **Is the walk required?** Proposed: no. It is how a lesson opens, with
   «تخطَّ المشي» for short lessons and for leads who prefer reading.
6. **«اسأله عنها» on stale drafts** has no notification to ride on. Proposed:
   a `message` note the author sees next time they open the lesson; email
   later, if the mail digest grows a contributor side.
