# Leaving Nafeer

A member or a lead can leave on their own. Designed on the «Nafeer UI pass»
canvas, page «Leaving» (boards LeaveMember, LeaveLead, LeaveAfter).

**Decided (2026-12-13):**
- Leaving needs nobody's approval. The account closes at once.
- They choose how they're remembered: **by name**, marked as having left
  (the public profile stays, with "كان في نفير من … إلى …"), or **as a friend
  with no name** (profile hidden, lessons credited to «أحد أصدقاء بشير»,
  certificate kept but reachable only by its link). Both can be changed by
  replying to the goodbye email; the email says so.
- Their data is kept **14 days**. In that window the link in the goodbye email
  reopens the account as it was. After it, personal data is erased and the only
  way back is a fresh application.
- Their unfinished lessons go back to the curriculum. A lesson in review stays
  with its reviewer and is approved as usual.
- A lead first sees who takes the team: the co-lead, or the owner when there is
  none (plus an optional successor nomination). An optional note goes to
  whoever takes over.
- Not built: a self-chosen break instead of leaving, and a thank-you prompt for
  the lead. Both were offered and set aside.

## How it works

One new status, `left`. Almost everything already keys off `approved`:

| Already true for anyone not `approved` | Where |
|---|---|
| Every request is refused (session ends) | `lib/auth.js` getCurrentUser, `lib/api/guard.js` |
| Their drafts are unclaimed, open to the subject | `lib/lessonAccess.js` ownerDirectory |
| Out of the buddy pool; their newcomer is re-paired on next read | `lib/buddy.js` volunteersFor, `gone()` |
| Not a lead anywhere: reviews go to the co-lead, then the owner | `lib/leadDigest.js`, `lib/api/leadInbox.js` |
| Not in rosters, the Friends list, the subject week | `PUBLIC_FILTER`, `/api/friends` |

So the leave itself is one write plus mail. What is new:

- `Contributor.left`: `at`, `reason` (chip), `note`, `remembered`
  (`named` | `friend`), `returnTokenHash`, `returnUntil`, `erasedAt`, and for a
  lead `leadOf`, `handoffNote`, `nomineeId`.
- `lib/leaving.js`:
  - `leavePreview(user)`: what the dialog shows. Unfinished lessons with what
    becomes of each, the lead step (co-lead or owner, the counts that move),
    whether they guide newcomers.
  - `leave(user, choices)`: status `left`, `sessionVersion` +1, `lead.active`
    off, `buddy.welcomes` off, their open pairings ended, a 14-day return
    token, an audit event, then mail: goodbye to them, a notice to the owners,
    and the handoff note to the co-lead.
  - `reopen(token)`: within 14 days, back to `approved` as they were. The lead
    role is not restored (the owner reappoints, as today). A draft someone
    claimed meanwhile stays with them.
  - `eraseLeft(now)`: past 14 days, clears personal data (email freed for a
    fresh application, WhatsApp, password, demographics, interview answers,
    tokens). `named` keeps name, username, avatar and bio for the public
    profile; `friend` loses those too. Run by the daily cron.
- Public profile: `PUBLIC_FILTER` also admits `left` + `named`, and the page
  shows the "كان في نفير" line. App credits (`appCredits`) name a `friend`
  «أحد أصدقاء بشير».

No new polling, no extra request on any existing page: the dialog reads its
preview when opened, and the rest rides on reads that already happen.

## Phases

Each is reviewed before the next starts.

| Phase | Scope | State |
|---|---|---|
| **LV0: Server** | Model fields, `lib/leaving.js`, `GET/POST /api/contributors/me/leave`, `POST /api/leave/return`, goodbye + owner + co-lead mail, cron erase, tests | ✓ built, checked live on nafeer_dev |
| **LV1: The member's screens** | «ترك نفير» link in the profile, the dialog (member, lead step), `/goodbye`, `/return` | ✓ built, checked in the browser |
| **LV2: What others see** | Lead team page row «غادر», admin person page badge and reason, owner «بانتظار قرارك» row for a team with no lead | ✓ built, checked in the browser |
| **LV3: Remembered** | Public profile "كان في نفير" line (`PROFILE_FILTER`), `friend` credits in the app (`creditName`) and on others' profiles (seals, testimonials) | ✓ built, checked in the browser |

LV2 decided: the co-lead learns by email only, no stored inbox notice; the
team page's «غادروا مؤخراً» shows who left and their open drafts for 30 days.

Privacy (2026-12-13): Nafeer's policy is at `/privacy/nafeer`
(`Nafeer/public/nafeer-privacy.txt`), linked from contributor application,
account and recovery screens, the editor, the footer and the sitemap; `/privacy`
stays Basheer's. It states the 14-day retention and erasure. A friend's photo is
erased with the rest (`eraseLeft`).
