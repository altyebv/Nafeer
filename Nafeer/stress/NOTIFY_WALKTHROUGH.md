# Persona walkthrough: notifications (2026-12-18)

The app was built from main `02f2305` and served on :3200 against `nafeer_notify_walk_dev`.
The data is the dev seed plus one newcomer (ليلى).
Pushes went to a local sink on :8443 with real encryption keys:
- منى has a phone and a laptop;
- عمر has a phone and an old phone that answers 410;
- سارة has a phone;
- خالد and ليلى have none.

A week was acted out through the app's own routes, and each phase's rows were moved back to the day it happened:
- **6 days ago:** سارة welcomes ليلى and assigns her a lesson.
- **3 days ago:**
  - سارة returns منى's lesson with 3 comments;
  - خالد, عمر (twice) and ليلى thank منى;
  - سارة checks in on عمر.
- **Yesterday:**
  - منى answers a note;
  - سارة gives منى a seal.
- **Today:**
  - خالد returns سارة's own lesson;
  - عمر sends a lesson, سارة asks him a question, he replies, and خالد approves it;
  - عمر posts a board need, which منى takes and delivers;
  - منى fixes her notes and sends her lesson back;
  - the founder returns it again.

I then opened each person's bell, drawer and links in the browser pane, at desktop and phone width. I also opened the founder's overview and read the pushes log and the printed emails.

## Solid

1. **The drawer reads like a week in the team.** Rows are grouped «اليوم / هذا الأسبوع», with relative times and an icon per kind. The dot clears when the drawer opens, and the rows stay unread-tinted, so you can still see what was new.
2. **Each row says who, what and which lesson in one line.** For example: «أُعيد «المناخ وعناصره» إليك — مع ملاحظة واحدة من خالد القائد الثاني». A resubmission reads «عاد بعد التعديل», not a second «ينتظر مراجعتك», so a lead knows it is round 2.
3. **Thanks are per person.** خالد, عمر and ليلى are three rows. عمر's second thanks folds into his own row as «مرتان». منى's drawer feels warm, not spammy.
4. **The author's links land in the right place.**
   - A return opens the lesson with `?review=1`, so the readiness/review panel is open.
   - An approval opens the lesson.
   - A seal or a thanks opens the profile.
5. **Push did exactly what was agreed.**
   - Return, approval, review request and check-in were pushed.
   - Thanks, seals, replies and the welcome were not.
   - A return went to both of منى's devices.
   - The 410 device was dropped on its first failure: عمر went from 2 devices to 1.
   - TTL is 12h.
   - Nobody was pushed for their own action. سارة sent nothing and was pushed only for خالد's return and for others' requests.
6. **A lead on the receiving end gets the member's experience.** سارة got «أُعيد «المناخ وعناصره» إليك» like anyone else. Her dashboard shows the same two things as her drawer (one to review, her own lesson returned), so the two surfaces agree.
7. **The resubmit gate holds.** منى could not send back with 4 open notes (409 «بقي 4 …»). Once she answered them, the leads got «عاد بعد التعديل».
8. **The founder card «هل تصل الإعادات؟» works on real data.** It showed 36 hours from return to first fix, 2 lessons with push, and none without. It is too few lessons to judge yet, which is what the card's note says.

## Annoying (fix soon)

| # | What | Where it bites | Fix |
|---|------|----------------|-----|
| 1 | **«مع ملاحظتان من المؤسس»**: after «مع» it must be «ملاحظتين». It shows on every return with exactly 2 comments. | منى's drawer and her phone | `notesCount` in `lib/reviewNotify.js`: return «ملاحظتين» (the line is always «مع …»). |
| 2 | **The return email says «وترك 4 ملاحظة»** and «1 ملاحظة». It uses its own wording, not `notesCount`. | Every return email | `email/templates/lesson_reviewed.js:23`: use `notesCount`. |
| 3 | **A lead's rows all open `/editor/lead`, which selects the oldest waiting lesson.** Tapping «ردّ من عمر … في «الأنهار في السودان»» opened منى's lesson. | Every lead row: requests and replies | Link to `/editor/lead?c=<contentId>` and have `useOpenConversation` take it. |
| 4 | **A request stays «ينتظر مراجعتك» after someone else decided it.** خالد approved «الأنهار في السودان» minutes later. سارة's row still asks her to review it, and so did the founder's return. | Co-leads: two leads get every request | When a lesson is decided, drop the other reviewers' unread `review.requested` rows for that ref (one `deleteMany`, no extra reads). Or rewrite them as «راجعه خالد». |
| 5 | **The board's «take» and «deliver» fold into one row with «مرتان».** It reads as if it was delivered twice. | عمر's drawer | Don't count when the row's title changes, or give take and deliver their own refs. |
| 6 | **On a phone the bell is inside «المزيد».** The only sign is a small dot on «المزيد», beside a louder «3» on «الرئيسية». | Every member on a phone, which is most of them | Put the bell in the top bar on mobile, or show the dot on the avatar the bottom bar already has. |
| 7 | **«المتصفح يمنع التنبيهات هنا …» sits on top of the drawer for good** once someone has said no. | People who blocked notifications | Show it once, or fold it into a small line at the bottom. |
| 8 | **A thanks title quotes the block's caption.** It shows «شكرٌ من ليلى على «مثال»». | Example and note blocks | Use the block's text when the caption is a generic label. |

## Missing (add)

1. **Push the lead's question to the author.** «سؤال من سارة عن «الأنهار في السودان»» waits on the author, like a small return, but it lives only in the inbox. If عمر doesn't open the editor, the review conversation stalls. Push `review.reply` only when `asking` is true; the author's replies stay quiet.
2. **Offer push to a newcomer before their first send.** Today the offer appears after a first send for review, or on the lead inbox. ليلى got a welcome and an assignment and has no way to hear of them on her phone. Show `PushOffer` in the drawer's empty or welcome state, or on the first-steps card.
3. **Tell the founder when a lead has already reached out.** «هدأوا مؤخراً» offers «ذكّره» for ليلى, whom سارة welcomed and assigned 6 days ago, so the founder may nudge on top of the lead. The card could say «رحّبت بها سارة منذ 6 أيام» from the welcome/check-in row, which it can read in the same query. Two more things on that card:
   - its header says «بلا نشاط منذ 14 يوماً» while she joined 7 days ago;
   - «منذ انضمامه» should be gender-neutral, e.g. «لم يبدأ بعد · انضمّ منذ 7 أيام».
4. **Keep a lead's past rows on track when they are decided elsewhere.** This is the same as #4 above. It matters more as teams get co-leads, because then every request is doubled.

## Not covered this round

- **Quiet hours.** The walk ran at about 17:30 Khartoum, so every push went out at once. The 23–07 hold is covered by unit tests only.
- **Real phones.** The sink checks delivery and encryption, not how the notification looks on Android or iOS, or what a tap does.
- **Muting.** The settings screen was walked in N2. Here no one muted anything.
- **A real burst of review requests.** عمر had only one sendable draft; the other was gated by an open comment. Each request is its own row; with 5 at once a lead would get 5 rows and 5 pushes.

## Dynamics, in short

The loop that matters, return → fix → back, now reaches people where they are, and the rows read like a team talking.

The weak spots are all on the lead's side:
- links that don't land on the lesson;
- requests that stay open after a co-lead acted;
- questions that never reach the phone.

Fix #1–#4 and «Missing» #1, and a lead's bell becomes a to-do list they can trust.

## Fixed (2026-12-18, branch `notify-polish`), checked on a replay of the same week

- **#1, #2:** `notesCount` moved to `shared/inbox.js`. It now says «ملاحظتين», and the return email uses it too: «وترك ملاحظتين».
- **#3:** lead rows link to `/editor/lead?c=<contentId>`, which opens that conversation, also when tapped while already on the page.
- **#4:** when a lesson is decided, every lead's `review.requested` row on it becomes «اعتُمد «…» / أُعيد «…» بملاحظات — بمراجعة خالد». This is one `updateMany`, and `at` is unchanged, so nothing comes back as new.
- **#5:** board steps have their own refs (`<id>:taken`, `:delivered`, …), so they show as two rows, not «مرتان».
- **#6:** on a phone, while something is unread, a bell floats at the top corner and goes once the drawer is opened. Not in the lesson editor, whose header owns that corner.
- **#7:** the drawer's top line is only for what asks for a choice (turn on, install on iPhone). «مفعّلة» and «المتصفح يمنع» moved to the end of the list.
- **#8:** not a bug. That block is a heading whose text really is «مثال».

## Added (2026-12-18, branch `notify-polish`)

- **Missing #1:** the reviewer's question reaches the author's phone. `notify()` takes `push` per notification, and `notifyConversation` sets it when `asking`. The author's replies stay in the inbox.
- **Missing #2:** a newcomer's dashboard (the «خطوتك الأولى» days) offers push with `PushNudge`. It is offered once per device and adds no request.
- **Missing #3:** «هدأوا مؤخراً» (now `lib/quietPeople.js`):
  - Someone who never started counts from the day they joined, so a one-week newcomer isn't "quiet" and the card's «14 يوماً» is true.
  - Each person shows the latest welcome or check-in from their lead, e.g. «ترحيب من سارة منذ 6 أيام». This is one aggregate on the inbox rows, and only when someone is quiet.
  - The wording is neutral: «لا نشاط بعد · الانضمام منذ…» and the button «تذكير».
