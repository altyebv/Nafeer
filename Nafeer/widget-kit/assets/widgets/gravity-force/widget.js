// Newton's law of gravitation, F = G·m1·m2 / d²: two masses, a slider for each and
// one for the distance between their centres. The force is read as a value and
// against the force at the start, so "twice the distance, a quarter of the force"
// is seen. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var G = 6.67e-11
  var P = k.opts({
    m1: 60, m2: 50, d: 1, mMax: 120, mStep: 10, dMin: 0.5, dMax: 4, dStep: 0.5,
    goalRatio: null, names: { f: 'ق', m1: 'ك١', m2: 'ك٢', d: 'ف' },
  })
  var N = P.names
  var force = function (m1, m2, d) { return G * m1 * m2 / (d * d) }
  var F0 = force(P.m1, P.m2, P.d)
  k.goal({}, P.goalRatio != null ? { is: 'ratio', equals: P.goalRatio, within: 0.01 } : null)

  /** A ratio as a person says it: الربع، × ٤، كما هي. */
  function ratioText(r) {
    if (Math.abs(r - 1) < 1e-9) return 'كما هي'
    if (r > 1) return '× ' + k.fmt.num(r, Math.abs(r - Math.round(r)) < 0.005 ? 0 : 2)
    var inv = 1 / r, n = Math.round(inv)
    var PART = ['', '', 'النصف', 'الثلث', 'الربع', 'الخمس', 'السدس', 'السبع', 'الثمن', 'التسع', 'العشر']
    if (Math.abs(inv - n) < 0.005) return n < PART.length ? PART[n] : 'جزء من ' + k.fmt.num(n)
    return '× ' + k.fmt.num(r, 2)
  }

  var out = k.readouts([
    { id: 'f', name: 'القوة ' + N.f, unit: 'نيوتن' },
    { id: 'ratio', name: 'مقارنة بالبداية' },
  ])
  var oneDecimal = function (v) { return k.fmt.num(v, v % 1 ? 1 : 0) }
  var s1 = k.slider({ label: N.m1, unit: 'كجم', swatch: 'first', min: P.mStep, max: P.mMax, step: P.mStep, value: P.m1 })
  var s2 = k.slider({ label: N.m2, unit: 'كجم', swatch: 'second', min: P.mStep, max: P.mMax, step: P.mStep, value: P.m2 })
  var sd = k.slider({ label: 'المسافة ' + N.d, unit: 'م', swatch: 'measure', min: P.dMin, max: P.dMax, step: P.dStep, value: P.d, start: true, format: oneDecimal })
  k.onReset(function () { s1.set(P.m1); s2.set(P.m2); sd.set(P.d) })

  k.draw(function () {
    var m1 = s1.value, m2 = s2.value, d = sd.value
    var ratio = force(m1, m2, d) / F0
    out.set('f', k.fmt.sci(force(m1, m2, d)), true)
    out.set('ratio', ratioText(ratio))
    out.hit('ratio', k.meet({ ratio: ratio }))

    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var w = sz.w, cy = Math.max(70, sz.h * 0.42)
    var rOf = function (m) { return 14 + 22 * Math.cbrt(m / P.mMax) }
    var r1 = rOf(m1), r2 = rOf(m2)
    // The gap is to scale, except where the bodies would touch.
    var pad = 16, maxGap = w - 2 * pad - 2 * Math.max(r1, r2)
    var gap = Math.max(r1 + r2 + 40, maxGap * d / P.dMax)
    // m1 on the right, as the page reads.
    var xR = w / 2 + gap / 2, xL = w / 2 - gap / 2
    S.body(svg, xR, cy, r1, 'first')
    S.body(svg, xL, cy, r2, 'second')
    // Each pull towards the other body, longer as the force grows.
    var room = (xR - r1) - (xL + r2) - 16
    var len = Math.max(8, Math.min(room / 2, 10 + 26 * Math.min(ratio, 4)))
    S.arrow(svg, xR - r1 - 4, cy, xR - r1 - 4 - len, cy)
    S.arrow(svg, xL + r2 + 4, cy, xL + r2 + 4 + len, cy)
    S.text(svg, xR, cy + r1 + 22, N.m1 + ' ، ' + k.fmt.num(m1) + ' كجم')
    S.text(svg, xL, cy + r2 + 22, N.m2 + ' ، ' + k.fmt.num(m2) + ' كجم')
    S.measure(svg, xL, xR, cy + Math.max(r1, r2) + 56, N.d + ' = ' + oneDecimal(d) + ' م')
  })
})
