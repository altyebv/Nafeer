# Nafeer → Basheer content contract

What the Basheer app reads from a Nafeer export, block by block. Basheer's code
is the source of truth; this file follows it. When the two disagree, Basheer
wins and this file is out of date.

Sources in the Basheer repo (`D:/Repos/Basheer`):

| What | File |
|---|---|
| Export JSON Basheer imports | `app/src/main/java/com/zeros/basheer/core/data/seed/ExportModels.kt` |
| Block types | `app/src/main/java/com/zeros/basheer/feature/lesson/data/entity/BlockEntity.kt` (`BlockType`) |
| Block metadata parsing | `feature/lesson/data/mapper/LessonMapper.kt`, `VerseMetadata.kt`, `WidgetMetadata.kt`, `ImagePins.kt` |
| Verses and memorization pieces | `docs/features/memorization.md` |
| Widgets | `docs/features/widgets.md` |
| Basheer's own content generator | `scripts/content/kit.mjs` |

Last checked against Basheer on 2026-12-11. What changed since 2026-11-27: §6.

---

## 0. Rules for every release

Basheer's database enforces links, and a subject loads in one transaction, so a
single link to a missing row rejects the whole subject. Nafeer therefore
(`Nafeer/src/lib/releaseLinks.js`):

- sends a link to a concept, tag, unit, lesson, section or exam question only
  when that target is in the same release, and sends the item again when it is;
- holds back a feed card until its concept is in the release;
- ships a concept being edited as it was last approved;
- lists every kind in `entityIndex`, empty ones too: Basheer removes what a
  listed kind no longer has, and leaves a missing kind alone.

Since 2026-12-08 the app guards older builds itself (§6): a block type it does
not know is left out, and the manifest's `minVersionCode` sends a build that is
too old to an update page. Still not guarded: an unknown **question** type, and
any export `version` other than `"1.0"`, fail the whole subject (G8).

---

## 1. The block in the export

Nafeer's `/api/export` and the publish bundles (`src/lib/publishSubject.js`)
write each block as:

```json
{ "id": "geo_u1_l1_s1_b1", "type": "VERSE", "content": "…", "order": 1,
  "conceptRef": null, "caption": null, "metadata": "{\"variant\":\"quran\"}",
  "mediaPath": null }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | Nafeer's `contentId`. |
| `type` | string | yes | One of the types in §2, exactly as written there. |
| `content` | string | yes | Never null; `""` when empty. Meaning depends on the type. |
| `order` | int | yes | Position in the section, 1-based. |
| `conceptRef` | string? | no | A concept id of the same subject. |
| `caption` | string? | no | Plain text, no `$…$`. The label above an `EXAMPLE` (default «مثال محلول»), `FORMULA` («قانون») or `TABLE` («جدول»); the line under an image, GIF, interactive image, verse or `QUOTE` (its source). Nafeer edits it on each of these. |
| `metadata` | **string**? | no | A JSON object **serialised to a string**. Basheer's `BlockJson.metadata` is `String?`: a raw object here fails the import. Nafeer stores it as an object and turns it into a string on export (`blockMetadataForApp` in `src/lib/appExport.js`). |
| `mediaPath` | string? | no | Supabase path of an IMAGE/GIF. Informational; not used to name the saved file. |
| `sectionId` | string? | delta only | Present in flat delta patches; ignored in full exports. |

Extra keys (`status`, …) are ignored (`ignoreUnknownKeys`).

**An unknown `type` is left out (since 2026-12-08).** `BlockJson.toEntity`
returns null for a type the build does not know, and the lesson loads without
that block. Before that it threw and the whole subject was rolled back; builds
from before 2026-12-08 (the Play test build of 2026-11-05) still do. The rules
below still hold, because a skipped block is a hole in the lesson:

- Nafeer must never export a type Basheer does not have. Nafeer's `QUESTION`
  block is exported as `CHECKPOINT` (§2a), and only once it names its question.
- A subject that contains `VERSE`, `WIDGET` or `CHECKPOINT` blocks only imports on Basheer
  builds that know those types; older builds skip the block, or (before
  2026-12-08) fail the subject. Nothing has been published yet, so both are
  always exported (decided 2026-11-27). Once builds are in students' hands, a
  block type added later is held back in `blockGoesToApp`
  (`src/lib/appExport.js`, the one place every export path asks) until the
  builds in use know it, or `minVersionCode` is raised in the same publish
  (§6). The same holds for question types: `questionGoesToApp` decides which
  questions go (G7, G8).

The export envelope's `version` is `"1.0"`, matching
`ContentSeeder.SUPPORTED_EXPORT_VERSION`. Any other value is refused.

## 2. Block types

`BlockType` in Basheer, and where Nafeer stands on each:

| Type | Nafeer can author it | `content` | `metadata` |
|---|---|---|---|
| `TEXT` | yes | the paragraph | none |
| `HEADING` | yes | the heading | `{ level }` |
| `IMAGE` | yes | picture URL or asset path | `{ aspectRatio? }` |
| `GIF` | yes | as IMAGE | as IMAGE |
| `FORMULA` | yes | LaTeX | not read |
| `HIGHLIGHT_BOX` | yes | the text | `{ style }` |
| `EXAMPLE` | yes | the text (plain example) | `{ interactive, steps }` |
| `TIP` | yes | the text | none |
| `LIST` | yes | one item per line, or a JSON array | `{ style, hasConceptLinks? }` |
| `TABLE` | yes | `{"headers": […], "rows": […]}` as a string | not read |
| `QUOTE` | yes | the quotation | none |
| `DIVIDER` | yes | `""` | none |
| `INTERACTIVE_IMAGE` | yes | picture URL | `{ markers, aspectRatio? }` |
| `VERSE` | **yes** (since 2026-11-27) | the lines | see §3 |
| `WIDGET` | **no**: not yet editable in Nafeer | the invitation line | see §4 |
| `CHECKPOINT` | **yes** (since 2026-11-27), as Nafeer's `QUESTION` block | the recall question's id | none; see §2a |

Metadata of every type is read leniently. Bad JSON never breaks a lesson; what
each type falls back to is listed below.

### HEADING
`{ "level": 2 }`. `level` defaults to 2. No metadata, or bad JSON: level 2.

### HIGHLIGHT_BOX
`{ "style": "definition" | "warning" | "tip" | "note" }`, **lower case**.
Anything else, no metadata or bad JSON: `note`. Nafeer stores the style in
upper case (`DEFINITION`) and lower-cases it on export; the editor reads either.

### LIST
`{ "style": "numbered" | "bullet", "hasConceptLinks": false }`, **lower case**.
Anything but `"numbered"` is a bullet list. `content` is one item per line, or,
when `hasConceptLinks` is true or the content starts with `[`, a JSON array of
`{ text, conceptRef?, children? }`. An array that cannot be read falls back to
one item per line. Nafeer stores `BULLET` / `NUMBERED` and lower-cases them on
export, as for HIGHLIGHT_BOX.

`children` go one level deep (a string or `{ text, conceptRef? }` each); an
item with a `conceptRef` is underlined and opens that concept. Item text is
plain: no `$…$`. Nafeer edits a list one row per item, with a concept and a
sub-item switch on each (`src/lib/listItems.js`), and writes the JSON form only
when an item has a link or sub-items. A release drops item links to concepts it
does not carry and reports them (`trimListItems` in `src/lib/releaseLinks.js`).

### IMAGE / GIF
`{ "aspectRatio": 1.5 }`. A ratio of 0 or less, or none, means "measure the
picture": the block takes the full width and grows to the picture's height
once it loads, with no height cap. With a ratio the block is sized before the
picture arrives and a tall one is capped. Nafeer writes the ratio (width ÷
height, 4 decimals) when the picture loads in the image block's editor, and
clears it when the picture is replaced or removed. Blocks never opened in the
editor since then have none. Nafeer also stores `mediaId` and `alt`; Basheer
ignores them.

### INTERACTIVE_IMAGE
`{ "markers": [{ "id", "x", "y", "label", "description" }], "aspectRatio"? }`.
Basheer's own generator writes the list as `pins`; both keys are read, the first
non-empty wins. `x` and `y` are 0–1 from the top-left corner and are clamped to
that range. A pin with no `id`, `x` or `y` is dropped. `label` and
`description` default to `""`. Without metadata it is still drawn as a picture.
Pins follow the picture's measured size either way, so `aspectRatio` only
affects sizing, as for IMAGE.

In Nafeer it is not a separate block to add: it is the image block with its
"صورة تفاعلية" switch on, which changes the type to `INTERACTIVE_IMAGE`. The
editor reads `markers`, or `pins` when restored from the app's files, and
always writes `markers` (dropping `pins`).

**Areas (since 2026-11-29; model only, the editor and drawing follow).** A
marker may also be an area that highlights a region. It has
`"kind": "area"` and a `shape`:

```json
{ "id": "mk_…", "kind": "area", "shape": "ellipse", "x": 0.53, "y": 0.47, "w": 0.25, "h": 0.37, "label": "النواة", "description": "…" }
{ "id": "mk_…", "kind": "area", "shape": "rect",    "x": 0.73, "y": 0.71, "w": 0.14, "h": 0.1,  "label": "…", "description": "…" }
{ "id": "mk_…", "kind": "area", "shape": "lasso",   "points": [{ "x": 0.3, "y": 0.6 }, …], "x": 0.4, "y": 0.69, "label": "…", "description": "…" }
```

- A marker with no `kind` is a point, as every marker before areas.
- Every value is 0–1 of the picture's width (x, w) or height (y, h) from its
  top-left. Area values are rounded to 4 decimals.
- `ellipse` / `rect`: `x, y` is the centre, `w, h` the full size. It is drawn
  unrotated, and the whole box lies on the picture. A circle or square is
  just one whose `w × width = h × height`.
- `lasso`: a closed outline of 3–64 points, with no repeated closing point.
  `x, y` is a point inside it where the label goes, computed by Nafeer
  (`lassoLabelPoint`).
- `x, y` is always the marker's **anchor**: a pin drawn there is true. That
  is the rule for readers: **a kind or shape you don't draw yet is shown as a
  pin at `x, y`, with its label and description**, never dropped. Basheer
  does exactly that today without a change, because `parseImagePins` reads
  only `id, x, y, label, description` and ignores the rest; it shows the
  number at the area's anchor and loses only the outline.
- Any later kind must carry an `x, y` for which the same holds.
- Nafeer checks and repairs all of this in one place,
  `sanitiseMarkers` (`src/lib/markerUtils.js`, tested in
  `tests/markerUtils.test.js`). An area it can't draw becomes a point with
  the same id, anchor and words.
- Label-the-pins questions published as `FIGURE` PIN (G7) send each marker's
  anchor as its pin, so an area becomes a pin at its anchor there too. The
  outline isn't sent until the app's `FigureCard` can draw it.

**Callouts and area colours (K5, since 2026-11-30).** Agreed with the owner
on the review canvas (Markers page, rows "round 3" and "Areas in colour");
Basheer builds to the same text.

*`callout`: the number sits beside the thing, with a line to it.* Any marker
(point or area) may have:

```json
"callout": { "x": 0.12, "y": 0.31 }
```

- 0–1 of the picture's width / height from its top-left, like `x, y`.
  Rounded to 4 decimals.
- It is where the marker's number (an area: its label chip) is drawn. A line
  runs from there to the marker:
  - a point: to its `x, y`, where a small dot is drawn;
  - an area: to where the straight line from the callout to the area's
    anchor first meets the area's outline, with a small dot there.
- No `callout`: the number sits on the point (an area's chip on its anchor),
  as before. Today's content is unchanged.
- The author chooses it in Nafeer: whether a marker has a line, and where
  its number goes. Nothing is placed automatically.
- Sanitising (`sanitiseMarkers` in Nafeer, `parseImagePins` in Basheer): a
  callout without finite x and y is dropped; x and y are clamped to 0–1 and
  rounded; a callout closer than 0.03 (in both x and y) to the anchor is
  dropped (there would be no line to see). For an area, a callout inside the
  area is dropped too (the line would have no length outside it).
- A reader that doesn't know `callout` ignores it and draws the number on
  the point: still true.

*`color`: areas only.*

```json
{ "kind": "area", "shape": "lasso", "color": "green", … }
```

- One of: `amber` (the default), `red`, `green`, `blue`, `purple`, `teal`,
  `brown`, `gray`.
- A name, never a hex value: each app picks the shades (Basheer: a darker
  shade on the light page, a lighter one on the dark page; fill 30% of the
  shade).
- Missing or unknown: amber. Kept only on areas; a point's `color` is
  dropped. Nafeer stores amber by leaving `color` out.
- When any area in the picture has a colour other than amber, Basheer shows
  a key under the picture: swatch, number, name. Tapping a key row opens
  that marker.

Shades (stroke; fill = stroke at 30%):

| name | light page | dark page |
|---|---|---|
| amber | #D97706 | #FBBF24 |
| red | #DC2626 | #F87171 |
| green | #15803D | #4ADE80 |
| blue | #1D4ED8 | #60A5FA |
| purple | #7E22CE | #C084FC |
| teal | #0F766E | #2DD4BF |
| brown | #92400E | #D6A06A |
| gray | #57534E | #A8A29E |

*Label questions.* `FIGURE` PIN data still sends anchors only; callouts and
colours are not sent there until FigureCard draws them. Nafeer's editor
doesn't offer them on label or find-it questions yet.

### EXAMPLE
`{ "interactive": true, "steps": [ "…", { "text": "…", "predict": { "choices": ["right", "wrong", …], "answer": 0 } } ] }`.
A step is a string, or an object when the student predicts it first. A
prediction is used only with at least two non-blank choices and an `answer`
pointing at one of them; otherwise the step is shown plainly. The first step
is always shown, so a prediction on it is never asked. Nafeer says when a
prediction will not be asked (`predictionIssue` in `src/lib/exampleSteps.js`).

### TABLE
Its data is in `content`, not `metadata`: `{"headers": [...], "rows": [[...], ...]}`.
A row may also be `{ "cells": [...] }`. Content that cannot be read: an empty table.

## 2a. Recall checkpoints

A recall question is a question with `isCheckpoint: true` and a `sectionId`.
The reader asks it inside the lesson, in that section, and only types it can
ask there: `MCQ`, `TRUE_FALSE`, `ORDER`, and since 2026-12-09 `MATCH` and
`FILL_BLANK` (`INLINE_QUESTION_TYPES`), and only with a key the app can check
(`isInlineAskable`): a `FILL_BLANK` needs its word bank in `options`, a `MATCH`
a complete key. Any other question is left out, without failing anything: it
just never appears. A section may have several.

Where it is asked is a `CHECKPOINT` block whose `content` is the question's id
(trimmed). The reader asks it where the block stands
(`SectionUiModel.withRecall`, `RecallPlacement.kt`). A recall question that no
block names is asked after the section's last block, which is how every
checkpoint was asked before this block existed. A `CHECKPOINT` block naming a
question that is not a recall question of its section is skipped, and so is a
second block naming the same question. The block itself never draws anything.

| Field | Shown in the app |
|---|---|
| `explanation` | after every answer, right or wrong |
| `optionNotes[i]` | after a wrong answer, for the choice the student picked (MCQ) |
| `mistakeNote` | after a wrong answer, when the picked choice has no note |

Only the first answer is recorded; one retry is offered after a wrong one.

In Nafeer the block is `QUESTION` (`src/lib/models/Block.js`), and
`src/lib/checkpoints.js` mirrors the placement rule for the editor and the
preview. The export maps the type (`blockTypeForApp` in
`src/lib/appExport.js`) and leaves out a block that names no question yet, and
a restore maps `CHECKPOINT` back (`blockTypeFromApp`). A checkpoint with no
block shows at the end of its section, where the app asks it, with
«ضعها في مكان داخل القسم» to give it one. Deleting the block deletes its
question.

## 2b. Fill-in-the-blank questions

A `FILL_BLANK` question's `textAr` holds one gap: two or more underscores
(`____`). The app fills the first gap and shows any other as written.

`options` is the word bank, a JSON array of strings the student picks from
(`FillBlankCard.kt`). It must contain `correctAnswer` exactly: the picked word
is compared with `correctAnswer` (or an `acceptedAnswers` entry), trimmed.
**The app shows the words in the order stored, without mixing them.** With no
`options` the student writes the answer and judges it against the model one
(`isSelfGraded`), and then `acceptedAnswers` are the other spellings that count.

In Nafeer the author writes the right word and the wrong ones; the bank is
built by `wordBank` (`src/lib/fillBlank.js`), which places the right word at a
spot that depends on the words, so it is not always first and stays put across
saves. A bank of the right word alone is not a bank: it is saved as none.

## 2c. Compare and table questions

Both are marked by the app only when their structure is complete; otherwise
the student sees the model answer and judges it (`isSelfGraded`). Nafeer
builds both shapes in `src/lib/answerGrids.js`.

**COMPARE** (`CompareCard.kt`, `compareKey`)

```json
options:       {"item1Label": "الكتلة", "item2Label": "الوزن", "aspects": ["الوحدة", "يتغير بالمكان؟"]}
correctAnswer: {"comparisons": [{"first": "كجم", "second": "نيوتن"}, {"first": "لا", "second": "نعم"}]}
```

Both labels are needed, and one pair per aspect, in the same order. The app
makes the pool from every answer and mixes it.

**TABLE**, variant `FILL_MISSING` (`TableCard.kt`, `tableKey`)

```json
tableData:     {"variant": "FILL_MISSING", "headers": ["المثال", "النوع"],
                "rows": [["إن الرسول لنور", "؟"]], "suggestions": ["بليغ", "تام"]}
correctAnswer: [["إن الرسول لنور", "بليغ"]]
```

A cell holding `؟` is one the student fills; `correctAnswer` is the rows
filled in, cell for cell (headers not included). `suggestions` is the pool.
**The app shows it in the stored order**, mixing it only when it has to add an
answer the blanks need, so Nafeer stores every needed answer (as many times as
needed) plus the author's wrong ones, mixed by `stableMix`. The
`MATCH_COLUMNS` variant is not authored in Nafeer.

A question whose answer was written as plain text before these editors keeps
it until the author fills the editor, which shows the old text to copy.

## 3. VERSE

A Quran passage, or poetry (a بيت or several, a whole poem, or a slice of a
poem to learn by heart).

### content

The text itself, one line per آية or بيت. Blank lines are skipped and each line
is trimmed.

- **Poetry:** a بيت per line, its صدر and عجز split by `|` (written ` | `).
  A line with no `|` is one half.
- **Quran:** one آية per line, exactly as in the book. Basheer adds the ﴿ ﴾
  around the passage and the ۝ sign and number after each آية, so they are
  **not** written in `content`. No markup of any kind goes into Quran text:
  word meanings live in metadata and are found in the text by matching.

### caption

- **Poetry:** the poet and the occasion ("من قصيدة … لجمّاع"). Shown under the verse.
- **Quran:** usually empty. When set, it replaces the reference line
  ("سورة النور، الآيات ٣٩–٤٠") under the passage.

### metadata

```json
{ "variant": "quran", "surah": "النور", "ayah": "39–40",
  "pieceId": "qr_nur", "pieceLines": [3, 4],
  "words":    [{ "line": 1, "word": "بِقِيعَةٍ", "meaning": "أرض منبسطة" }],
  "meanings": [{ "line": 1, "text": "…" }] }
```

Parsed by `parseVerseMetadata` (`VerseMetadata.kt`).

| Key | Type | Required | Default | Rule |
|---|---|---|---|---|
| `variant` | `"quran"` \| `"poetry"` | effectively | `poetry` | `quran` in any case means Quran; anything else, missing, or no metadata at all means poetry. |
| `surah` | string | no | none | Quran only. The surah's name without "سورة". |
| `ayah` | string or number | no | none | Quran only. One آية (`"39"`, `39`) or a range (`"39–40"`, en dash or hyphen). The first number in it numbers the first line; later lines count up from it. |
| `pieceId` | string | no | none | The memorization piece this block shows. A verse without it is not tracked. |
| `pieceLines` | `[from, to]` | no | whole piece | 1-based lines of the piece that this block shows. |
| `words` | array | no | `[]` | Glossed words, see below. |
| `meanings` | array | no | `{}` | Per-line meanings, see below. |

`words[]`: `{ "line": int, "word": string, "meaning": string }`.
- `line` is the **block's own** line, 1-based (not the piece's line).
- `word` is written exactly as it stands on that line, with the same
  diacritics. Basheer finds the first occurrence at or after the start of that
  line. A word that is not found is left undotted; it still appears in the
  "معاني المفردات" table.

`meanings[]`: `{ "line": int, "text": string }`. The overall meaning of one
line of the block. One per line; a second entry for the same line replaces the
first.

**What Basheer does with a bad value** (it never fails the lesson):

| Bad value | Result |
|---|---|
| No metadata, or metadata that is not a JSON object | A poetry verse with nothing else. |
| A key set to JSON `null` | Same as the key being absent, never the text `"null"`. |
| Strings | Trimmed; an empty string counts as absent. |
| `pieceLines` not exactly two integers, `from < 1`, or `to < from` | Ignored: the whole piece. |
| A `words` entry with no integer `line ≥ 1`, or an empty `word` or `meaning` | That entry is dropped, the rest kept. |
| A `meanings` entry with no integer `line ≥ 1`, or an empty `text` | That entry is dropped. |
| A `line` beyond the block's lines | Kept, but there is no line to show it on. |
| Non-object entries in `words` / `meanings` | Dropped. |

Authoring rules Basheer's own generator enforces, which Nafeer's editor
warns about:

- each glossed word is written so on its line;
- each meaning names a line the block has;
- `pieceLines` spans as many lines as the block has (`to − from + 1`).

### What Nafeer stores

The editor (`src/components/editor/blocks/VerseEditor.jsx`, helpers in
`src/lib/verse.js`) keeps the metadata in exactly the shape above, as an object
in Mongo, and publish/export pass it through untouched (stringified). Entries
that are still half-typed (a word with no meaning yet) are kept as typed;
Basheer drops them as described. VERSE needs no section-level field.

## 3a. Memorization pieces

A piece is a poem (or some of its أبيات) or a Quran passage the student learns
by heart. VERSE blocks show it by naming it in `pieceId`. Basheer schedules
recitals on the piece, not on the block.

**In the export**, the envelope gets a top-level `pieces` array (`PieceJson`):

```json
{ "id": "pc_…", "kind": "QURAN", "title": "سورة النور، 1–10",
  "lines": ["…", "…"], "poet": null, "surah": "النور",
  "ayahFrom": 1, "ayahTo": 10, "lessonId": "ARABIC_U2_L3", "order": 0 }
```

| Field | Rule |
|---|---|
| `id` | Nafeer's `contentId`; what a verse's `pieceId` names. |
| `kind` | `POETRY` or `QURAN`. Basheer calls `PieceKind.valueOf`: anything else fails the import. |
| `lines` | One per بيت (`"صدر | عجز"`) or per آية, trimmed, none blank. At least one. |
| `poet` | Poetry only. |
| `surah`, `ayahFrom`, `ayahTo` | Quran only. `ayahTo` defaults to `ayahFrom + lines − 1`. |
| `lessonId` | Not stored. At export: the first exported lesson (unit order, then lesson order) with a VERSE block naming the piece. Finishing that lesson enters the piece into review. Null when no exported lesson shows it. |
| `order` | Position among the subject's pieces. |

- **Every piece of the subject is exported**, whatever its status (only
  `archived` is left out). A piece missing from a full export is retired on the
  device, **and so is every student's record on it**. So Nafeer refuses to
  delete a piece while a verse still names it, and asks before deleting.
- A subject with no pieces has no `pieces` key, so existing subjects' files do
  not change.
- **Delta sync:** entity type `PIECE` (Basheer applyOrder 11); patches carry
  `pieces: [...]`; deletions sit under `"PIECE"`. The piece's version token
  includes its `lessonId`, so moving the verse that teaches it re-sends the piece.
- **Restore** from a published file brings the pieces back.

**In Nafeer:** `src/lib/models/Piece.js`; `/api/content/pieces` (GET by subject,
POST) and `/api/content/pieces/[id]` (PUT, DELETE), validated by `normalizePiece`
in `src/lib/verse.js`. In the verse editor's "للحفظ" section an author picks
the piece, creates or edits one (a new piece starts from the block's text), sets
the line range, and can fill the block's text from those lines of the piece. The
editor warns when the piece does not exist, the range runs past the piece, or a
block with no range does not show the whole piece.

## 4. WIDGET (not yet editable in Nafeer)

Shape only. Nafeer can store and pass through a WIDGET block (for example one
restored from a published file), shows it read-only, and edits only its
`content` line. It cannot create one.

- `content`: the line inviting the student to try it.
- `caption`: optional.
- `metadata`:

```json
{ "widget": "gravity-height", "title": "عجلة الجاذبية والارتفاع",
  "still": "file:///android_asset/widgets/gravity-height/still.svg",
  "params": { "startKm": 1200, "goalRatio": 0.5 },
  "task": { "text": "…", "done": "…" } }
```

| Key | Required | Default | Rule |
|---|---|---|---|
| `widget` | yes | none | `^[a-z0-9][a-z0-9-]{0,47}$`, the name of a folder under the app's `assets/widgets/`. Missing or not matching: **the block is not shown**. |
| `title` | no | `"تجربة"` | Title of the full-screen view. |
| `still` | no | none | Picture shown on the block; normally the widget's own `still.svg`. |
| `params` | no | `{}` | Passed to the widget as is. Each widget lists its params in its `widget.json` / the top of its `index.html`. A non-object is replaced by `{}`. |
| `task.text`, `task.done` | no | none | Optional challenge and what is shown once it is reached. |

The app shows an empty widget for a name of the right shape that its build
does not have. The widget engine Nafeer now holds (`Nafeer/widget-kit/`, with
its catalogue), the full rules for writing this block, which builds have which
widget, previewing, and what authoring must check are in
[widgets.md](widgets.md).

## 5. Gaps

Found while writing this file. All but G3 were fixed or closed on 2026-11-27.

- **G1. Fixed.** Style values were upper case in Nafeer and lower case in
  Basheer, so every Nafeer highlight box showed as a note and every numbered
  list as bullets. Export now lower-cases them; the editor reads either case.
- **G2. Fixed.** Nafeer has memorization pieces (§3a).
- **G3. WIDGET is not authorable** (§4).
- **G4. Closed.** VERSE and WIDGET blocks fail a subject's import on app builds
  older than those types. Nothing has been published yet, so there are no such
  builds to protect: both are always exported (§1).
- **G5. Fixed.** A restore stored block `metadata` as the JSON string from the
  published file, and the block editors spread it into characters when edited.
  The restore now parses it, and the editor parses any string still in the
  database when it loads a lesson (`fromServerBlock`).
- **G6. Fixed.** INTERACTIVE_IMAGE is the image block's "صورة تفاعلية" switch
  (§2), so it needs no menu entry. Image blocks never wrote `aspectRatio`; they
  now do when the picture loads in the editor. Marker questions already stored
  the picture's size (`image.width/height`), which Basheer ignores (G7).
- **G7. Fixed: marker questions.** Nafeer's `IMAGE_MARKER` type does not exist
  in Basheer (`QuestionType.valueOf` would fail the whole import), so it was
  kept out behind `hotspotEnabled`, a flag the app itself never reads. But the
  app's `FIGURE` question has a PIN mode that is the same exercise as "label the
  pins". The export (`questionGoesToApp` / `questionForApp` in
  `src/lib/appExport.js`) now:
  - sends a valid **label** question as `FIGURE` with
    `tableData: {"variant": "PIN", "pins": [{id, x, y, label}], "suggestions": […]}`.
    A pin's `label` is its answer; `suggestions` is the answers plus the
    distractors in `markerBank` order. `correctAnswer` lists the pins'
    answers by number (shown as the model answer); `options` is null and
    `markers` is empty. The app grades it with `figureKey`: right when every pin
    has its answer, so **no partial credit** in the app, unlike Nafeer's
    `gradeLabels`;
  - leaves **locate** ("find it") questions out: the app has no such question;
  - leaves out marker questions that are not valid yet (`markerIssues`);
  - no longer sends `markerMode` or `image`.

  `hotspotEnabled` is gone from the dashboard and gates nothing. It stays in
  the manifest because the app's `FeatureFlags` lists it. Still open on the app
  side: locate questions, and partial credit for labels.
- **G8. Open: unknown question types.** Basheer still calls
  `QuestionType.valueOf` on each question (`ExportModels.kt`), so a question
  type it does not know fails the whole subject on that build. Keep every new
  question type behind `questionGoesToApp` until the builds in use know it, or
  raise `minVersionCode` in the same publish (§6). Making the app skip such a
  question, as it skips blocks, is proposed on Basheer's side.

## 6. Changes on Basheer's side, 2026-11-27 to 2026-12-11

### The manifest (`content_config/manifest`)

| Field | Type | What Basheer does |
|---|---|---|
| `minVersionCode` | **number** (not a string) | The lowest app `versionCode` allowed to run. A build below it shows only an update page, offline too. `0` or absent: no minimum. |
| `examDate` | **string** `YYYY-MM-DD` (not a Firestore timestamp, which fails the whole manifest's mapping) | The certificate exam's first day. Copied into every profile on each fetch and right after onboarding. Absent or null: profiles keep their date. |
| `visibleSubjectIds` | array of subject ids | Non-empty: only these subjects are shown. Empty: all. |
| subjects[].`minAppVersion` | string | **Read by nothing.** `minVersionCode` replaced it. |

**The rule for format changes.** Once builds are on students' phones they cannot
be changed. So whenever a publish needs something an older build lacks (a new
question type, an export `version` other than `"1.0"`, a field that changes
meaning), raise `minVersionCode` to the first build that has it, **in the same
publish**. Older installs then show the update page instead of failing quietly.
A new block type alone does not need it (it is skipped), but the lesson loses
that block on older builds. Nafeer has no field for `minVersionCode` yet: it is
typed into the manifest by hand.

### Bundled launch content Nafeer replaces

The app ships one temporary lesson set per subject; a lesson Nafeer publishes
under the same id replaces it. New since 2026-11-27:

| Subject | Ids | Notes |
|---|---|---|
| `MATH_SCIENCE` (الرياضيات المتخصصة) | unit `MATH_SCIENCE_U1`; lessons `MATH_SCIENCE_U1_L1` (مبدأ الاستنتاج الرياضي), `MATH_SCIENCE_U1_L2` (مبدأ العد) | Science path, `mathNotation: ARABIC`, no books. Order 7, after chemistry. |
| `ENGLISH` | book `ENGLISH_LITERATURE` (Treasure Island); unit `ENGLISH_U1`; lesson `ENGLISH_U1_L1` (Part One) | `contentDirection: LTR`. The SPINE book is no longer bundled. |

Subjects after chemistry moved one place down (geography 8 … Islamic studies
14). `order` comes from Nafeer's own subject list on publish, so nothing to do.

### Formulas in Arabic notation

The app's formula page (`katex_host.html`) now keeps a symbol such as ∀ on the
right side of an Arabic letter written next to it (`\forall ر`). Nafeer's
preview pipeline (`src/lib/math/ArabicMath.js`) should do the same, or write
`\forall {ر}`, which renders right in both.

### Lesson credits (2026-12-11)

A lesson carries `credits`, the people who made it. Once a student finishes the
lesson, Basheer names them at the foot of its last page, one line per role
(«كتابة سارة»، «مراجعة خالد»). On that first finish it also offers «شكراً»,
counted per lesson as `thanksCount` in `aggregates_lessons`, beside
`firstViewCount` (Basheer `docs/features/analytics.md`). Those counters are
what «أثرك» can show contributors later.

| Field | Shape | What Basheer does |
|---|---|---|
| lesson `credits` | `[{ "name": string, "role": "AUTHOR" \| "EDITOR" \| "REVIEWER" }]`, or null | One line per role, in this order. An unknown role still credits the person, as «مشاركة». An entry without a name, or anything that is not a list of objects, is dropped and never fails the subject. Null or absent: no credits line, so no thank-you. |

Nafeer builds it on publish (`src/lib/credits.js`, `appCredits`), in the flat
lesson of a delta bundle, the nested lesson of the full export, and
`/api/export`:

- authors are `createdBy`, then any `author` credit (whoever claimed a
  scaffold); then editors and reviewers from `Lesson.credits`, each in the
  order credited; a person appears once, in their first role;
- names are the people's names at publish time; the seed actor and the dev
  login (`REAL_PEOPLE`) are left out, and so is an account that no longer
  exists;
- display names only: no contributor id leaves Nafeer;
- read from the live lesson, so a lesson being revised keeps its credits while
  it ships its approved copy.

The credits are part of the lesson's version token (`publishSubject.js`,
`indexedLessons`), as a piece's lesson is part of its token. A phone keeps a
lesson until its token moves, and who is credited can change while
`updatedAt` does not. So the first publish after this change re-sends every
credited lesson once; a lesson credited to no one keeps its token.

Basheer reads the field from database version 14 (`lessons.credits`). An older
build ignores it, so `minVersionCode` need not move.
