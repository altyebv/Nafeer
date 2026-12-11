// f(x) = a·x² + b with a slider for each: the curve, where it meets the x-axis, and
// its turning point. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var P = k.opts({ a: 1, b: -2, aMin: -3, aMax: 3, aStep: 0.5, bMin: -5, bMax: 5, bStep: 0.5, xMax: 4 })
  k.goal({ 'one-root': { is: 'roots', equals: 1, within: 0 }, 'no-root': { is: 'roots', equals: 0, within: 0 } })
  var plain = function (v) { return (v < 0 ? '−' : '') + k.fmt.num(Math.abs(v), v % 1 ? 1 : 0) }
  var roots = function (a, b) { if (a === 0) return b === 0 ? Infinity : 0; var q = -b / a; return q > 0 ? 2 : q === 0 ? 1 : 0 }

  var out = k.readouts([{ id: 'f', name: 'الدالة' }, { id: 'n', name: 'نقاط التقاطع مع محور السينات' }])
  var sa = k.slider({ label: 'أ، معامل س²', min: P.aMin, max: P.aMax, step: P.aStep, value: P.a, start: true, format: plain })
  var sb = k.slider({ label: 'ب، الحد الثابت', min: P.bMin, max: P.bMax, step: P.bStep, value: P.b, start: true, format: plain })
  k.onReset(function () { sa.set(P.a); sb.set(P.b) })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg, a = sa.value, b = sb.value
    S.clear(svg)
    var w = sz.w, h = sz.h, unit = (w - 20) / (2 * P.xMax), cx = w / 2, cy = h * 0.55
    var X = function (x) { return cx + x * unit }, Y = function (y) { return cy - y * unit / 2 }
    for (var i = -P.xMax; i <= P.xMax; i++) if (i) S.el('line', { x1: X(i), y1: 6, x2: X(i), y2: h - 6, stroke: 'var(--rule)' }, svg)
    for (var j = -20; j <= 20; j += 2) { var y = Y(j); if (j && y > 6 && y < h - 6) S.el('line', { x1: 6, y1: y, x2: w - 6, y2: y, stroke: 'var(--rule)' }, svg) }
    S.el('line', { x1: 6, y1: cy, x2: w - 6, y2: cy, stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg)
    S.el('line', { x1: cx, y1: 6, x2: cx, y2: h - 6, stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg)
    var pts = []
    for (var x = -P.xMax; x <= P.xMax + 1e-9; x += P.xMax / 60) pts.push(X(x).toFixed(1) + ',' + Math.max(-1000, Math.min(1000, Y(a * x * x + b))).toFixed(1))
    S.el('polyline', { points: pts.join(' '), fill: 'none', stroke: 'var(--first)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg)
    var n = roots(a, b)
    if (a !== 0 && -b / a >= 0) {
      var r = Math.sqrt(-b / a)
      ;(r === 0 ? [0] : [-r, r]).forEach(function (x0) { S.el('circle', { cx: X(x0), cy: cy, r: 6, fill: 'var(--accent)', stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg) })
    }
    if (a !== 0) S.el('circle', { cx: cx, cy: Y(b), r: 5, fill: 'var(--paper)', stroke: 'var(--first)', 'stroke-width': 2 }, svg)
    var sign = b === 0 ? '' : (b < 0 ? ' − ' : ' + ') + k.fmt.num(Math.abs(b), b % 1 ? 1 : 0)
    out.set('f', 'د(س) = ' + plain(a) + 'س²' + sign)
    out.set('n', n === Infinity ? 'كل النقاط' : k.fmt.num(n))
    out.hit('n', k.meet({ roots: n }))
  })
})
