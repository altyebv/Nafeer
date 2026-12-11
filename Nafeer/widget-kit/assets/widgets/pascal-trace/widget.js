// Tracing a Pascal program: step through it line by line, with the line lit, every
// variable's value (the one that just changed lit), and what the screen shows.
// Engine: pascal. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var PS = engines.pascal
  var P = k.opts({
    code: ['program sum;', 'var i, s : integer;', 'begin', '  s := 0;', '  for i := 1 to 4 do', '    s := s + i;', "  writeln('S = ', s)", 'end.'],
    inputs: [],
  })
  k.goal({ done: { is: 'done' } })
  var res = PS.trace(P.code.join('\n'), { inputs: P.inputs }), F = res.frames, at = 0

  var out = k.readouts([{ id: 'step', name: 'الخطوة' }, { id: 'screen', name: 'الشاشة' }])
  var code = k.code(P.code)
  var note = k.verdict()
  var row = k.row()
  var back = k.action({ parent: row, text: 'رجوع', secondary: true, onClick: function () { at = Math.max(0, at - 1) } })
  var next = k.action({ parent: row, text: 'السطر التالي', onClick: function () { at = Math.min(F.length - 1, at + 1) } })
  k.onReset(function () { at = 0 })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg, f = F[at]
    S.clear(svg)
    code.at(f.line)
    back.set({ disabled: at === 0 })
    next.set({ text: f.end ? 'انتهى البرنامج' : 'السطر التالي', disabled: !!f.end })
    out.set('step', k.fmt.num(at + 1) + ' من ' + k.fmt.num(F.length))
    var lines = f.out.split('\n').filter(Boolean)
    out.set('screen', lines.length ? lines[lines.length - 1] : '—')
    if (res.error && f.end) note.note('توقف البرنامج: ' + res.error)
    else note.clear()
    out.hit('step', k.meet({ done: !!f.end && !res.error }))
    // The variables as a table of boxes: what memory holds now.
    var names = Object.keys(F[F.length - 1].vars), cw = Math.min(90, (sz.w - 32) / Math.max(1, names.length))
    S.text(svg, sz.w / 2, 26, 'المتغيرات في الذاكرة', { size: 13, fill: 'var(--ink-2)', weight: 400 })
    names.forEach(function (n, i) {
      var x = 16 + i * cw, prev = at > 0 ? F[at - 1].vars[n] : undefined, v = f.vars[n], changed = at > 0 && v !== prev
      S.el('rect', { x: x + 4, y: 64, width: cw - 8, height: 44, rx: 10, fill: changed ? 'var(--accent-tint)' : 'var(--surface)', stroke: changed ? 'var(--ink)' : 'var(--rule-2)', 'stroke-width': changed ? 2 : 1 }, svg)
      S.text(svg, x + cw / 2, 56, n, { size: 13, rtl: false, fill: 'var(--ink-2)' })
      S.text(svg, x + cw / 2, 92, v === undefined ? '?' : String(typeof v === 'number' && v % 1 ? v.toFixed(2) : v), { size: 18, weight: 700, rtl: false })
    })
    // The screen.
    var sy = 140, sh = sz.h - sy - 12
    S.el('rect', { x: 16, y: sy, width: sz.w - 32, height: sh, rx: 10, fill: 'var(--ink)' }, svg)
    lines.slice(-Math.floor((sh - 16) / 20)).forEach(function (l, i) {
      var t = S.text(svg, 28, sy + 26 + i * 20, l, { size: 14, weight: 400, fill: 'var(--paper)', anchor: 'start', rtl: false })
      t.setAttribute('font-family', 'ui-monospace, Consolas, monospace')
    })
  })
})
