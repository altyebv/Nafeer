# Widgets: the contract between Nafeer and Basheer

A widget is a small interactive page that ships inside the Basheer app: a lesson's
WIDGET block names one and gives it settings. The kit, its engines and every
widget are files in the app's build, and the app runs nothing else: its widget
WebView serves only those files and the fonts, with network loads off
(`WidgetStage.kt`, `widgetFileFor`). So **Nafeer writes blocks; it holds a new
widget's code only until the owner bundles it into Basheer** (§7).

Basheer's code is the source of truth, as for [contract.md](contract.md). The app
side is described in Basheer's `docs/features/widgets.md`.

Status, 2026-12-12: the engine is in Nafeer (§1) with its catalogue (§2);
the preview (§5) and authoring (§6) are built (docs/together.md C5), and a
new widget can be written in Nafeer for review before the owner adds it (§7).

---

## 1. The engine in Nafeer

`Nafeer/widget-kit/` is a copy of Basheer's widgets, laid out at the paths the
app serves them from, so a page loads here exactly as on a phone.

| Path | What |
|---|---|
| `assets/widgets/shared/kit.js`, `kit.css` | The kit: the bands, controls, readouts, scene marks and the challenge. The API is listed at the top of `kit.js` and in Basheer's widgets doc ("The kit"). |
| `assets/widgets/shared/engines/*.js` | One script per kind of thing (motion, circuits, optics, genetics…), loaded by the widgets that list it. |
| `assets/widgets/shared/warm.html` | The app's resting page between widgets. Not needed here. |
| `assets/widgets/<name>/` | A widget: `index.html`, `widget.js`, `widget.json`, `still.svg`. |
| `res/font/*.ttf` | The six fonts the kit loads from `/res/font/` (Readex Pro, Noto Naskh Arabic). |
| `catalogue.json` | What the copy holds (§2). Written by the sync. |

- **Never edit the copy.** Change Basheer, then run `npm run widgets:sync` in
  `Nafeer/` (Basheer at `../../Basheer`, or set `BASHEER_DIR`).
- The sync refuses, copying nothing, anything that would break in the app: a
  folder starting with `_` (the APK leaves it out), a name the app refuses, a
  widget without its page or still, a page loading from the network, a
  `widget.json` that does not parse or names an unknown kind.
- It reports new, changed and removed widgets and a changed kit, and warns
  when Basheer's widget files have uncommitted changes.
- The copy sits outside `public/`, so nothing serves it yet (§5).

## 2. The catalogue

`widget-kit/catalogue.json` is the machine-readable half of this contract.
Nafeer checks widget blocks against it.

| Field | Meaning |
|---|---|
| `source.commit`, `source.versionCode` | The Basheer commit and app build the copy came from. `source.uncommitted` is true when the copy holds widget changes Basheer had not committed. |
| `kit.hash`, `kit.files` | The kit and its engines. The hash changes when any of them changes. |
| `widgets.<name>.kit` | False for `projection`, written before the kit. It has no `widget.json`, and its params are listed in a comment at the top of its `index.html`. |
| `kind` | `tune`: set values and watch the result. `run`: start something and watch it. `decide`: steps the widget judges (§3, `conceptRef`). `handle`: drag things on the scene. |
| `title` | The block's default title. |
| `params` | Each param has a `type` (`number`, `boolean`, `string`, `enum` with `options`, `list`, `object`), a `default`, and may have a `unit` and an `about`. |
| `values` | What the widget reports, by name, with what each means. A goal rule tests one of these. |
| `goals` | Named presets for `params.goal`. |
| `example` | Params that show the widget well, when given. |
| `still` | The default picture: `file:///android_asset/widgets/<name>/still.svg`. |
| `since` | The first Basheer build (`versionCode`) that has the widget, as far as syncs have seen (§4). |
| `hash` | Changes when any file of the widget changes. |

## 3. The block

`type: "WIDGET"`. The `content` is the line inviting the student to try it,
and is required. `caption` is optional. The `metadata` is:

```json
{ "widget": "free-fall", "title": "تجربة جاليليو",
  "still": "file:///android_asset/widgets/free-fall/still.svg",
  "params": { "height": 6, "pair": "feather", "goal": "together" },
  "task": { "text": "الكورة والريشة يوصلوا الأرض مع بعض", "done": "في الفراغ مافي هواء يعيق الريشة، فالاتنين بيقعوا بنفس العجلة" } }
```

| Key | Rule |
|---|---|
| `widget` | A name in the catalogue. The app accepts any name of the right shape (`^[a-z0-9][a-z0-9-]{0,47}$`) and shows an empty widget for one its build lacks, so the catalogue is the only check (and §4). |
| `title` | Optional; the app's default is «تجربة». Default it to the catalogue `title`. |
| `still` | The catalogue `still`. A picture of another kind is not covered by this contract. |
| `params` | An object. Every key must be one of the widget's `params`, with a value of its declared type, and an `enum` value must be one of its `options`. The widget ignores an unknown key and uses its default for a missing one, so a misspelt key fails silently on the phone. Nafeer has to catch it. |
| `params.goal` | The challenge. Either a preset name from `goals`, `true` for the preset `default`, or a rule on one of the widget's `values` (below). Some older widgets read older params (`goalRatio`) when `goal` is absent. |
| `task.text` | What to try, shown under the widget. Give it whenever there is a goal. |
| `task.done` | Shown when the challenge is reached, on a sheet over the widget and in the block's «جرّبته» box. At most two or three short sentences, about **200 characters**. The app never cuts it, so a long one covers the scene. |
| block `conceptRef` | For a `decide` widget, each step's first answer counts as a review of this concept, as a recall checkpoint's does. Without it the steps teach the app nothing. |

A goal rule names a value with `is`. The rule forms:

| Rule | Reached when |
|---|---|
| `{ "is": "ratio", "equals": 0.25, "within": 0.01 }` | The value is within `within` × `equals` of `equals`. `within` defaults to 0.01. |
| `{ "is": "children", "atLeast": 3 }` | The value is at least the number. |
| `{ "is": "R", "atMost": 100 }` | The value is at most the number. |
| `{ "is": "together" }` | The value is true. |

The kit checks the rule (`k.meet`). A rule whose `is` names no value of the
widget can never be reached.

## 4. Which builds have a widget

A phone runs the widgets of its own build. A block naming a widget its build
lacks shows an empty picture and an empty widget, and a build on a phone cannot
be changed. So:

- **Publish a block** only when its widget's `since` is at or below the
  manifest's `minVersionCode`, or raise `minVersionCode` in the same publish
  (contract.md §6, "The rule for format changes").
- **A param or goal added later** to an existing widget is ignored by older
  builds, which use the default. The lesson still works, but the challenge may
  not be the one written.
- **Never rename or remove a widget** in Basheer. Lessons name it. The sync
  lists any that went.
- **`since` comes from `versionCode`** in Basheer's `app/build.gradle.kts` at the
  first sync that saw the widget. Raise the versionCode for the build that will
  carry a new widget before syncing it. The first sync (2026-12-11) gave every
  widget 8.

## 5. Preview

- **Serve `widget-kit/` at the site root**, so pages are at
  `/assets/widgets/<name>/index.html` and fonts at `/res/font/<file>.ttf`. The
  kit asks for those paths, and under another prefix the fonts do not load.
- **Alone, a widget starts by itself**, with its params after `#` as JSON, for
  example `/assets/widgets/free-fall/index.html#{"pair":"feather","goal":"together"}`.
  `"dark": true` picks the dark theme, and `"light": true` the light one on a
  dark system. Check at 360 px wide, in both themes.
- **Alone, it reports to no one.** To hear what the app hears, the page needs
  `window.BasheerHost` defined before its `load` event. The host has `ready()`,
  `progress(done, total)`, `reached()`, `step(id, correct)` and `summary(json)`.
  The host then calls `window.basheer.start({ params, dark, colors, reducedMotion })`
  itself; `colors` takes `paper`, `ink`, `ink-2` and `accent`. The kit does
  not start itself when `BasheerHost` exists.
- **Framing.** Nafeer's headers forbid framing (`X-Frame-Options: DENY`,
  `frame-ancestors 'none'`) except on `/assets/widgets/*`, `/res/font/*` and
  `/widget-sandbox.html`, which get `SAMEORIGIN` and a CSP of their own:
  scripts, styles, images and fonts from the same origin, `connect-src 'none'`.
- **Built.** `scripts/serve-widget-kit.mjs` copies the kit into `public/` (on
  `predev`, `prebuild` and `widgets:sync`). The editor runs a widget in
  `/widget-sandbox.html`, framed `sandbox="allow-scripts"` (an opaque origin,
  so a volunteer's draft cannot reach the editor); it posts the page, params
  and theme, and the page defines `BasheerHost`, posting each call back. The
  fonts carry `Access-Control-Allow-Origin: *` for that origin.

## 6. Authoring in Nafeer (built 2026-12-12)

What the editor and publish must hold to:

1. A picker that lists the catalogue only, and warns on a widget whose `since` is
   above `minVersionCode` (§4).
2. A settings form built from `params`, with each `default` shown and each
   `about` as the field's help. `projection` has no form: its params are in its
   `index.html`.
3. A challenge picker: a preset from `goals`, or a rule on one of the `values`.
   Then `task.text`, and `task.done` with a count against about 200 characters.
4. `conceptRef` asked for when `kind` is `decide`.
5. The same checks on save and on publish. Publish holds back a WIDGET block
   whose widget is not in the catalogue or not yet in `minVersionCode`'s
   build, as it holds back other unready items.
6. A preview (§5).
7. Who may create and edit widget blocks: an owner's decision, not part of this
   contract. Taken for now: anyone who may edit the lesson (docs/together.md C5).

The checks are `checkWidgetBlock` and `widgetHoldBack` in `src/shared/widgets.js`;
approval refuses an unready widget block (`MISSING_WIDGET`).

## 7. A new widget

It ships in the app, so it ends up in Basheer and comes back by the sync. A
volunteer writes it in Nafeer first, for a board request (docs/together.md
C5): the four files on `/editor/board/widget/<need>`, checked (no network, no
modules, no hex colours, a readable `widget.json`) and tried beside them; the
lead or the lesson's owner reviews and accepts it; the owner downloads the
files from «تجارب تنتظر بشير», puts them in `assets/widgets/<name>/` and
follows the steps below from 5. Every step is checked by Basheer's
`WidgetTest` or by the sync.

1. Make `assets/widgets/<name>/` and copy a kit widget's `index.html`. It loads
   `kit.css`, `kit.js`, the engines the widget uses, then `widget.js`, with
   nothing from the network.
2. Write `widget.json`: `kind`, `title`, `params` (type, default, about),
   `values`, `goals`, and `engines` if it uses any.
3. Write `widget.js` as `basheer.widget(function (k, params) { … })`:
   - report values with `k.meet({ … })` on every change;
   - report judged steps with `k.answered(id, correct)`;
   - report a challenge in parts with `k.progress(done, total)`;
   - write numbers through `k.fmt`.
4. Draw `still.svg` in the kit's light palette; the app swaps the colours at
   night.
5. Preview it at 360 px in both themes (§5).
6. Raise Basheer's `versionCode`, sync, and ship the build. Then publish the
   lessons that use the widget.

The kit's rules:
- Colours come only from the kit's roles: a hex colour in `widget.js` fails the test.
- At most one amber action.
- «من البداية» comes first in the dock.
- Nothing loops except flow and a run the student started.
- Motion pauses in the background and jumps to its end when the phone asks for
  less motion.
- Widgets are plain scripts, not modules, so a still can be rendered from the
  widget over `file://`.
