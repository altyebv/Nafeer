# Authoring guide: Basheer's rules, inside the editor

Contributors write fields without knowing what Basheer does with them, so a lot
of work loads fine and is never shown, or makes the app less smart. Basheer's
`docs/guideline.md` (in the Basheer repo) says, field by field, what the app
does, what happens when a field is missing, and how bad that is (S1 breaks
import, S2 never shown, S3 the app is dumber, S4 not read). This plan brings
that into the editor without crowding it.

Design: the canvas «Nafeer UI pass», page «Authoring help», boards
«Guideline, compact» (lesson, question and card, rules). Layers 1–3 above them
are the first, wider drawing of the same idea.

## The gate

`SiteSettings.authoringGuide` (default off). The founder turns it on in the
admin dashboard, «إعدادات الموقع» → «المحرر» → «دليل التأليف». The editor
layout already reads SiteSettings for «نفير HQ», so the switch rides on that
read: **no extra request**. Components ask `useGuide()`
(`src/components/editor/guide/useGuide.js`), which is off outside the editor
layout (the admin dashboard's embedded lesson editor).

With the gate off, the editor is exactly as before.

## Four rules that keep it light

1. **«ليه؟» only where you write.** `Field` takes `why`; the line shows only
   while the field has focus (`group-focus-within`), and is in
   `aria-describedby` either way. No counters, nothing stored.
2. **A small box explains itself.** Thin inputs (an MCQ choice's note) use
   the «ليه؟» line as their placeholder.
3. **Dashed means «مقترح».** Values Nafeer fills in stay dashed until the
   author touches them (G2).
4. **Status is a mark; the reason lives in one place.** Dots, a tag on a
   block, a line in readiness with an arrow to the field. The field says why.

One rules file, `src/lib/basheerRules.js`: the «ليه؟» lines (`WHY`), where a
question appears (`questionSurfaces`), and later the readiness levels. The
assistant prompt (`llm-prompt-bridge`, Nafeer's last addition) will read it
too, so they cannot disagree.

## Phases

Each phase ends with a review, as for the editor overhaul.

- **G0 · gate and rules** (done): the switch, `useGuide`, `basheerRules.js`,
  `Field` `why`.
- **G1 · where a question appears** (done): five dots on question rows (lesson
  «الأسئلة» tab and the quiz bank), the first missing thing beside them;
  «وين حيظهر؟» in the question form and the lesson's quick add, with the
  feed's switch inside its pill (replaces the «يظهر في التغذية» box while the
  guide is on); the lesson's concepts as chips in the quick add; «ليه؟» on
  explanation, source and thinking level; the MCQ note's placeholder.
- **G2 · suggested values** (built): thinking level from difficulty (a step
  up for written answers), seconds by type, lesson minutes from the lesson's
  blocks (100 words a minute, plus pictures, tables, examples, checkpoints).
  Each is dashed «مقترح» (`Field suggested`) and follows the item until the
  author sets it. An item's `chosen` lists the fields its author set; it is
  stored on Question and Lesson and never exported. An item without it
  predates the guide: a field still on the old silent default (RECALL, 60 s,
  15 min) counts as a suggestion. Saving a question writes its suggestions;
  a lesson's minutes are written when an edit changes the suggestion, never
  just by opening it. With the guide off, nothing changes.
- **G3 · readiness on Basheer's levels** (built): `lessonLevels` in
  `basheerRules.js`. The panel shows «سيُحمَّل على الهاتف», then «لم يُكتب بعد»
  (the old checks, without the summary, which is S4), «لن يراه الطالب» and
  «أذكى لو أضفت», each row an arrow to its field. Warns only. Admins and an
  intervening lead see it; the review conversation screen does not yet (its
  lesson snapshot lacks section concepts and parts).
- **G4 · the lesson content** (built): the concept chip in the section header in
  place of «فهم / حفظ» (learningType moved to ⋯), outline dots, «لن تُسأل /
  لن تُراجَع» tags, «ليه؟» on the frame fields, the suggested minutes in «بداية
  الدرس», the summary behind «متقدم».
- **G5 · cards, concepts, reference** (built): the feed card's 320 counter and
  concept line, concept S4 fields behind «متقدم», «كيف يستخدم بشير عملك» as a
  tab of «دليل المادة» (every «ليه؟» links into it), «تابع درسك» once per
  browser at a member's first lesson, then from the tab.

## The assistant («مع مساعدك», built)

Shown only with the guide on. An icon beside «سؤال تدريب», «إضافة بطاقة» and
«إضافة قسم», a row in the add-block menu and a button on a text block open one
dialog: what you want, then «انسخ الطلب». Nafeer calls no model.

- **Prompt** (`lib/assistant/buildPrompt.js`): the fixed core, the subject
  (with the review checklist and the lead's «ملاحظات للمساعد»), the lesson
  around the place it was copied from, the request, then the rules and the
  reply's shape. No names, emails or review notes.
- **Reply** (`lib/assistant/readReply.js`): only JSON tagged `"nafeer"` is read,
  by «الصق الرد» or Ctrl+V anywhere in the lesson. A claimed ministry source
  becomes the author's own.
- **Drafts** (`store/assistantStore.js`): kept in the browser until added; adding
  goes through the normal saves. No reviewer mark on them (decided 2026-12-20).

Still to do: try real prompts on the chatbots contributors use, in an Arabic
notation science subject, النحو, التربية الإسلامية and English, and fix the
prompt from what breaks (board «the prompt, part by part»).

## Open questions

- «ليه؟» lines are in Sudanese Arabic, as the guideline drafts them.
- S2 warns and never blocks sending for review.
- Nafeer's `INLINE_TYPES` (lib/checkpoints.js) is MCQ, TRUE_FALSE, ORDER; Basheer
  now asks MATCH and FILL_BLANK inline too (ReaderQuestion.kt). Until that
  catches up, «داخل الدرس» follows what Nafeer lets a checkpoint be.
