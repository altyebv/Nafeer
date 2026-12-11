// A series R-L-C circuit on an AC supply: change the frequency and the parts, read the
// reactances, the impedance and the current, and see the voltages as phasors. At
// resonance X_L = X_C and the current is largest. Engines: ac, vectors. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var AC = engines.ac
  var P = k.opts({ v: 220, r: 50, l: 0.2, c: 20, f: 50, fMax: 200 })
  k.goal({ resonance: { is: 'resonance' } })

  var out = k.readouts([
    { id: 'x', name: 'ممانعة ل / س', unit: 'أوم' },
    { id: 'z', name: 'المعاوقة', unit: 'أوم' },
    { id: 'i', name: 'التيار', unit: 'أمبير' },
  ])
  var sf = k.slider({ label: 'التردد', unit: 'هيرتز', min: 10, max: P.fMax, step: 5, value: P.f, start: true })
  var sr = k.slider({ label: 'المقاومة م', unit: 'أوم', swatch: 'first', min: 10, max: 200, step: 10, value: P.r })
  var sc = k.slider({ label: 'السعة س', unit: 'ميكروفاراد', min: 5, max: 200, step: 5, value: P.c })
  k.onReset(function () { sf.set(P.f); sr.set(P.r); sc.set(P.c) })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var r = AC.series(sr.value, P.l, sc.value * 1e-6, sf.value, P.v)
    out.set('x', k.fmt.num(r.XL, 0) + ' / ' + k.fmt.num(r.XC, 0))
    out.set('z', k.fmt.num(r.Z, 0))
    out.set('i', k.fmt.num(r.I, 2))
    var res = Math.abs(r.XL - r.XC) <= 0.03 * r.XL
    out.hit('i', k.meet({ resonance: res, I: r.I }))
    // The phasors on the left half, the current against frequency on the right.
    var scale = Math.min(sz.w * 0.22, sz.h * 0.38) / Math.max(P.v * 1.6, r.VL, r.VC, 1)
    AC.phasors(k, svg, sz.w * 0.28, sz.h * 0.5, r, scale)
    var box = { x: sz.w * 0.55, y: 24, w: sz.w * 0.42, h: sz.h - 60 }
    var Imax = P.v / sr.value
    var pl = S.plot(svg, box, [10, P.fMax], [0, Imax * 1.1])
    pl.axes()
    pl.curve(function (f) { return AC.series(sr.value, P.l, sc.value * 1e-6, f, P.v).I }, 80)
    pl.point(sf.value, r.I)
    if (r.f0 && r.f0 < P.fMax) S.el('line', { x1: pl.X(r.f0), y1: box.y, x2: pl.X(r.f0), y2: box.y + box.h, stroke: 'var(--accent)', 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }, svg)
    S.text(svg, box.x + box.w / 2, box.y + box.h + 18, 'التيار مع التردد', { size: 12, weight: 400, fill: 'var(--ink-2)' })
    if (r.f0) S.text(svg, sz.w * 0.28, sz.h - 12, 'الرنين عند ' + k.fmt.num(r.f0, 0) + ' هيرتز', { size: 12, fill: 'var(--accent-text)' })
  })
})
