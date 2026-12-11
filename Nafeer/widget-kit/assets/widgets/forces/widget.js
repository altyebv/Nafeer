// Forces on a point: drag the tip of each force; the resultant is drawn and read,
// with its components when asked. A task can ask for a resultant of a given size, or
// for balance (resultant zero). Engine: vectors. Params: widget.json.
basheer.widget(function (k) {
  'use strict'
  var V = engines.vectors
  var P = k.opts({ forces: [[40, 0], [30, 90]], max: 80, step: 5, names: ['ق١', 'ق٢', 'ق٣'] })
  k.goal({ balance: { is: 'R', atMost: 0.5 } })
  var F = P.forces.map(function (f) { return V.of(f[0], f[1]) })
  var showParts = false, scale = 2

  var out = k.readouts([
    { id: 'R', name: 'المحصلة ح', unit: 'نيوتن' },
    { id: 'a', name: 'اتجاهها', unit: 'درجة' },
  ])
  k.choice({ label: 'اعرض', options: [[false, 'المحصلة'], [true, 'ومركّباتها']], value: false, onChange: function (v) { showParts = v } })
  k.onReset(function () { F = P.forces.map(function (f) { return V.of(f[0], f[1]) }) })
  k.hint('اسحب رأس أي قوة', function () {
    var h = k.scene.querySelector('.k-handle')
    if (!h) return null
    var r = h.getBoundingClientRect(), s = k.scene.getBoundingClientRect()
    return { x: r.left + r.width / 2 - s.left, y: r.bottom - s.top }
  })

  var snap = function (v) { return Math.round(v / P.step) * P.step }

  k.draw(function () {
    var sz = k.size(), svg = k.scene, S = k.svg
    S.clear(svg)
    var ox = sz.w / 2, oy = sz.h / 2
    scale = Math.min(sz.w, sz.h) * 0.45 / P.max
    // A light grid, 10 N a square.
    for (var gx = -P.max; gx <= P.max; gx += 10) {
      S.el('line', { x1: ox + gx * scale, y1: oy - P.max * scale, x2: ox + gx * scale, y2: oy + P.max * scale, stroke: 'var(--rule)', 'stroke-width': gx ? 1 : 1.5 }, svg)
      S.el('line', { x1: ox - P.max * scale, y1: oy + gx * scale, x2: ox + P.max * scale, y2: oy + gx * scale, stroke: 'var(--rule)', 'stroke-width': gx ? 1 : 1.5 }, svg)
    }
    var R = V.sum(F)
    if (showParts) {
      S.el('line', { x1: ox, y1: oy, x2: ox + R.x * scale, y2: oy, stroke: 'var(--accent-text)', 'stroke-width': 2, 'stroke-dasharray': '5 5' }, svg)
      S.el('line', { x1: ox + R.x * scale, y1: oy, x2: ox + R.x * scale, y2: oy - R.y * scale, stroke: 'var(--accent-text)', 'stroke-width': 2, 'stroke-dasharray': '5 5' }, svg)
      S.text(svg, ox + R.x * scale / 2, oy + 18, 'حس = ' + k.fmt.num(R.x, 1), { size: 12, fill: 'var(--accent-text)' })
      S.text(svg, ox + R.x * scale + (R.x >= 0 ? 8 : -8), oy - R.y * scale / 2, 'حص = ' + k.fmt.num(R.y, 1), { size: 12, fill: 'var(--accent-text)', anchor: R.x >= 0 ? 'end' : 'start' })
    }
    if (V.mag(R) > 0.5) V.draw(k, svg, ox, oy, R, scale, { width: 4, label: 'ح' })
    F.forEach(function (f, i) {
      var tip = V.draw(k, svg, ox, oy, f, scale, { color: i ? 'var(--second)' : 'var(--first)', label: P.names[i] })
      S.handle(svg, tip.x, tip.y, function (x, y) {
        F[i] = { x: snap((x - ox) / scale), y: snap((oy - y) / scale) }
        var m = V.mag(F[i])
        if (m > P.max) F[i] = { x: F[i].x * P.max / m, y: F[i].y * P.max / m }
      }, { color: i ? 'var(--second)' : 'var(--first)', label: P.names[i] })
    })
    S.el('circle', { cx: ox, cy: oy, r: 5, fill: 'var(--ink)' }, svg)
    var mag = V.mag(R)
    out.set('R', k.fmt.num(mag, 1))
    out.set('a', mag > 0.5 ? k.fmt.num(V.angle(R), 0) : '—')
    out.hit('R', k.meet({ R: mag }))
  })
})
