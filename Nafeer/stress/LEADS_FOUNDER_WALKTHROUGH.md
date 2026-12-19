# Walkthrough: leads and the founder, the unhappy cases (2026-12-18)

The question: can Nafeer run without the founder in every detail?
To find out, I walked what goes wrong between members, leads and the founder, and looked at who hears about it and who can act.

The app was built from `notify-polish` and served on :3200 against `nafeer_notify_walk_dev`.
The data is the dev seed plus two extra members:
- رامي, who claims lessons and vanishes;
- نادر, the only member in Physics.

The people:
- **Geography leads:** سارة has every permission; خالد has review and team only.
- **Physics lead:** ياسر, alone.
- **Members:** منى and عمر.
- **The founder.**

Every case ran through the app's own routes. After each one I recorded the new inbox rows, the emails printed in the server log, and the dashboard announcements. I then read the founder's overview, leads screen, review queue and that night's digest.

Scripts: `leads.mjs` and `leads2.mjs` in the session scratchpad.

## What holds

- **Nobody reviews their own work.** سارة's own lesson was refused to her (403). A lead can't pause a lead either: «لا يوقف قائدٌ قائداً — هذا للمؤسس».
- **Two leads acting at once can't both win.** خالد approved; سارة's return a moment later got 409, and the lesson stayed approved.
- **The risky permissions stay with the founder unless given.** خالد couldn't:
  - take over a lesson;
  - publish;
  - see applicants.
- **Interventions need a real reason.** «خطأ» was refused, since the minimum is 10 characters. The author is told at once, with the reason, and can appeal.
- **Takeover tells the old owner, with the reason.** رامي got «تولّى قائد الفريق درساً من دروسك».
- **The founder's nightly digest is a good audit.**
  - It lists every lead action per subject, with reasons for pauses, takeovers and interventions.
  - It catches «درس بانتظار المراجعة في فيزياء، ولا قائد للمادة» when the only Physics lead is away.
- **Appeals reach the founder by email**, and appear on the leads screen with the member's own words.

## Where the founder is still needed, and shouldn't be

### A. The escape valves don't close the loop

1. **Upholding an appeal against a return changes nothing.**
   - What happened:
     - The founder upheld منى's appeal: «الأمثلة من الكتاب، تبقى».
     - The lesson stayed returned with سارة's 3 notes open, so منى still couldn't resubmit (409 «بقي 3 …»).
     - سارة was never told she was overruled.
   - Fix: upholding a return closes that round's open notes as the founder (drop, with the resolution as the reply) and tells the lead.
2. **A lead never hears about an appeal against their decision, or how it ended.** Only the member and the founder know. A lead can't learn from being overruled, and may repeat the same return.
3. **An escalated note is a dead end.**
   - What happened:
     - سارة escalated a note after منى pushed back.
     - The founder got no email and nothing in the digest. The note shows only as `escalated` in the founder's review queue.
     - منى isn't told it was escalated.
     - منى can't resubmit while it waits (409).
   - Fix:
     - count escalations in the nightly «ما ينتظرك»;
     - tell the author;
     - don't let an escalated note block resubmitting: it is the founder's to settle now.
4. **The founder's appeal card has no link to the lesson or the review thread.** To judge an appeal, the founder has to go and find the lesson.

### B. Coverage: lessons that reach nobody

5. **A silent lead hides an unreviewed lesson from everyone.** (Found in the code; a co-lead going silent while the other is away was only partly run.)
   - Review requests skip a lead with no activity for 14 days (`isLeadAvailable`).
   - The founder's «ما ينتظرك» counts a subject as led unless its lead is in *away mode* (`ownerWaiting`).
   - So when both leads have gone quiet without setting away mode, new lessons reach no lead, and the founder's digest says nothing.
   - Fix: `ownerWaiting` uses `isLeadAvailable`, the same rule as `reviewersOf`.
6. **A lead's own lesson, with the co-lead away, isn't counted either.**
   - Geography counts as led because سارة is there, but سارة can't review her own lesson.
   - The founder's review queue knows (`leadCover`); the digest doesn't.
   - Fix: count lessons in review whose only available reviewers are their own author.
7. **Away mode tells nobody.** ياسر went away for 10 days. His team and the founder weren't told, and نادر sent a lesson without knowing it would wait. A co-lead isn't told that they're now alone either.
8. **Removing a lead tells nobody, not even the lead.** خالد stopped being a lead silently. سارة wasn't told she is now alone either.
9. **A lead going quiet is visible only as small text.** The leads screen says «آخر نشاط منذ 20 يوماً» with no flag. «هدأوا مؤخراً» lists خالد among members, without saying he is a lead whose silence holds up reviews.

### C. Power without a check

10. **«أسند» moves any lesson, which goes round the intervention rules.**
    - What happened:
      - خالد has no `canIntervene` and wasn't allowed to take over a lesson.
      - Yet with assign, he moved منى's approved lesson to عمر, عمر's draft to منى, and رامي's lesson to منى.
      - He gave no reason, the person who lost the lesson wasn't told, and they can't appeal it.
    - Fix: assign only lessons that are unclaimed or whose owner has gone (left, or paused longer than X). Anything else goes through takeover, which needs `canIntervene` and a reason, and tells the owner.
11. **A paused member isn't told.** عمر got no inbox row and no email. He learns only when a save fails (403 with the reason) or from the banner on his next visit. Pausing someone should reach them once, with the reason and the way to appeal.

### D. Founder → lead feedback

12. **A cancelled release tells the lead nothing.**
    - What happened:
      - The founder cancelled سارة's release with «درس الأنهار فيه رقم خاطئ».
      - سارة wasn't told, and could request again at once.
      - Each request emails the founder again.
    - Fix: tell the lead with the reason. The next request then reads as a reply.
13. **The two-leads race gives the loser a vague message.** «العنصر ليس بانتظار المراجعة» doesn't say that خالد approved it a moment ago.

## Missing: what a lead needs to handle things without the founder

- **A way to ask the founder.** Several refusals say «هذا للمؤسس», but nothing sends it there. A lead should be able to raise something, with a reason. For example:
  - a co-lead who isn't reviewing;
  - a member who plagiarises;
  - a permission they need;
  - a second lead for the subject.

  This should go into the same «ما ينتظرك» as appeals.
- **Cover from outside the subject.** A lone lead (Physics) has no co-lead, so away mode leaves the founder as the only reviewer. A founder-approved list of *cover reviewers* (a trusted lead of another subject, review only) would stop this landing on the founder.
- **Settle what can be settled below the founder.**
  - An appeal against one lead could go first to the co-lead, and reach the founder only when both leads are involved, or there's no co-lead, or the member appeals again.
  - The same goes for escalated notes.
- **Remove, not just pause.** For abuse or plagiarism, a lead can only pause for a set time. Asking the founder to remove someone, with the evidence, belongs in the same channel.
- **Fix something already released.** Only the founder's kill switch exists. A lead with `canPublish` should be able to ship an urgent fix that skips the 24-hour cooldown, held for the founder's OK.

## Missing: what the founder needs to step back

- **One «يحتاجك» list that is complete.** Today, what needs the founder is spread across:
  - the leads screen (appeals);
  - the review queue (escalations, lead cover);
  - the overview (care, quiet);
  - email (appeals, releases).

  One list, also used by the nightly digest, would let the founder handle only that list:
  - open appeals;
  - escalations;
  - uncovered reviews (#5, #6);
  - lead requests;
  - releases waiting;
  - silent leads.
- **Lead health per lead:**
  - median time to first review;
  - returns versus approvals;
  - appeals filed and upheld against them;
  - days silent.

  Upheld appeals and silence are the two signs that a lead needs a conversation. The leads screen already has «آخر 30 يوماً»; these belong there.
- **Clear standing rules, so fewer decisions come up.** For example:
  - when a lead has been silent for 14 days, the co-lead is told, then the founder;
  - when a lead has been away for 10+ days with no co-lead, cover is asked for automatically.

## Fixed (same day, on main)

- **#5, #6:** the founder's «ما ينتظرك» now uses the same rule as review requests (away *or* silent 14 days). It also counts a lead's own lessons when no other lead can review them («درس واحد لقائد جغرافيا بانتظار المراجعة، ولا قائد آخر متاح لمراجعته»).
- **#10:** «أسند» moves only lessons nobody is writing:
  - unowned, the seed's, or a lesson whose owner left;
  - claimed or assigned but never started (no section, still a draft);
  - lessons whose owner is paused or silent 30 days. That owner is told.

  Anything else is refused with a pointer to takeover. The assign dialog shows who holds each lesson.

### Also added, same day

- **The loops close (#1–#4, #11–#13):**
  - An upheld return drops that round's open notes, so the member can resend.
  - The lead hears when someone appeals their decision, with the member's words, and hears the outcome.
  - An escalated note emails the founder and tells the author. It no longer blocks a resend. Once the founder answers or drops it, the lead hears how. The note counts in the digest until then.
  - A paused member gets an inbox row and a push, with the reason and the way to appeal.
  - A cancelled release tells the lead why.
  - The lead who loses a two-leads race hears that the lesson was just approved or returned.
  - The founder's appeal card can open the lesson and its review thread in place.
- **Changes in who leads (#7, #8):**
  - The other lead hears of away mode and the return.
  - Appointing or removing a lead tells that lead and the other lead.
  - A member who sends a lesson while no lead is available is told it waits.
- **Lead → founder channel:**
  - «اطلب من المؤسس» on the team page. Topics: cover while away, a second lead, the other lead not reviewing, a permission, a member, other.
  - Requests are `Appeal` rows of kind `request`, answered on the same card as appeals.
  - A lead refused with «هذا للمؤسس» is pointed there.
- **One «يحتاجك» list:** `leadNeeds()` in lib/leadDigest.js. The nightly «ما ينتظرك» and the overview tiles both read it:
  - open appeals and requests;
  - escalated notes;
  - lessons no lead can review;
  - leads silent without away mode, also flagged on the leads screen.

Decided and built 2026-12-19:
- **Cover reviewers, assigned by the founder** (`lead.covers`, `canCover` in lib/leads.js). Nothing is covered by default, because teams start small. On the leads screen, «يراجع بالنيابة عن» sets up to 3 subjects per lead. The user first named natural pairs (Math ↔ Math science, Quran ↔ Islamic studies, Chemistry ↔ Biology), then chose to have the founder assign cover instead of fixed pairs.
  - When no lead of the subject can review a lesson (away, silent, none, or the only lead wrote it), an assigned lead may review it. This covers review only, not the team.
  - Cover is checked on every request, so it ends as soon as a lead of the subject is back.
  - Cover lessons show in the covering lead's inbox as «بالنيابة».
  - The review request reaches the covering lead.
  - A covered lesson no longer counts in the founder's «يحتاجك».
- **Co-lead first appeals** (`deciderOf` in lib/appeals.js): an appeal against one lead goes to the subject's other lead, if that lead can manage the team and is around. That lead decides it on the team page.
  - The founder gets it when there is no other lead, when the decision was the founder's own, when the member appeals again after the other lead dismissed it, or after `APPEAL_LEAD_DAYS` (3).
  - The founder can decide any open appeal at any time.

Still open:
- Letting a lead with publish rights ship an urgent fix.

Also built 2026-12-19: **a second admin signs by name**.
- The founder (marked `founder` in the admins collection, else the first admin created; `isFounder` in lib/admins.js, read at sign-in) is «المؤسس».
- Any other admin goes by their name (`adminLabel` in lib/adminAuth.js).
- Where a name is shown (review comments and replies, announcements), a purple «الإدارة» badge marks it (components/people/AdminBadge).
- Plain-text notices and emails carry the name only.
- Sentences about who *will* decide («يقرّر فيه المؤسس») still name the founder's role.

## Suggested order

1. **Bugs that lose work silently:** #5, #6, #10. Cheap: the same rule in `ownerWaiting`, and limiting `assign`.
2. **Close the loops:** #1, #2, #3, #11, #12. Each is a `notify()` call or a line in the digest, with no new requests.
3. **Tell people about changes in who leads:** #7, #8.
4. **The lead → founder channel and the single «يحتاجك» list.** These are what let the founder step back. They need a small design first: one `Request` kind of row, or reuse `Appeal` with a `byLead` flag.
5. **Cover reviewers, and co-lead-first appeals.** These are policy choices for the founder.

Free tier: nothing above adds a request to a page load. The digest work is one or two counts on the nightly cron; the founder's list reads rows that already exist.
