# Together — contributors beyond their subject

Status, 2026-12-11: C0 (colleagues' thanks), C1 (the shared picture), C2
(profile and honours), C3 (the board) and C4 (contributors who aren't
authors) built, waiting for their review gate; C5 (widgets) built 2026-12-12, waiting for its
review gate; C6 (the buddy) built 2026-12-12, waiting for its review gate; C7 paused
2026-12-12 by the owner (board drawn, nothing built). Phases C0–C7 with a review
gate after each. Checked against `docs/contract.md` as of
`81f6d0e` (lesson credits, §4 WIDGET).

## The problem

A contributor opens the editor and sees one subject: their lessons, their
lead, their queue. Nothing tells them that dozens of others are writing the
rest of the book. Volunteers have no salary to make up for that isolation.
And some contributors have no place at all: a developer who could build a
widget, an illustrator, a language reviewer — Nafeer only knows "member of a
subject".

## The idea

People meet through each other's work, not through a chat. WhatsApp already
carries the talk; Nafeer holds the work, so every interaction here is built
on something someone made:

- **Thanks** on a block: a one-line «شكراً على هذا» that reaches its author.
- **A shared picture of progress**: every subject's bar, this week's moments.
- **The board**: a team's specific needs («نحتاج») and links between subjects
  («جسر»), picked up by anyone with the skill.
- **Contributors who aren't authors**: a skill instead of a subject, their own
  workspace, credit on the piece they made. Widget developers first.
- **Recognition, not gamification**: seals that mark something real, given by
  facts or by people, collected on the profile and a verifiable certificate.
- **A buddy** from another subject for every newcomer.
- **«درس الأسبوع»**: one lesson a week, chosen by the leads.

## Principles

1. **No chat infrastructure.** No threads, no DMs, no feed of every edit.
   Talking stays in WhatsApp; Nafeer links to the work.
2. **Recognition, not gamification.** No points, levels, streaks, leaderboards
   or progress bars toward the next badge. Honors mark impact, not volume; they
   are rare, tell their story, and are never lost.
3. **Nobody is ranked or exposed.** No comparison between people or subjects.
   Who went quiet is the lead's business only. Every public part of a profile
   can be hidden by its owner.
4. **Credit belongs to the piece of work.** A map, a widget, a language pass is
   credited where it lives, and the profile is assembled from those credits.
5. **Consent across teams.** Nothing lands in another team's lesson without
   that team accepting it (a bridge, a delivered need).
6. **Nothing polls** (free-tier budget). Shared numbers are computed on an
   event or by the existing cron and read as one small document.
7. **One phase at a time, with a review gate after each.**

## What exists today (and is reused)

| Piece | Where | Reused for |
|---|---|---|
| Public profile, stats, `bio` | `app/contributor/[username]`, `ProfileView.jsx`, `/api/contributors/public` | The profile (C2) |
| Badges by thresholds (count tiers, hours, streaks) | `lib/contributorBadges.js` | Replaced by seals (C2) — see open decisions |
| Credits per lesson `{contributorId, name, kind, at}` | `Lesson.credits`, `lib/credits.js` (`author`, `editor`, `reviewer`) | New kinds `helper`, `developer` (C3, C5) |
| Image requests (empty block + note, owner uploads) | `lib/imageRequests.js`, block `metadata.imageRequest` | The first kind of need on the board (C3) |
| `WIDGET` block type, stored and shown read-only (contract §4, gap G3) | `lib/models/Block.js` | Made editable, and new widgets requested (C5) |
| App credits on publish (`appCredits`) | `lib/credits.js`, `publishSubject.js` | Helpers and developers named to students (C3, C5) |
| Announcements to a subject or a person | `lib/models/announcement.js` | Moments on the dashboard, assignment-style notices |
| Share cards («the reaching hand») | `docs/share-cards.md` | The profile's moment cards and the certificate's look |
| Lesson preview | `LessonPhone` | «درس الأسبوع» (C7), widget screen in the walk (C5) |
| Cron | `app/api/cron` | The progress snapshot (C1) |
| Audit log | `lib/audit.js` | Seals given, ijazahs, needs accepted |

On Basheer's side (`docs/contract.md`):

- **Lesson credits ship to students** (§6, 2026-12-11). A lesson's `credits`
  (`AUTHOR`, `EDITOR`, `REVIEWER`, built by `appCredits` in `lib/credits.js`)
  are named at the foot of its last page, and a student who finishes it can
  say «شكراً», counted per lesson as `thanksCount` beside `firstViewCount` in
  `aggregates_lessons`. An unknown role still credits the person, as «مشاركة».
- **Widgets are app assets, not lesson content** (§4). A WIDGET block names a
  folder under the app's `assets/widgets/` and passes it `params`, a `title`,
  a `still` and an optional `task`. The HTML, CSS and JS ship inside a Basheer
  build, sandboxed and sanitized, on a shared kit that enforces the design
  code. A name that does not match is not shown.
- Student-usage feedback (how students interact with each lesson) is being
  built there; it feeds «أثرك» and «وصل إلى الطلاب».

## Phases

### C0 — Thanks

The smallest piece, and pure encouragement. Two sources, shown together:

- **From students**: Basheer's «شكراً» at the end of a lesson, `thanksCount`
  per lesson (contract §6). Nafeer shows each credited person the thanks
  their lessons received («شكرك 42 طالباً على "مقياس الرسم"»). How the counts
  come back to Nafeer is open decision 6; until then this half waits.
- **From colleagues**, built here:

  - Anyone signed in, reading a lesson anywhere (preview, review walk, another
    subject), can leave «شكراً على هذا» on a section or block, with an optional
    one line (≤ 140). One per person per target; no replies.
  - It reaches whoever made that piece: the block's author, or the credited
    helper/developer when the block is theirs. Never yourself.
  - The author sees new thanks on their dashboard, loaded with what the
    dashboard already fetches (no new request), and a count on the profile.
  - The author can hide any single thanks line.

Data: `Thanks { fromId, toIds[], target: {kind, id, lessonId, subjectId},
text, hidden, at }`, unique `(fromId, target.kind, target.id)`.

**Built (2026-12-11).** `lib/models/Thanks.js`, `lib/thanks.js`,
`POST`/`PATCH /api/thanks`; the button is `components/editor/lesson/ThankButton.jsx`
on `LessonPhone` (`thanks` prop) in the read-only lesson, the preview and the
review walk; «شكر وصلك» is `dashboard/ThanksCard.jsx`, read with
`/api/contributors/activity`; the profile shows «شكره زملاؤه N مرة» (hidden
ones not counted). Where it differs from the plan:

- Thanks reach real, approved people only (`REAL_PEOPLE`): a piece the seed
  actor made (a scaffold from the book's contents) says «لا أحد يصله الشكر».
- Nothing is fetched to draw the button, so a piece thanked on an earlier
  visit shows the button again and answers «شكرته من قبل».
- "Another subject" waits: members can only open their own subject's lessons.
- The credited helper/developer as receiver comes with C3/C5; today it is the
  block's or section's `createdBy`.

### C1 — The shared picture

A strip at the top of every member's dashboard, linking to a full page
(«المسيرة»).

- Every subject as a bar: lessons approved out of planned (the TOC import
  gives "planned"). Your subject is one bar among many, not highlighted
  against the others.
- This week, in plain lines: «اعتُمد 12 درساً في 5 مواد», «انضم 3 أعضاء».
- Moments, not activity: a unit finished, someone's first approved lesson, a
  team that cleared its review queue, a widget delivered. First names only,
  per the profile's visibility setting.
- 👏 on a moment — a thanks (C0) whose target is the moment.
- A lead can post one line about their team (an announcement shown here).

Data: one `CommunitySnapshot` document, rebuilt by the cron hourly and, cheaply,
after an approval (`after()`); moments kept to the last 30 days.

**Built (2026-12-11).** `lib/models/CommunitySnapshot.js`, `lib/community.js`,
the strip `components/together/CommunityStrip.jsx` (on the dashboard's own
request), the page `/editor/together` (`components/together/JourneyPage.jsx`),
leads' «اعرضه في المسيرة» on the team page (`Announcement.community`, 200
characters). Where it differs from the plan:

- The cron runs once a day (Vercel's free plan), so "hourly" is: a reader who
  finds the snapshot older than an hour gets it as it is, and it is rebuilt
  after the response. An approval or a lead's line only marks it stale.
- Moments built: someone's first approved lesson, a unit finished. "A team
  cleared its review queue" needs an event to be told from a quiet queue, and
  "a widget delivered" comes with C5.
- «انضم» counts from `Contributor.onboardedAt`, new: members who joined
  before it was added are not counted.
- 👏 is a thanks on the moment; its count is kept on the snapshot and
  recounted on every rebuild.
- Names are first names; hiding one's name from moments comes with the
  profile's visibility settings (C2).

### C2 — The profile and seals

The profile becomes the record of what someone gave, in their own voice
(as the share cards decided).

**Honours** (seals, أختام, in the data) replace the threshold badges. Three kinds:

1. *Marks of the work* — automatic, from facts:
   «أول درس معتمد», «أتمّ وحدة», «درس الأسبوع» (C7), «جسر» (helped another
   subject, C3), «مرافق» (guided a newcomer, C6), «وصل إلى الطلاب» (the lesson
   is in a published release; the students-reached figure from Basheer's
   feedback when it arrives).
2. *Seals given by people* — any colleague or lead gives one, with one line
   on why: «وسام العون», «وسام الإتقان», «وسام الصبر». At most 3 given per
   person per month, so they keep their meaning. Audited.
3. *Marks of service* — «من المؤسسين» (joined before launch, can never be
   earned again) and editions («شارك في طبعة 2027»).

Each opens to its story: who, when, why.

**The look (chosen 2026-12-11): medallions in Basheer's art.** Round
medallions in the share cards' style, cream figures on flat orange, one
illustration per honour, generated from the logo as the share cards were
(`docs/share-cards.md`), never hand-drawn. The kind shows in the frame, not
the colour: a cream ring for marks of the work, the giver's name on a cream
band under the medallion for seals given by people, a double ring for marks
of service. The ijazah is a cream card with the lead's words, shown above the
medallions. 96px on the profile, 26–28px beside the words in moments and
lists, printed as is on the certificate. Earning one offers a share card in
the same art, in the contributor's voice, never posted for them.

**The art (done 2026-12-11).** Generated as one 3×3 sheet
(`docs/honours-sheet.webp`, version 2 of two: the figures' ribbons form the
ring), cut into 512px cells in `Nafeer/public/honours/`: `first-lesson`,
`unit`, `reached`, `lesson-of-week`, `bridge`, `buddy`, `from-people` (one
picture for all seals from people), `edition`, `ijazah`. Founding member uses
the logo. A new honour later gets a cell generated in the same style, with
the sheet attached as reference. A line-art stamp/khatam/cartouche set was
drawn first and rejected; version 1 of the sheet (scenes in a circle) was set
aside.

**Testimonials.** A colleague writes one sentence about another. The person it
is about approves it before it shows; one per writer per person; no ratings.

**Ijazah (إجازة).** A lead grants one to a member for real, sustained work in
the subject — "I vouch for this person's work in geography". Shown as its own
mark with the lead's name and words.

**Certificate.** A printable, verifiable page at a link anyone can open: the
contributor's lessons, subjects, period, seals and ijazahs. For CVs and
scholarship applications. The owner can revoke it (a removed member).

**Visibility.** Each part (stats, thanks lines, seals, testimonials) can be
hidden by its owner. The default needs the privacy policy's answer first.

Data: `Seal { kind, toId, fromId|null, reason, ref, at }`, `Testimonial
{ fromId, toId, text, approvedAt|null }`, ijazah as a seal of kind `ijazah`
with `subjectId`, `Contributor.certificateToken`, `Contributor.profileHidden`.

**Built (2026-12-11).** Decisions 1 and 3 answered: the threshold badges are
retired (`lib/contributorBadges.js` deleted, with the profile's streak, rank
and founding-crown chips), and every part of a profile is public until its
owner hides it. Pieces: `lib/models/Seal.js`, `lib/models/Testimonial.js`,
`lib/honours.js`, `/api/honours`, `components/honours/` (Medallion, the shelf
and its story dialog, the give dialogs, «ملفي»'s side), `/certificate/<token>`.
How it works and where it differs:

- Marks of the work and of service are awarded by the daily cron and by
  «المسيرة»'s hourly rebuild (`awardWorkHonours`, idempotent): «أول درس»,
  «أتمّ وحدة» (every author of a unit whose lessons are all approved),
  «وصل للطلاب» (a lesson approved before its subject's last real publish:
  `Subject.lastPublishedAt`, stamped by `publishSubject`), «من المؤسسين»
  (everyone until `FOUNDING_UNTIL` in `lib/honours.js` is set at launch).
  «درس الأسبوع», «جسر» and «مرافق» come with C7, C3 and C6; editions with
  decision 5.
- Seals from people: «وسام العون», «وسام الإتقان», «وسام الصبر», one picture
  for all three with the giver's first name on the band; a reason of 10–140
  characters; 3 a calendar month (UTC); audited as `seal.give`.
- The ijazah: a lead with `canReview` in the member's subject, 20–280
  characters, once per lead per member; audited as `ijazah.grant` and in the
  owner's digest.
- Testimonials: one sentence, 10–200 characters, shown once its subject
  approves it on «ملفي».
- «ملفي» shows pending testimonials, every honour with a hide switch, the four
  parts' switches (honours, testimonials, thanks count, stats) and the
  certificate link (make, copy, revoke). Hidden stats are not sent at all.
- The certificate is read live, never indexed, and says nothing once its link
  is revoked or the member is no longer approved. An owner's revoke for a
  removed member is that status, not a separate button.
- Not yet: the share card offered on earning an honour.

### C3 — The board

One board, two kinds of post, each a small specific ask that lands on another
team.

- **«نحتاج»** — a need tied to a lesson or block: a drawing, a language check,
  a local example, a widget (C5), something else. Posted by a member or lead
  of the subject. Open image requests appear here as needs of kind `image`
  (the block stays the source; only who can deliver widens — see C4).
- **«جسر»** — "this concept meets one of yours". Proposed by anyone; becomes a
  link between the two concepts only when the other subject's lead accepts.
- A need moves open → taken → delivered → accepted (or closed). The subject's
  lead or the lesson's owner accepts the delivery. Whoever delivered is
  credited on the lesson with kind `helper` (or `developer`), so students see
  their name too: `appCredits` sends a new role, which current builds show as
  «مشاركة» (no `minVersionCode` change). A proper label («رسم»، «تدقيق
  لغوي») needs Basheer to know the role first.
- Filtered by skill and subject; your own subject's needs first.

Data: `Need { kind, subjectId, lessonId, blockId?, text, skill, status,
postedBy, takenBy, takenAt, deliveredAt, acceptedBy, at }`, `Concept.related[]`
for accepted bridges, `CREDIT_KINDS` gains `helper`, `developer`.

**Built (2026-12-11).** «اللوحة» at `/editor/board` (nav), `lib/needs.js`
(`lib/board.js` was already the lessons list's states), `lib/models/Need.js`,
`lib/models/Bridge.js`, `/api/board`, `components/together/BoardPage.jsx` and
`AskHelpDialog.jsx`. How it works and where it differs:

- A need is posted from the lesson editor's «المزيد» → «اطلب مساعدة», by a
  member of the lesson's subject: a kind (`language` تدقيق لغوي, `check`
  تدقيق علمي, `example` مثال من بيئتنا, `widget`, `other`) and 10–400
  characters. Each kind carries the skill C4 will match on.
- Anyone signed in but the poster takes it («آخذه»), one at a time; the taker
  can give it back. Delivery is a few lines and an optional http(s) link, not
  an edit: a helper from another subject cannot edit the lesson, so its owner
  applies what was delivered. A helper of another subject reads the lesson in
  a phone preview, allowed only while a need on it is live.
- The subject's lead (`canReview`) or the lesson's owner accepts («اقبله
  واذكره في الدرس»), which credits the helper (`helper`, or `developer` for a
  widget) and is audited as `need.accept`; or sends it back with one line.
  The poster or a decider can close an open or taken need.
- Credits: `CREDIT_KINDS` and the Lesson enum gain `helper` and `developer`;
  the app gets `HELPER`/`DEVELOPER`, shown as «مشاركة» by current builds. The
  public profile lists those lessons under «شارك في» with «ساعد»/«برمج».
- Image requests show on the board read-only («يرفعها فريق المنصة الآن»);
  taking them waits for C4's upload rights.
- Bridges are a `Bridge` model, not `Concept.related[]`: nothing of them
  ships to the app until the contract carries related concepts. Proposed by
  anyone (one per pair of concepts, either way round), accepted or declined by
  the lead of the second subject; accepting gives the proposer the «جسر» mark
  and is audited as `bridge.accept`.
- «معي»: what I took, what I posted and what waits for my decision. No
  notifications beyond that tab; the board is read when opened.
- Not yet: thanks to a credited helper (C0's receivers), and a profile
  revalidation when a credit lands (the profile refreshes within its hour).

### C4 — Contributors who aren't authors

- **Skills** on the contributor: `illustration`, `language`, `development`,
  `teaching` (curriculum check), `testing`, `outreach`. An author can have
  skills too.
- **A role without a subject**: a specialist sees lessons read-only, picks up
  needs matching their skills from any subject, and delivers their part. No
  lesson editor in their way.
- **Their home**: the needs that match my skills, what I've taken, what I've
  delivered.
- **Work not tied to a lesson** (outreach, app testing) is logged as a short
  contribution that a lead or the owner confirms; it reaches the profile and
  the certificate.
- Delivering an image as a specialist: upload rights extend to an accepted
  illustrator for the block they took (today only the owner uploads).

**Built (2026-12-11).** Decision 2 answered: both a light application by
skill and invitation. Pieces: `shared/skills.js`, `Contributor.skills`,
`lib/invite.js`, `/api/lead/invite`, `lib/models/Contribution.js`, and in
`lib/needs.js` image needs, skill matching and logged work;
`components/together/` SpecialistHome, SkillsCard, InviteSpecialist,
LogWorkDialog. How it works and where it differs:

- Skills: رسم وتصميم، تدقيق لغوي، تدقيق علمي، برمجة، تجربة التطبيق، نشر
  الفكرة. Anyone names their own on «ملفي»; the profile shows them.
- The light application is the non-subject roles `/join` already had
  (design, development, community…): the owner approves one without an
  interview, and approval gives the role's skill (`ROLE_CATEGORY_SKILL`).
- Invitation: the owner's invite takes skills as well as a subject; a lead
  with `canManageTeam` invites a specialist (skills, no subject) from the team
  page, audited as `specialist.invite`. No interview; the onboarding link
  comes by email, and onboarding never gives a specialist a subject.
- A specialist (approved, no subject, not a lead) sees three pages: their home
  (what matches their skills, what they took and delivered, their logged
  work), the board, «ملفي».
- The board puts needs matching your skills first, marked «يناسب مهاراتك».
- Image requests: someone with `illustration` takes one («آخذها»), which makes
  a need of kind `image`; they upload through `/api/media` with the need's id,
  into the need's subject and lesson as a pending picture; accepting the need
  credits them and puts the picture in the subject's library. The lesson's
  owner still places it in the block.
- Work not tied to a lesson: anyone logs it (outreach, testing, other; five
  waiting at most); any active lead or the owner confirms it, never their
  own; audited as `work.confirm`. Confirmed work shows on the profile and the
  certificate.
- The owner sets anyone's skills from their admin card: toggle chips that
  save on each click (`set_skills`).
- A specialist reads any lesson read-only: «اقرأ درساً» on the board picks a
  subject, then a lesson (`GET /api/board?lessons=<subject>`). Members still
  read another subject's lesson only while a need on it is live.

### C5 — Widgets

The first case for C4. A widget is two different jobs, because the code lives
in the app (contract §4) and only its use lives in the lesson.

**Using a widget that exists (authors, in Nafeer).** Closes gap G3:

- A picker from the app's widget list, a settings form per widget read from
  its `widget.json` (the params it declares), the `title`, the challenge
  (`task.text`, `task.done`) and the `still`.
- Nafeer needs a copy of that list: each widget's name, title, params with
  their types and defaults, still, and the first app `versionCode` that has
  it. Kept in sync from Basheer (open decision 7).
- In the review walk, a widget screen shows the still and the settings; trying
  it live in Nafeer needs Basheer's kit and the widget's files in the preview.
- A widget with params is already the "template with settings": an author
  reuses a slider or a graph with their own numbers, no code. So most needs
  should be met by picking, not building.

**Asking for a new widget (author → board → developer).**

1. The author adds a WIDGET block as a request: what the student does and
   learns, an optional sketch or link. The lesson can be written around it;
   it cannot be approved while the block names no widget (as an empty image
   block today).
2. The request is a need of kind `widget`, for the `development` skill.
3. A developer builds it **in Basheer**, on the kit, as a folder under
   `assets/widgets/` with its `widget.json` and `still.svg`. Its technical
   review is Basheer's code review and its sandbox — not Nafeer's.
4. It reaches students with the next app build. A lesson that uses it must
   not publish before that: either raise `minVersionCode` to that build in
   the same publish (contract §6), or hold the lesson until the build is out.
   On an older build the folder is missing and the block would not show.
5. Once the widget is in the list, the author picks it and fills its params;
   the lead reviews the lesson as usual. The developer is credited on the
   lesson with kind `developer` (and on the widget everywhere it is used:
   «استُخدمت في 7 دروس، 3 مواد» on their profile).

What a developer needs from Nafeer is small: the need, the lesson's context,
and the credit. Their workspace is Basheer's repository, so the board needs a
way to mark a need delivered with a link to the widget's change there.

*Superseded by the owner at the design gate (2026-12-12): the developer writes
the widget's files in Nafeer, and Nafeer holds them until the owner bundles
them into Basheer by hand. Steps 3 and 4 above read as below.*

**Built (2026-12-12).** Decision 4 answered by the owner: contributors see and
review a new widget before it reaches Basheer; Nafeer only holds its code
files and the owner bundles them by hand — no pull script, no pull request.
The design is the «widgets» page of the UI-pass canvas. How it works:

- **The block** (`components/editor/blocks/WidgetEditor.jsx`), added from
  «إضافة عنصر» → تفاعلي → «تجربة تفاعلية». Empty, it offers «اختر تجربة
  موجودة» or «اطلب تجربة جديدة». The picker lists the catalogue with stills,
  a kind filter and search, and warns on a widget whose `since` is above
  `minVersionCode` (read once a session from `GET /api/widgets?min=1`, cached
  ten minutes on the server). Picked, the block opens in place: title, the
  invite line, «الإعدادات» (a field per param by type; a default is a
  placeholder and only changed values are stored) and «التحدي» (none, a
  preset, or a rule on a value; `task.text`, `task.done` counted to 200), and
  one check line from `shared/widgets.js` (`checkWidgetBlock`).
- **The preview** (`components/widgets/WidgetStage.jsx`). The widget runs
  from its real files in `/widget-sandbox.html`, framed `sandbox="allow-scripts"`
  (an opaque origin: no cookies, no API, `connect-src 'none'`). Nafeer posts
  it the page, params and theme; a `BasheerHost` shim posts back what the app
  would hear (`ready`, `progress`, `reached`, `step`), shown under it. From
  1280px it takes the side column while a widget block is open; narrower,
  «جرّبها هنا» under the block. The read-only block shows the still, title,
  line and task, with «جرّبها».
- **Serving the kit**: `scripts/serve-widget-kit.mjs` (run by `predev`,
  `prebuild` and `widgets:sync`) copies `widget-kit/assets/widgets` and
  `res/font` into `public/` (git-ignored), so they are CDN files.
  `next.config.js` allows framing (`SAMEORIGIN`) and gives a sandbox CSP only
  on those paths and the sandbox page; the fonts carry
  `Access-Control-Allow-Origin: *` for the opaque origin.
- **A request**: «أرسله للوحة» posts a `widget` need for `development` with
  «يفعل الطالب / يتعلم» and an optional sketch link (`Need.sketch`); one open
  request per block. The block keeps `request: {does, learns, sketch, needId}`
  (stripped from the app export) and shows the need's state from the lesson
  GET (`widgetRequests`, read only when the lesson has a widget block).
- **The code** (`lib/models/WidgetCode.js`, `lib/widgets.js`): the taker
  opens «اكتب التجربة» → `/editor/board/widget/<need>`
  (`components/together/WidgetWorkshop.jsx`): `widget.js`, `widget.json`,
  `index.html`, `still.svg` as text, starting from a kit template
  (`shared/widgetTemplate.js`), with a folder name, live checks
  (`checkWidgetFiles`: no network, no modules, no hex colours, a readable
  `widget.json`, a clean still, a name not in the catalogue or taken) and the
  widget beside them. «أرسلها للمراجعة» is the board's deliver: the code must
  pass, is snapshotted (last five rounds), and becomes `submitted`. The lead
  or the lesson's owner tries it there and accepts (credit `developer`,
  «برمج») or returns it with a note (back to a draft). Read by the developer,
  the poster, the deciders and the owner; written only by the developer
  while the need is theirs.
- **The owner**: «تجارب تنتظر بشير» at the top of the admin «نشر للتطبيق»:
  accepted widgets, «نزّل الملفات» (a zip made in the browser, `shared/zip.js`)
  and «أُضيفت لبشير» (audited `widget.added`). After bundling, `widgets:sync`
  brings it into the catalogue.
- **Approval and publish**: approving a lesson is refused (`MISSING_WIDGET`)
  while a widget block names no widget, names one that is neither in the
  catalogue nor accepted, or breaks the block's rules. Publish holds back any
  widget block whose widget is not in the catalogue or past
  `minVersionCode`, and lists it in the release's left-out items; the rest of
  the lesson goes.
- **Answers taken as defaults** (no owner answer yet, review at the gate):
  anyone who may edit the lesson creates and edits its widget blocks, the
  lead reviewing as usual; the English `about` help from `widget.json` is
  shown as is.
- Deleting a widget block, its section or its lesson closes its request if
  nobody has taken it (`closeWidgetRequests` in `lib/api/content.js`). A
  taken or delivered one stays, since a developer's work is on it; the poster
  or a decider closes it from the board.
- The review walk has a «التجارب» screen after the sections
  (`components/review/WidgetsScreen.jsx`): each widget block runs with its
  settings and challenge, shows the approval's checks, and takes a note on
  its block. A widget block that names no widget is a blocking finding in
  «قبل أن تبدأ».
- Not done: the developer's «استُخدمت في …» line on the profile.

### C6 — The buddy

- An opt-in list: experienced members who tick «أرحّب بالجدد».
- Each newcomer is matched with one from a **different** subject, on purpose.
- Until the newcomer's first approved lesson. Then a moment for both («اعتُمد
  أول درس لمنى — بمرافقة عمر»), the «مرافق» seal for the buddy, and an
  invitation to write a testimonial.
- In Nafeer: the buddy's name on the newcomer's dashboard with «اسأله» (a
  WhatsApp link). The talking stays in WhatsApp.
- The lead can change a pairing; a paused or removed buddy is replaced.

**Built (2026-12-12),** from the «TogetherBuddy» board. Pieces:
`lib/models/Buddy.js`, `lib/buddy.js`, `Contributor.buddy`, `/api/buddy`,
`components/together/` BuddyCard (dashboard), BuddySettings («ملفي»),
TeamBuddies (the lead's team page). How it works, and the defaults taken
where the board left a choice open (for the review gate):

- **Volunteering** is on «ملفي», «المرافقة»: «أرحّب بالجدد», a line the
  newcomer reads (140), and a WhatsApp number in international form. The
  number is shown only to one's buddy or newcomer, never on the profile or
  the public API. A newcomer fills it too, so their buddy can write first.
- **Experienced** (default): a lead, or someone with an approved lesson.
- **A newcomer**: an approved member of a subject, not its lead, with no
  approved lesson. Specialists (no subject) are neither newcomers nor buddies.
- **Matching** is automatic when the newcomer opens their dashboard (no new
  request: it rides on `/api/contributors/activity`): another subject, not
  paused, at most 2 newcomers each (default), the least busy first, then the
  one who waited longest. With no volunteer free the card says so.
- **The dashboard**: the newcomer's «مرافقك» card (name, subject, line,
  «اسأله» opening WhatsApp with a first line written, the four steps in words
  after day one); the buddy's «ترافق» (where each newcomer is, last activity,
  WhatsApp), with a note to the buddy alone after 7 quiet days (default).
- **Ending**: the first approval (either approval path, after the response,
  and checked again on the newcomer's next read) ends it, gives the buddy
  «مرافق» (one per newcomer guided, art `buddy`), adds «— بمرافقة ياسر» to
  the moment in «المسيرة» with the buddy counted in it, and shows the
  newcomer an invitation for 30 days to write a testimonial (the C2 one,
  approved by the buddy). Either of them can end it («أنهِ المرافقة», «لا أحتاج
  مرافقاً»); a newcomer who ends it is not given another.
- **The lead**: «الجدد ومرافقوهم» on the team page, read with its request;
  «غيّر» / «اختر مرافقاً» picks any free volunteer from another subject;
  audited as `buddy.change`. A paused or departed buddy is replaced on the
  newcomer's next dashboard read, or here at once.

### C7 — «درس الأسبوع»

**Paused (2026-12-12)** by the owner: not going ahead for now. The board
«6 · Lesson of the week» is on the canvas's Together page with its open
questions; nothing is built. Resume from there if it comes back.

- Chosen by the leads in turn, with one line on why.
- On everyone's dashboard strip (C1), a seal for its author, and an archive
  («دروس مختارة») that opens each lesson in the preview and shows newcomers
  what good looks like.

Data: `LessonOfWeek { week, lessonId, chosenBy, reason }`.

## Order

C0 thanks → C1 shared picture → C2 profile and seals → C3 board → C4
non-authors → C5 widgets → C6 buddy → C7 «درس الأسبوع». C0 and C1 can ship
before any policy work; C2's public parts wait for the privacy answer.

## Free-tier cost

- Thanks: one write per thanks; read with the dashboard's existing request.
- Shared picture: one snapshot document read per dashboard load; rebuilt
  hourly by the cron plus once per approval.
- Board: read when opened; no live updates.
- Buddy: read with the dashboard's and the team page's existing requests;
  writes only when a pairing starts or ends.
- «درس الأسبوع»: one write a week, carried in the snapshot.
- Profile and certificate: public pages, cacheable (revalidate on change).

## Open decisions

1. **Replace the threshold badges?** `lib/contributorBadges.js` gives count
   tiers, hours and 7/30-day streaks — the gamification this plan avoids.
   Recommendation: retire them in C2 and keep only seals.
2. **How do non-authors join?** The same application and interview as authors
   (a geography interview makes no sense for an illustrator), a lighter
   skill-based application, or invitation by a lead or the owner.
3. **Privacy.** What is public on a profile by default, first names on
   moments, testimonials. Nafeer's privacy policy is not drafted yet and must
   cover this alongside the Friends names and the talent pool.
4. **Developers' access to Basheer's repository.** *Answered (C5): no access
   needed. A developer writes the widget in Nafeer, it is reviewed there, and
   the owner bundles the accepted files into Basheer by hand.*
5. **Edition credits in Basheer.** Lesson credits already ship (contract §6).
   A whole-app credits page per subject per edition, and labels for new roles
   (`HELPER`, `DEVELOPER`, or finer), are Basheer changes on top.
6. **Students reached and student thanks.** How `firstViewCount` and
   `thanksCount` from `aggregates_lessons` come back to Nafeer (a periodic
   pull by the cron into the lesson, say) and what is shown (a rough figure).
7. **The widget list in Nafeer.** *Answered before C5: `widget-kit/`, a copy
   synced from Basheer (`npm run widgets:sync`), with `catalogue.json`
   (docs/widgets.md §2).*
