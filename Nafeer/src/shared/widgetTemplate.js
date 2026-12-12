// A new widget's files, as a developer starts them in Nafeer (C5). The still is
// drawn in the kit's light palette, as Basheer's stills are: those hex colours
// are the app's art, not the site's, so lint:design leaves this file out.

/** A new draft's files: the kit's page, and a small widget to grow from. */
export function draftTemplate(name, title = 'تجربة') {
  const safe = String(title).replace(/[<>&]/g, '');
  return {
    html: `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${safe}</title>
<link rel="stylesheet" href="../shared/kit.css">
</head>
<body>
<script src="../shared/kit.js"></script>
<!-- an engine, if the widget uses one: <script src="../shared/engines/motion.js"></script> -->
<script src="widget.js"></script>
</body>
</html>
`,
    js: `// ${name}: what the student does, in a line. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var P = k.opts({ value: 5 })
  k.goal({}, null)

  var out = k.readouts([{ id: 'v', name: 'القيمة' }])
  var s = k.slider({ label: 'القيمة', min: 0, max: 10, step: 1, value: P.value, start: true })
  k.onReset(function () { s.set(P.value) })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    out.set('v', k.fmt.num(s.value, 0))
    out.hit('v', k.meet({ v: s.value }))
    S.el('circle', { cx: sz.w / 2, cy: sz.h / 2, r: 8 + s.value * 4, fill: 'var(--first)' }, svg)
  })
})
`,
    json: `{
  "kind": "tune",
  "title": ${JSON.stringify(String(title))},
  "engines": [],
  "params": {
    "value": { "type": "number", "default": 5, "about": "the value at the start" }
  },
  "values": { "v": "the value" },
  "goals": { "ten": { "is": "v", "atLeast": 10 } }
}
`,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<rect width="640" height="360" fill="#FFFFFF"/>
<circle cx="320" cy="180" r="60" fill="#F59E0B"/>
</svg>
`,
  };
}
