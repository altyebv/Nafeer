// A thin lens: drag the object along the axis (and its height); the principal rays
// find the image, real or virtual, larger or smaller. Converging or diverging.
// Engine: optics. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var O = engines.optics
  var P = k.opts({ lens: 'converging', f: 10, u: 25, h: 3, range: 40 })
  k.goal({ 'same-size': { is: 'sameSize' }, magnifier: { is: 'magnifier' } })
  var u = P.u, hgt = P.h, kind = P.lens

  var out = k.readouts([
    { id: 'v', name: 'بُعد الصورة', unit: 'سم' },
    { id: 'm', name: 'التكبير' },
    { id: 'kind', name: 'الصورة' },
  ])
  k.choice({ label: 'العدسة', options: [['converging', 'لامّة'], ['diverging', 'مفرّقة']], value: kind, onChange: function (v) { kind = v } })
  k.onReset(function () { u = P.u; hgt = P.h })
  k.hint('اسحب الجسم على المحور', function () {
    var hd = k.scene.querySelector('.k-handle')
    if (!hd) return null
    var r = hd.getBoundingClientRect(), s = k.scene.getBoundingClientRect()
    return { x: r.left + r.width / 2 - s.left, y: r.bottom - s.top }
  })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var f = kind === 'diverging' ? -P.f : P.f
    // Light goes left to right; the lens in the middle, 1 cm = sc px.
    var lx = sz.w / 2, ay = sz.h / 2, sc = (sz.w / 2 - 16) / P.range, vs = sc * 2.5
    S.el('line', { x1: 0, y1: ay, x2: sz.w, y2: ay, stroke: 'var(--ink-2)', 'stroke-width': 1 }, svg)
    var lh = sz.h * 0.38
    S.el('line', { x1: lx, y1: ay - lh, x2: lx, y2: ay + lh, stroke: 'var(--ink)', 'stroke-width': 2.5 }, svg)
    var tip = kind === 'diverging' ? -1 : 1
    S.el('path', { d: 'M' + (lx - 7) + ' ' + (ay - lh + 9 * tip) + ' L' + lx + ' ' + (ay - lh) + ' L' + (lx + 7) + ' ' + (ay - lh + 9 * tip) + ' M' + (lx - 7) + ' ' + (ay + lh - 9 * tip) + ' L' + lx + ' ' + (ay + lh) + ' L' + (lx + 7) + ' ' + (ay + lh - 9 * tip), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5 }, svg)
    ;[-1, 1].forEach(function (s) {
      ;[1, 2].forEach(function (n) {
        var x = lx + s * n * P.f * sc
        S.el('circle', { cx: x, cy: ay, r: 3, fill: 'var(--ink)' }, svg)
        S.text(svg, x, ay + 18, n === 1 ? 'ب' : '٢ب', { size: 12, weight: 400, fill: 'var(--ink-2)' })
      })
    })
    var im = O.image(f, u), ox = lx - u * sc, oy = ay - hgt * vs
    var ix = null, iy = null
    if (!im.atInfinity) {
      ix = lx + im.v * sc; iy = ay - hgt * im.m * vs
      var inView = ix > -sz.w && ix < 2 * sz.w
      if (inView) {
        var g = S.arrow(svg, ix, ay, ix, iy, { color: 'var(--second)', width: 3 })
        if (!im.real) g.setAttribute('stroke-dasharray', '5 4')
      }
    }
    O.rays(k, svg, lx, ay, ox, oy, f * sc, sz.w, ix, iy, im.real)
    S.arrow(svg, ox, ay, ox, oy, { color: 'var(--first)', width: 3 })
    S.handle(svg, ox, oy, function (x, y) {
      u = Math.max(1, Math.min(P.range, Math.round((lx - x) / sc)))
      hgt = Math.max(1, Math.min(8, Math.round((ay - y) / vs)))
    }, { color: 'var(--first)', label: 'الجسم', lock: function (x, y) { return [Math.min(lx - sc, x), Math.min(ay - vs, y)] } })
    S.text(svg, ox, ay + 18, 'ج', { size: 12, fill: 'var(--first)' })
    if (im.atInfinity) { out.set('v', '∞'); out.set('m', '—'); out.set('kind', 'ما في صورة') }
    else {
      out.set('v', k.fmt.num(Math.abs(im.v), 1))
      out.set('m', k.fmt.num(Math.abs(im.m), 2))
      out.set('kind', (im.real ? 'حقيقية' : 'تخيلية') + '، ' + (im.upright ? 'معتدلة' : 'مقلوبة'))
    }
    var same = !im.atInfinity && im.real && Math.abs(Math.abs(im.m) - 1) < 0.05
    var mag = !im.atInfinity && !im.real && Math.abs(im.m) >= 2
    out.hit('kind', k.meet({ sameSize: same, magnifier: mag }))
  })
})
