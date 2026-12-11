// Gravity against height above the Earth, g = g0·(R/(R+h))²: drag the height and
// watch the pull shrink, on the body and on the curve below it. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var P = k.opts({ g0: 9.8, radiusKm: 6400, maxKm: 10000, stepKm: 50, startKm: 1200, goalRatio: null, tolerance: 0.02, symbol: 'g' })
  k.goal({}, P.goalRatio != null ? { is: 'ratio', equals: P.goalRatio, within: P.tolerance / P.goalRatio } : null)
  var g = function (h) { var r = P.radiusKm / (P.radiusKm + h); return P.g0 * r * r }
  var arabic = /[؀-ۿ]/.test(P.symbol)

  var out = k.readouts([{ id: 'g', name: 'عجلة الجاذبية', unit: 'م/ث²' }])
  var sh = k.slider({ label: 'الارتفاع', unit: 'كم', swatch: 'first', min: 0, max: P.maxKm, step: P.stepKm, value: P.startKm, start: true })
  k.onReset(function () { sh.set(P.startKm) })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg, h = sh.value, v = g(h)
    S.clear(svg)
    // An Arabic symbol reads right to left: د = ٩٫٨٠.
    out.set('g', arabic ? P.symbol + ' = ' + k.fmt.num(v, 2) : '<span class="k-ltr">' + P.symbol + ' = ' + k.fmt.num(v, 2) + '</span>', !arabic)
    out.hit('g', k.meet({ ratio: v / P.g0 }))
    // The scene: the Earth's surface below, the body at its height.
    var top = sz.h * 0.5
    S.el('ellipse', { cx: sz.w / 2, cy: top + 400, rx: sz.w * 1.2, ry: 400, fill: 'var(--earth-fill)', stroke: 'var(--earth)', 'stroke-width': 1.5 }, svg)
    S.text(svg, sz.w / 2, top + 20, 'سطح الأرض', { size: 12, weight: 400, fill: 'var(--earth)' })
    var y = top - 20 - (top - 50) * (h / P.maxKm), cx = sz.w / 2
    S.el('line', { x1: cx, y1: y + 12, x2: cx, y2: top - 2, stroke: 'var(--ink-2)', 'stroke-dasharray': '3 4' }, svg)
    S.el('rect', { x: cx - 10, y: y - 10, width: 20, height: 20, rx: 4, fill: 'var(--first)' }, svg)
    S.arrow(svg, cx, y + 12, cx, y + 14 + 26 * (v / P.g0))
    S.text(svg, cx + 18, y + 5, k.fmt.num(h) + ' كم', { size: 13, anchor: 'end' })
    // The curve: height grows to the left, as the page reads.
    var box = { x: 16, y: top + 34, w: sz.w - 56, h: sz.h - top - 76 }
    var pl = S.plot(svg, box, [0, P.maxKm], [0, P.g0])
    pl.axes()
    if (P.goalRatio != null) pl.band(P.g0 * P.goalRatio, k.fmt.num(P.g0 * P.goalRatio, 1))
    pl.curve(g, 60)
    pl.point(h, v)
    pl.tick('y', P.g0, k.fmt.num(P.g0, 1))
    ;[0, P.maxKm / 2, P.maxKm].forEach(function (km) { pl.tick('x', km, k.fmt.num(km / 1000)) })
    pl.title('الارتفاع، ألف كم')
  })
})
