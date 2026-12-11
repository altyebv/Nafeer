// Electric field lines: drag the charges, change their signs, and the lines are
// traced again; a small test charge shows the force where it stands. The same
// engine draws masses or magnetic poles. Engine: fields. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var Fd = engines.fields
  var P = k.opts({ charges: [[-1, 1], [1, -1]], lines: 12 })
  k.goal({ neutral: { is: 'neutral' } })
  // Positions as fractions of the scene, so they survive a resize.
  var Q = P.charges.map(function (c, i) { return { fx: i ? 0.68 : 0.32, fy: 0.42, q: c[0] } })
  var test = { fx: 0.5, fy: 0.75 }

  var out = k.readouts([{ id: 'E', name: 'القوة على شحنة الاختبار' }])
  var signs = Q.map(function (c, i) {
    return k.choice({ label: i ? 'ش٢' : 'ش١', options: [[1, 'موجبة +'], [-1, 'سالبة −']], value: c.q > 0 ? 1 : -1, onChange: function (v) { Q[i].q = v } })
  })
  k.onReset(function () { Q.forEach(function (q, i) { q.q = P.charges[i][0]; signs[i].set(q.q > 0 ? 1 : -1) }) })

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var src = Q.map(function (c) { return { x: c.fx * sz.w, y: c.fy * sz.h, q: c.q } })
    var box = { x: 0, y: 0, w: sz.w, h: sz.h }
    Fd.lines(src, box, P.lines).forEach(function (pts) {
      var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) }).join(' ')
      S.el('path', { d: d, fill: 'none', stroke: 'var(--ink-2)', 'stroke-width': 1.25 }, svg)
      var mid = pts[Math.floor(pts.length / 2)], nx = pts[Math.floor(pts.length / 2) + 1]
      if (nx) S.arrow(svg, mid[0], mid[1], mid[0] + (nx[0] - mid[0]) * 2, mid[1] + (nx[1] - mid[1]) * 2, { color: 'var(--ink-2)', width: 1.25 })
    })
    src.forEach(function (s, i) {
      S.el('circle', { cx: s.x, cy: s.y, r: 16, fill: s.q > 0 ? 'var(--second)' : 'var(--first)' }, svg)
      S.text(svg, s.x, s.y + 6, s.q > 0 ? '+' : '−', { size: 20, weight: 700, fill: 'var(--paper)', rtl: false })
      S.handle(svg, s.x, s.y, function (x, y) { Q[i].fx = Math.max(0.06, Math.min(0.94, x / sz.w)); Q[i].fy = Math.max(0.06, Math.min(0.94, y / sz.h)) }, { r: 18, fill: 'transparent', color: 'var(--ink)', label: 'الشحنة ' + (i + 1) })
    })
    // The test charge (+) and the force on it.
    var tx = test.fx * sz.w, ty = test.fy * sz.h, e = Fd.field(src, tx, ty), m = Math.hypot(e.x, e.y)
    var len = Math.min(60, 6 + m * 4e5)
    if (m > 1e-9) S.arrow(svg, tx, ty, tx + e.x / m * len, ty + e.y / m * len, { color: 'var(--accent-text)', width: 2.5 })
    S.handle(svg, tx, ty, function (x, y) { test.fx = Math.max(0.04, Math.min(0.96, x / sz.w)); test.fy = Math.max(0.04, Math.min(0.96, y / sz.h)) }, { r: 7, color: 'var(--accent-text)', label: 'شحنة الاختبار' })
    var weak = len < 10
    out.set('E', weak ? 'شبه معدومة' : len > 50 ? 'كبيرة' : 'متوسطة')
    var alike = Q.every(function (q) { return q.q > 0 }) || Q.every(function (q) { return q.q < 0 })
    out.hit('E', k.meet({ neutral: weak && alike }))
  })
})
