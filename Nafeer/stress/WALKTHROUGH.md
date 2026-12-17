# Persona walkthrough: comms and UX (2026-12-17)

The app was built from HEAD `a1d4ea2` and served on :3100 against `nafeer_stress_dev`.
The data is the dev seed plus `stress/walk-seed.mjs`:
- a newcomer approved today (ليلى),
- a member who has been quiet for 12 days and holds a claimed lesson (أحمد),
- منى's lesson waiting 5 days for review,
- two thanks on منى's work,
- a board request from عمر,
- سارة's own lesson returned to her by خالد.

I walked each person's screens in the browser pane and ran the daily cron to read the emails it sends.

Each person and what they see:
- Newcomer ليلى: `/editor`
- منى: `/editor`
- عمر: `/editor`, then the returned lesson
- أحمد (quiet): `/editor`
- Lead سارة: `/editor`, `/editor/lead`, `/editor/lead/team`, `/editor/board`
- Founder: `/admin/dashboard`, plus the daily emails

## Works great

1. **The first screen always gives one clear next step.**
   - A newcomer gets «خطوتك الأولى» with three numbered steps.
   - عمر gets «أُعيد إليك … ينتظر ملاحظة واحدة · من سارة».
   - منى gets «اعتُمد … وصل الطلاب. شكراً لك.»
   - Nobody has to look for what to do.
2. **The lead's dashboard is the best screen in the app.** The oldest review comes first, with its age: «أُرسل منذ 5 أيام · الأقدم في الصندوق». Below it is a team list with a status on every person, including «هادئ منذ 12 يوماً».
3. **The review inbox splits «دورك / دورهم».** It shows at a glance whose turn it is. Stale drafts appear in «دورهم» with their age.
4. **The notes drawer.** It shows who returned the lesson and when, then «حُسمت 0 من 1», and each note has «ردّ» and «عولجت». It reads as a conversation, not a verdict.
5. **Thanks reach the author.** They show the quoted piece, the giver's name and «أخفِه من ملفي». They feel warm, and nothing is counted.
6. **The return email works.** «أُعيد إليك درسك بملاحظات» links straight to the lesson and says why the email was sent.
7. **Team announcements and «ادعُ متخصصاً» sit on the team page.** They're findable, and the copy is clear.

## Annoying (fix soon)

| # | Who | What happens | Suggested fix |
|---|-----|--------------|---------------|
| A1 | Contributor | «افتح الملاحظات» opens the lesson, but the note stays hidden behind a small «ملاحظة» chip. The first prominent line is «إن رأيت الإعادة غير منصفة: اعتراض…»: the appeal comes before the feedback. | Open the review drawer when someone arrives from the "returned" card (a `?notes=1` link). Move the appeal link inside the drawer, under the notes. |
| A2 | Contributor | منى's lesson has waited 5 days, and her dashboard says nothing about it. Only the subject count «قيد المراجعة 1» shows it. | Add a quiet line: «درسك عند سارة منذ 5 أيام». The lead dashboard already computes this. |
| A3 | Contributor | عمر has a draft untouched for 20 days, yet «بعدها» suggests starting a *new* lesson. أحمد comes back after 12 days to the same «خطوتك الأولى» as a first-day user. | «بعدها» should point to the person's own unfinished draft first. For someone back after more than 7 days, say «أهلاً بعودتك — درسك «…» كما تركته» and offer «أعِده للفريق». |
| A4 | Everyone | The «مدّيت إيدك» share banner shows to every member, leads and veterans included, on every visit until it's closed. | Show it only in the first week, or only once. |
| A5 | Lead | «الجدد ومرافقوهم» counts anyone with no approved lesson as new. It lists عمر, أحمد (three weeks in) and هالة, who is *paused*. | Count someone as new only if they joined less than 30 days ago and aren't paused. |
| A6 | Lead email | The daily digest has two greetings, «مرحباً سارة القائدة، / صباح الخير سارة القائدة،», and a grammar error: «متقدم واحد أجابوا … فيهم». | Drop the second greeting (`lib/leadDigest.js:31`). Make the verb agree with the count. |
| A7 | Lead email | «درس واحد بانتظار مراجعتك» doesn't say how long it has waited. Both leads get the same line with no owner. | Add the oldest wait, e.g. «أقدمه منذ 5 أيام». |
| A8 | Lead | The team list says «آخر نشاط منذ يوم · لا نشاط في 30 يوماً», which contradicts itself. منى's «أثرك» says «لا أرقام بعد» even though she has an approved lesson. | Probably caused by the seed writing no activity rows. Check with real data. If it's real, count approvals and submissions as activity. |
| A9 | Founder | Grammar: «8 أمر ينتظر قرارك», «1 أجابوا على المقابلة». | Use `arCount` as the digest does. |
| A10 | Board | عمر needed a map and had to file it as «مثال من بيئتنا». Drawings go through «طلبات الصور», which is a separate place. | Add «رسم / خريطة» to the board kinds, or point to image requests from the board. |

## Missing (add)

| # | Gap | Why it matters | Smallest version |
|---|-----|----------------|------------------|
| M1 | **No one is available as a buddy, ever.** Buddies must opt in under «ملفي → أرحّب بالجدد», and nobody does. Every newcomer and every lead sees «لا أحد متاح الآن». | It's the warmest feature you have, and at launch it shows as an empty promise on every dashboard. | Ask at the moment it makes sense: when someone's first lesson is approved, add «تحب ترحّب بالجدد؟» to the approval card. Until anyone opts in, hide the buddy line rather than showing «لا أحد». |
| M2 | **A lead can see a quiet member but can't do anything gentle about it.** The only actions are «أسند إليه درساً» and «أوقف التعديل…». | Pausing is the wrong tool, and assigning more work to someone already quiet makes little sense. | Add «اطمئن عليه» to the member's menu: an email from the platform in the lead's words («كيف حالك؟ درسك «…» ينتظرك، أو أعِده للفريق»). Also add «حرّر الدرس» to release the claim. |
| M3 | **Newcomers get no welcome from a person.** ليلى appears in the lead's team list exactly like everyone else. | People join for people. The first 48 hours decide whether they stay. | Mark «جديد · انضمت اليوم» on the lead dashboard row, with a one-click «رحّب بها» that posts to the newcomer's dashboard. |
| M4 | **The founder doesn't see how people are doing.** The overview shows queue counts, coverage and visits, but not how long reviews wait, who has gone quiet, or which newcomers have no buddy. | You're the backstop when a lead is slow. | Add a «الناس» card: the oldest review wait across subjects, the number of quiet members, newcomers without a buddy and board requests open more than 7 days. |
| M5 | **Requesters aren't told the status of their board request.** عمر's dashboard says nothing about it. | A request with no answer makes people feel ignored. | In «ما ينتظرك», add «طلبك «…» مفتوح منذ 3 أيام» and «أخذه …». |
| M6 | **Contributors can't reach their lead.** The dashboard says «القيادة: سارة», but there's nothing to tap: no link, no WhatsApp group. | You chose WhatsApp over chat, but nothing in the app connects to it. | Let a lead set a team WhatsApp link on the team page. Show it next to «القيادة: سارة». |

## Not covered this round

- Mobile layout.
- The applicant journey (`/join` → status page → interview). The seed request failed validation, so I left it for a walk by hand.
- The specialist and widget flow.
- Light theme.
- The founder's 7-item review queue: it's unclear whether those items duplicate the leads' work.

## Fixed 2026-12-17 (uncommitted)

- A1: the "returned" card links with `?review=1` and opens the reviewer's notes. The lesson's banner leads with «اقرأ الملاحظات»; the appeal comes after it.
- A2: «عند المراجِع · أُرسل منذ 5 أيام» appears as a cell on the member's «الآن» card. It isn't counted in the sidebar badge.
- A3: «بعدها» prefers a started draft of the member's own, even one this browser never opened, and names lessons by their title. The returning-member welcome is still open.
- A6, A7: the digest greets once, the verbs agree with the count, and it adds «أُرسل/أقدمها منذ N أيام» from two days on.

## Fixed 2026-12-17, second round (uncommitted)

- A4: the «مدّيت إيدك» note shows only in the first 7 days after joining (`joinedAt` comes from the editor layout's read).
- A5: «الجدد ومرافقوهم» lists only people who joined in the last 30 days or still have a buddy, and never someone paused.
- A9: the founder overview reads «8 أمور تنتظر قرارك» and «متقدم واحد أجاب عن المقابلة».
- Returning member: after 7 or more days away, «الآن» shows «أهلاً بعودتك · غبت 12 يوماً — الدرس 3 من الوحدة 2 كما تركته», with «أعِده للمتاح» and a thank-you once it's handed back.
- M1: a lead, or a member with an approved lesson, is asked once: «تحب ترافق عضواً جديداً…؟». Yes turns on «أرحّب بالجدد»; either answer stops the question coming back (`buddy.askedAt`). The newcomer's «لا أحد متاح الآن» line is gone. The buddy card appears only once someone is matched.
- M2: «اطمئن عليه» appears on a quiet member's row on the lead's dashboard and in the team page menu. The note («سؤال عن حالك») lands on the member's dashboard and in their email, at most once a week per member from any lead. The default text offers «أعِده للمتاح» rather than pressing. Releasing the lesson stays with the member: there is no lead-side "release".
- M3: «جديد · انضم اليوم» with «رحّب به/بها» now depends on the join date (under 7 days), not on whether the person was ever active. Before, opening the editor once hid it.
- M4: the founder overview has a «الناس» card: reviews waiting 2 days or more (per subject, oldest first), newcomers with no buddy, and board requests nobody has taken in 7 days. It appears only when one of these is true.
- M5: the requester's «الآن» card shows each of their board requests: «طلبك على اللوحة · مفتوح منذ 9 أيام», «طلبك عند لينا», or «سلّمك لينا ما طلبت · راجعه». The data comes with the dashboard's existing request.
