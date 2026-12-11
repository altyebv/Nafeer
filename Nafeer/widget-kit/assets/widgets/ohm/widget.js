// Ohm's law on two resistors, in series or in parallel: change the battery and the
// resistors and read the currents and voltages. The current's dots run faster where
// more current flows. Engine: dc. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var DC = engines.dc
  var P = k.opts({ circuit: 'series', v: 12, r1: 4, r2: 2, rMax: 12, vMax: 24 })
  k.goal({}, null)
  var series = P.circuit !== 'parallel'

  var out = k.readouts(series
    ? [{ id: 'I', name: 'التيار ت', unit: 'أمبير' }, { id: 'a', name: 'جـ على م١', unit: 'فولت', swatch: 'first' }, { id: 'b', name: 'جـ على م٢', unit: 'فولت', swatch: 'second' }]
    : [{ id: 'I', name: 'التيار الكلي ت', unit: 'أمبير' }, { id: 'a', name: 'ت١', unit: 'أمبير', swatch: 'first' }, { id: 'b', name: 'ت٢', unit: 'أمبير', swatch: 'second' }])
  var sv = k.slider({ label: 'جهد البطارية', unit: 'فولت', min: 0, max: P.vMax, step: 1, value: P.v, start: true })
  var s1 = k.slider({ label: 'م١', unit: 'أوم', swatch: 'first', min: 1, max: P.rMax, step: 1, value: P.r1, start: true })
  var s2 = k.slider({ label: 'م٢', unit: 'أوم', swatch: 'second', min: 1, max: P.rMax, step: 1, value: P.r2, start: true })
  k.onReset(function () { sv.set(P.v); s1.set(P.r1); s2.set(P.r2) })

  function solve() {
    var parts = [{ kind: 'V', a: 1, b: 0, value: sv.value }]
    if (series) parts.push({ kind: 'R', a: 1, b: 2, value: s1.value }, { kind: 'R', a: 2, b: 0, value: s2.value })
    else parts.push({ kind: 'R', a: 1, b: 0, value: s1.value }, { kind: 'R', a: 1, b: 0, value: s2.value })
    var r = DC.solve(parts)
    return { I: r.i[0], i1: r.i[1], i2: r.i[2], v1: r.v[1] - r.v[series ? 2 : 0], v2: r.v[series ? 2 : 1] - 0 }
  }

  function wire(S, g, d, I) {
    S.wire(g, d, Math.abs(I) > 1e-6)
    var flow = g.lastChild, sec = DC.flowSeconds(I, 2)
    if (sec) flow.style.animationDuration = sec + 's'
  }
  function resistor(S, g, x, y, label, role) {
    var d = 'M' + (x - 30) + ' ' + y
    for (var i = 0; i < 6; i++) d += ' L' + (x - 25 + i * 10) + ' ' + (y + (i % 2 ? 8 : -8))
    d += ' L' + (x + 30) + ' ' + y
    S.el('rect', { x: x - 32, y: y - 12, width: 64, height: 24, fill: 'var(--paper)' }, g)
    S.el('path', { d: d, fill: 'none', stroke: role === 'second' ? 'var(--second)' : 'var(--first)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g)
    S.text(g, x, y - 18, label, { size: 13 })
  }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var r = solve(), g = S.el('g', {}, svg)
    var L = 40, Rx = sz.w - 40, T = sz.h * 0.22, B = sz.h * 0.8, my = (T + B) / 2
    var l1 = 'م١ = ' + k.fmt.num(s1.value) + ' Ω', l2 = 'م٢ = ' + k.fmt.num(s2.value) + ' Ω'
    // Battery on the left side, + at the top.
    wire(S, g, 'M' + L + ' ' + (my - 14) + ' L' + L + ' ' + T + ' L' + (series ? Rx : Rx - 40) + ' ' + T, r.I)
    if (series) {
      wire(S, g, 'M' + Rx + ' ' + T + ' L' + Rx + ' ' + B + ' L' + L + ' ' + B + ' L' + L + ' ' + (my + 14), r.I)
      resistor(S, g, L + (Rx - L) * 0.33, T, l1, 'first')
      resistor(S, g, Rx, my, '', 'second')
      S.text(g, Rx - 44, my + 4, l2, { size: 13, anchor: 'end', rtl: false })
    } else {
      var R2y = (T + my) / 2 + 20
      wire(S, g, 'M' + (Rx - 40) + ' ' + T + ' L' + Rx + ' ' + T + ' L' + Rx + ' ' + B, r.i1)
      wire(S, g, 'M' + (L + 60) + ' ' + T + ' L' + (L + 60) + ' ' + R2y + ' L' + (Rx - 60) + ' ' + R2y + ' L' + (Rx - 60) + ' ' + B, r.i2)
      wire(S, g, 'M' + Rx + ' ' + B + ' L' + L + ' ' + B + ' L' + L + ' ' + (my + 14), r.I)
      resistor(S, g, (L + Rx) / 2 + 20, T, l1, 'first')
      resistor(S, g, (L + Rx) / 2, R2y, l2, 'second')
    }
    S.el('line', { x1: L - 18, y1: my - 14, x2: L + 18, y2: my - 14, stroke: 'var(--ink)', 'stroke-width': 3 }, g)
    S.el('line', { x1: L - 10, y1: my + 14, x2: L + 10, y2: my + 14, stroke: 'var(--ink)', 'stroke-width': 6 }, g)
    S.text(g, L + 26, my - 10, k.fmt.num(sv.value) + ' ف', { size: 13, anchor: 'start', rtl: false })
    out.set('I', k.fmt.num(r.I, 2))
    out.set('a', k.fmt.num(series ? r.v1 : r.i1, 2))
    out.set('b', k.fmt.num(series ? r.v2 : r.i2, 2))
    out.hit('I', k.meet({ I: r.I, v1: r.v1, i1: r.i1 }))
  })
})
