# Notifications — an inbox and phone push

**Decided (2026-12-18):** option 1 (an in-app inbox in Mongo) plus option 2
(web push), nothing more. No realtime, no hosted vendor, no WhatsApp yet.
Email stays for applicants, the daily digests and anyone without push.

## Why, and why only this

Today "what is waiting for you" is computed on each visit (NowCard, the
announcement strip, the digests). That is right and stays. What it can't do:

- tell someone who isn't on the site (only email does, and email is slow and
  easy to miss);
- show what happened while they were away (it shows the present, not a history).

The inbox adds the history; push adds the reach. Both cost $0 a month and add
no request to any page load.

**Principles** (from docs/together.md): no counters to chase, no "you haven't
visited in a while", no badges for activity. A notification is something a
person did that concerns you, or something waiting on you. Nothing else.

## What exists and is reused

| Piece | Where | Role |
|---|---|---|
| Event points | `lib/reviewNotify.js`, `api/content/lessons/[id]` (send for review), `api/thanks`, `api/honours`, `lib/appeals.js`, `api/lead/team` (welcome, check-in), `lib/intervention.js`, `lib/releases.js` | Where `notify()` is called, next to the email or announcement already sent there |
| Editor layout | `app/editor/layout.jsx` `standingOf` | Reads `notifAt` and `notifSeenAt` with what it already selects: no new query |
| Dashboard data | `api/contributors/activity` | Refreshes the count when the dashboard reloads |
| `after()` | Next 15 | Push is sent after the response, inside the request that caused it |
| Announcements | `models/announcement.js` | Stay for broadcasts to a team or everyone. Personal ones (welcome, check-in) also go to the inbox (open decision 1) |

## Model

`Notification` (new collection):

- `to` (Contributor id), `kind`, `title`, `body` (one line), `link`,
  `actorName`, `ref` (what it's about, e.g. a lesson contentId), `createdAt`.
- TTL index: deleted after **90 days**.
- Index `{ to: 1, createdAt: -1 }`.
- **Collapse:** a new one with the same `to + kind + ref` newer than the
  person's last look replaces the older one instead of stacking ("3 notes on
  «الخرائط»", not three rows).

`Contributor` gains:

- `notifSeenAt`: when they last opened the inbox. No per-row read flag, so
  opening the drawer is one write, not N.
- `notifAt`: the newest notification's time, set by `notify()`. The dot is
  `notifAt > notifSeenAt` (`shared/inbox.js`), two fields the layout already
  reads, so it costs no query.
- `push`: up to 3 `{ endpoint, keys, ua, at }` (one per device).
- `notifMute`: kinds this person turned off for push (N3).

## Kinds

| Kind | To | Inbox | Push |
|---|---|---|---|
| `lesson.returned` | Lesson owner | ✓ | ✓ |
| `lesson.approved` | Lesson owner | ✓ | open decision 2 |
| `lesson.assigned` | The member a lead assigned it to | ✓ | — |
| `lesson.intervention` | Lesson owner, when a lead steps in or takes over | ✓ | — |
| `review.requested` | Subject's lead(s) | ✓ | ✓ |
| `review.reply` | The other side of a review conversation | ✓ | the reviewer's question only (walk 2026-12-18) |
| `checkin` | The quiet member | ✓ | ✓ |
| `welcome` | The newcomer | ✓ | — |
| `thanks` | Who was thanked | ✓ | — |
| `honour` | Who received a seal, an ijazah, or an event mark (bridge, buddy) | ✓ | — |
| `appeal.decided` | Who appealed | ✓ | — |
| `request.status` | The board: the poster when it's taken or delivered, the helper when it's accepted or sent back | ✓ | — |
| `release.done` / `release.failed` | The lead who asked | ✓ | — |
| `lead.notice` | A lead: an appeal against their decision and its outcome, a raised note the founder settled, a release the founder stopped, the other lead away or back, appointed or removed; their own appointment or removal (walk 2026-12-18) | ✓ | — |
| `member.paused` | The member a lead paused, with the reason and the way to appeal | — (always on) | ✓ |

Not notified: the work marks the daily cron awards in bulk (first lesson,
unit, reached); they show on the profile. Lines name the actor as a noun
(«شكرٌ من سارة», «سؤال من عمر») so they read right for anyone.

Push is kept to four kinds on purpose: waiting on you, or a person asking
after you.

## Delivery

`lib/notify.js`: `notify(toIds, { kind, title, body, link, ref, actorName })`

1. Upserts the inbox rows (collapse rule above). One `bulkWrite`.
2. For push kinds: loads the recipients' `push` (`notifMute` comes in N3), skips quiet
   hours (**23:00–07:00 Sudan time**, inbox only), sends with `web-push`
   inside `after()`. A `404`/`410` from the push service deletes that
   subscription.
3. The push `tag` is `kind:ref`, so a second push on the same lesson replaces
   the first on the phone instead of piling up.

Never throws into the caller: a failed notification never fails the action.

## UI

- **Bell** in the editor sidebar with a dot when unread (no number, per the
  principles). Count from the layout.
- **Drawer**: newest first, grouped «اليوم / هذا الأسبوع / أقدم». Each row is
  a link. Opening it is one request: `GET /api/notifications` returns the list
  and sets `notifSeenAt`.
- **Asking for push**, never on page load. Offered once, at a moment it makes
  sense: after the first «أرسله للمراجعة» («نخبرك على هاتفك حين يردّ
  المراجِع؟»), and for a lead on first opening the review inbox. Always
  available from the drawer's footer. «ليس الآن» is remembered.
- **iPhone**: push works only from a home-screen app (iOS 16.4+). The offer
  says so and shows how, instead of failing silently.

## Phases

Each phase ends at a review gate, as before.

### N0 — Inbox model and `notify()` · built 2026-12-18
Model, TTL, collapse, `lib/notify.js` (inbox only), wired into every kind
above. No UI. Tests: `tests/notify.test.js`; collapse and the TTL index
also checked on a real Mongo.

Where each kind is sent: `lib/reviewNotify.js` (returned, approved,
requested, conversation), `api/content/lessons/[id]` PATCH (requested),
`lib/api/lessons.js` (questions and replies), `api/lead/team` (assigned,
welcome, check-in), `lib/thanks.js`, `lib/honours.js`, `lib/appeals.js`,
`lib/intervention.js`, `lib/needs.js`, `lib/releases.js`.

### N1 — Bell and drawer · built 2026-12-18
The dot from the layout's read and the activity response, the bell, the
drawer, `GET /api/notifications` (`openInbox`: newest 50, marks seen).

- Desktop: the bell sits beside the theme toggle when the sidebar is open,
  under the avatar on the rail.
- Phone: a dot on «المزيد», and «الإشعارات» first in its sheet. The bottom
  bar has no room for a sixth item.
- The drawer is the shared `ui/Drawer` (side sheet, bottom sheet on a
  phone), grouped «اليوم / هذا الأسبوع / أقدم» in Sudan days; new rows are
  tinted with a dot; collapsed rows say «مرتان / 3 مرات».
- Reopening with no new dot shows the list already loaded: no request.
- Fixed in the browser check: the route reads the member session (a founder
  also signed in as admin got an empty inbox), and thanks collapse per person
  (`thanks:<id>`), so «شكرٌ من عمر · مرتان» is really Omar twice.

Files: `shared/inbox.js`, `store/inboxStore.js`,
`components/editor/layout/Inbox.jsx`, `api/notifications/route.js`.

### N2 — Push · built 2026-12-18
`lib/push.js` sends with `web-push` from inside `notify()` for the push kinds
(returned, approved, review requested, check-in), so it runs in the `after()`
the caller already uses. Quiet hours 23:00–07:00 Sudan time (inbox only); a
push undelivered in 12 hours is dropped (`TTL`); `404`/`410` removes the
device. Up to 3 devices a member (`Contributor.push`, not selected by default).

- `public/sw.js`: push and notificationclick only, no caching, no fetch
  handler. A tap focuses an open editor tab and goes to the link.
- `public/nafeer.webmanifest`, linked from the editor layout only: the
  home-screen app an iPhone needs for push.
- `POST/DELETE /api/notifications/push`: keep or forget this device.
- The offer is a strip at the top of the inbox drawer: «فعّل التنبيهات على
  هذا الجهاز», or «أوقفها» once on, or how to add to the home screen on an
  iPhone in Safari, or how to undo a browser «لا». Nothing on page load.
- CSP unchanged: `worker-src` falls back to `script-src 'self'`, and the
  sending is server-side.

**Differs from the plan above:** the offer lives only in the drawer for now.
The moment-based offers (after the first «أرسله للمراجعة», a lead's first
review inbox) and «ليس الآن» are left for N3 with the mutes.

**To turn it on in production** (off until then; the inbox works without it):
`npx web-push generate-vapid-keys`, then in Vercel set
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
`VAPID_SUBJECT=mailto:…`, and redeploy (the public key is built in). Changing
the keys later drops every subscription.

Files: `lib/push.js`, `lib/pushClient.js`, `public/sw.js`,
`public/nafeer.webmanifest`, `api/notifications/push/route.js`.
Tests: `tests/push.test.js`.

### N3 — Control and the signal · built 2026-12-18
- **Muting** on «ملفي», card «الإشعارات»: seven plain groups
  (`shared/inbox.js` MUTE_GROUPS), the two always-on kinds shown locked with
  why. Stored as kinds in `Contributor.notifMute`, saved through
  `PATCH /api/contributors/me`. `notify()` leaves muted people out in the
  lookup it already makes: no extra query. Muted means neither inbox nor
  phone. The same card has this device's push switch.
- **Push at the moment** (`PushNudge`): after sending a lesson for review,
  and on a lead's review inbox. Once per device: the answer, yes or
  «ليس الآن», is kept in the browser (`localStorage`), no request.
- **The number**, on the founder overview, card «هل تصل الإعادات؟»: the
  median time from «أُعيد» to the author's first touch, last 60 days, split
  by whether the author has push on; returns untouched past 3 days counted.
  The first touch is `reviewState.answeredAt`, stamped once by
  `assertCanEditLessons` when the owner writes to a returned lesson (it reads
  the lessons anyway; a return clears it). Only each lesson's latest return
  is kept, so a lesson returned twice counts once.
- **The review email** stays (decision 3). The card says when to drop it:
  once «مع التنبيهات» is steadily faster.

Files: `shared/inbox.js`, `components/profile/NotificationSettings.jsx`,
`components/editor/layout/PushNudge.jsx`, `lib/returnSignal.js`,
`lib/lessonAccess.js`. Tests: `tests/notifyControl.test.js`.

## Free-tier cost

| | Cost |
|---|---|
| Page loads | +0 requests. The count rides the layout and activity queries |
| Drawer open | +1 request |
| Subscribe / unsubscribe | +1 request, once per device |
| Push sending | 0 extra: runs in `after()` of the request that caused it |
| Storage | ~300 bytes a row; 60 people × ~30 a month ≈ 0.5 MB, held 90 days |
| Vendor | none. Browser push services are free; `web-push` is a library |

## Decisions · 2026-12-18

All five agreed as proposed:

1. Welcome and check-in go to both the inbox and the dashboard strip: the
   strip is where they're read, the inbox is the record.
2. Approval is pushed: the moment people most want to hear.
3. The review email stays for people with push, until N3's number says push
   alone is enough.
4. «أُعيد درسك» and «ينتظرك درس للمراجعة» can't be muted: each one has
   someone waiting on it. Every other kind can.
5. The return-to-edit number is the founder's only: it measures the system,
   not a person.
